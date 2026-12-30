//! # Image processing
//!
//! Turns an uploaded image into the files we actually store and serve. It's
//! a pure function, bytes in and bytes out, so it's easy to test and has no
//! I/O (`docs/architecture.md` §3.7).
//!
//! ## What happens to an upload
//!
//! 1. **Size check** before decoding: at most [`MAX_UPLOAD_BYTES`].
//! 2. **Format sniffing** from the bytes themselves, not the client's
//!    `Content-Type`, which is trivially faked. Accepted: JPEG, PNG, WebP,
//!    GIF (first frame).
//! 3. **Decoding with limits**: a small file can claim gigantic dimensions
//!    (a "decompression bomb"), so width, height and memory are capped
//!    before any pixels are allocated.
//! 4. **EXIF orientation is applied** to the pixels. Phones store photos
//!    sideways and set a "rotate me" flag. Since we drop all metadata, the
//!    rotation must be baked in, or photos would show sideways.
//! 5. **Resizing** to two variants: `thumb` (lists and grids) and `display`
//!    (full-screen views). Images are never upscaled.
//! 6. **Re-encoding.** This is the privacy step. Writing fresh files from raw
//!    pixels drops **all** metadata: GPS coordinates, camera serial numbers,
//!    timestamps. Opaque images become JPEG. Images with transparency
//!    (e.g. product cut-outs) become PNG to keep the alpha channel.
//!
//! The original upload is **not stored**. Keeping it would mean keeping the
//! metadata we promise to strip. `display` is the highest quality we keep.

use std::io::Cursor;

use axum::http::StatusCode;
use image::{
    DynamicImage, ImageDecoder, ImageFormat, ImageReader, Limits,
    codecs::{jpeg::JpegEncoder, png::PngEncoder},
    imageops::FilterType,
};
use serde::Serialize;

use crate::core::error::{AppError, AppResult};

/// Largest accepted upload. That's generous for phone photos (typically
/// 2–8 MB) while bounding memory and bandwidth per request.
pub const MAX_UPLOAD_BYTES: usize = 15 * 1024 * 1024;

/// Largest accepted width or height. That's above any phone camera, but
/// rejects bombs that claim absurd dimensions.
pub const MAX_DIMENSION: u32 = 12_000;

/// Longest edge of the `thumb` variant, in pixels. That's sharp at ~200 CSS
/// px on 2× screens.
pub const THUMB_EDGE: u32 = 400;

/// Longest edge of the `display` variant, in pixels. That's sharp
/// full-screen on phones.
pub const DISPLAY_EDGE: u32 = 1600;

/// JPEG quality for both variants: visually lossless for photos at a
/// fraction of the size.
const JPEG_QUALITY: u8 = 82;

/// Memory cap for decoding a single image.
const MAX_DECODE_ALLOC: u64 = 512 * 1024 * 1024;

/// The file format we store.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum OutputFormat {
    /// Opaque images.
    Jpeg,
    /// Images with transparency.
    Png,
}

impl OutputFormat {
    /// MIME type for `Content-Type`.
    pub fn content_type(self) -> &'static str {
        match self {
            Self::Jpeg => "image/jpeg",
            Self::Png => "image/png",
        }
    }

    /// File extension for storage keys.
    pub fn extension(self) -> &'static str {
        match self {
            Self::Jpeg => "jpg",
            Self::Png => "png",
        }
    }
}

/// One encoded size of an image.
#[derive(Debug, Clone)]
pub struct EncodedVariant {
    /// The encoded file.
    pub bytes: Vec<u8>,
    /// Width in pixels.
    pub width: u32,
    /// Height in pixels.
    pub height: u32,
}

/// The result of processing one upload.
#[derive(Debug, Clone)]
pub struct ProcessedImage {
    /// Format of both variants.
    pub format: OutputFormat,
    /// Small variant for lists and grids.
    pub thumb: EncodedVariant,
    /// Large variant for full views.
    pub display: EncodedVariant,
}

/// Validates, normalizes and re-encodes an uploaded image. See the module
/// docs for each step.
///
/// This is CPU-heavy (decode, resize, encode), so callers in async code run
/// it with `tokio::task::spawn_blocking`.
///
/// # Errors
///
/// - `413 images.too_large`: more than [`MAX_UPLOAD_BYTES`] (`details.maxBytes`)
/// - `415 images.unsupported_format`: not JPEG, PNG, WebP or GIF
/// - `422 images.dimensions_too_large`: wider or taller than [`MAX_DIMENSION`]
/// - `422 images.invalid`: the bytes look like an image but don't decode
pub fn process(input: &[u8]) -> AppResult<ProcessedImage> {
    if input.len() > MAX_UPLOAD_BYTES {
        return Err(
            AppError::new(StatusCode::PAYLOAD_TOO_LARGE, "images.too_large")
                .with_details(serde_json::json!({ "maxBytes": MAX_UPLOAD_BYTES })),
        );
    }

    let mut image = decode(input)?;
    let format = if image.color().has_alpha() {
        OutputFormat::Png
    } else {
        OutputFormat::Jpeg
    };
    // Normalize to 8-bit RGB(A): it's what the encoders take, and 16-bit or
    // float inputs (some PNGs) would otherwise fail to encode as JPEG.
    image = match format {
        OutputFormat::Jpeg => DynamicImage::ImageRgb8(image.into_rgb8()),
        OutputFormat::Png => DynamicImage::ImageRgba8(image.into_rgba8()),
    };

    Ok(ProcessedImage {
        format,
        display: encode(&fit(&image, DISPLAY_EDGE), format)?,
        thumb: encode(&fit(&image, THUMB_EDGE), format)?,
    })
}

/// Sniffs the format, decodes within limits and applies EXIF orientation.
fn decode(input: &[u8]) -> AppResult<DynamicImage> {
    let unsupported = || {
        AppError::new(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "images.unsupported_format",
        )
    };
    let format = image::guess_format(input).map_err(|_| unsupported())?;
    if !matches!(
        format,
        ImageFormat::Jpeg | ImageFormat::Png | ImageFormat::WebP | ImageFormat::Gif
    ) {
        return Err(unsupported());
    }

    let mut reader = ImageReader::with_format(Cursor::new(input), format);
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_DIMENSION);
    limits.max_image_height = Some(MAX_DIMENSION);
    limits.max_alloc = Some(MAX_DECODE_ALLOC);
    reader.limits(limits);

    let mut decoder = reader.into_decoder().map_err(decode_error)?;
    // A missing or unreadable orientation tag means "as stored".
    let orientation = decoder
        .orientation()
        .unwrap_or(image::metadata::Orientation::NoTransforms);
    let mut image = DynamicImage::from_decoder(decoder).map_err(decode_error)?;
    image.apply_orientation(orientation);
    Ok(image)
}

/// Maps decoder failures to client errors. Exceeded limits get their own
/// code, so the UI can say "too big" rather than "broken file".
fn decode_error(error: image::ImageError) -> AppError {
    match error {
        image::ImageError::Limits(_) => AppError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "images.dimensions_too_large",
        )
        .with_details(serde_json::json!({ "maxDimension": MAX_DIMENSION })),
        _ => AppError::new(StatusCode::UNPROCESSABLE_ENTITY, "images.invalid"),
    }
}

/// Shrinks the image to fit within `edge`×`edge`, keeping its aspect ratio.
/// Images that already fit are returned as is, never upscaled.
fn fit(image: &DynamicImage, edge: u32) -> DynamicImage {
    if image.width() <= edge && image.height() <= edge {
        image.clone()
    } else {
        image.resize(edge, edge, FilterType::Lanczos3)
    }
}

/// Encodes one variant. Encoding from raw pixels is what drops all metadata.
fn encode(image: &DynamicImage, format: OutputFormat) -> AppResult<EncodedVariant> {
    let mut bytes = Vec::new();
    let result = match format {
        OutputFormat::Jpeg => {
            image.write_with_encoder(JpegEncoder::new_with_quality(&mut bytes, JPEG_QUALITY))
        }
        OutputFormat::Png => image.write_with_encoder(PngEncoder::new(&mut bytes)),
    };
    result.map_err(AppError::internal)?;
    Ok(EncodedVariant {
        bytes,
        width: image.width(),
        height: image.height(),
    })
}

#[cfg(test)]
mod tests {
    use image::{Rgb, RgbImage, Rgba, RgbaImage};

    use super::*;

    /// Encodes a solid-colored opaque JPEG.
    fn jpeg(width: u32, height: u32) -> Vec<u8> {
        let img = DynamicImage::ImageRgb8(RgbImage::from_pixel(width, height, Rgb([200, 120, 90])));
        let mut out = Vec::new();
        img.write_with_encoder(JpegEncoder::new_with_quality(&mut out, 90))
            .unwrap();
        out
    }

    /// Inserts an EXIF (APP1) segment right after the JPEG start marker. The
    /// segment contains an Orientation tag and a GPSInfo pointer with a
    /// recognizable marker string, like a real phone photo would have.
    fn with_exif(jpeg: &[u8], orientation: u16) -> Vec<u8> {
        // Little-endian TIFF: header, IFD0 with two entries, GPS IFD with one.
        let mut tiff: Vec<u8> = b"II*\0".to_vec();
        tiff.extend(8u32.to_le_bytes()); // IFD0 offset
        tiff.extend(2u16.to_le_bytes()); // 2 entries
        // Orientation (0x0112), SHORT, count 1, value
        tiff.extend(0x0112u16.to_le_bytes());
        tiff.extend(3u16.to_le_bytes());
        tiff.extend(1u32.to_le_bytes());
        tiff.extend(u32::from(orientation).to_le_bytes());
        // GPSInfo IFD pointer (0x8825), LONG, count 1, offset 38
        tiff.extend(0x8825u16.to_le_bytes());
        tiff.extend(4u16.to_le_bytes());
        tiff.extend(1u32.to_le_bytes());
        tiff.extend(38u32.to_le_bytes());
        tiff.extend(0u32.to_le_bytes()); // no next IFD
        // GPS IFD at offset 38: one ASCII entry (GPSAreaInformation 0x001C)
        let marker = b"SECRET-GPS-60.1699N\0";
        tiff.extend(1u16.to_le_bytes());
        tiff.extend(0x001Cu16.to_le_bytes());
        tiff.extend(7u16.to_le_bytes()); // UNDEFINED
        tiff.extend((marker.len() as u32).to_le_bytes());
        tiff.extend(56u32.to_le_bytes()); // data offset
        tiff.extend(0u32.to_le_bytes());
        tiff.extend(marker);

        let mut payload = b"Exif\0\0".to_vec();
        payload.extend(&tiff);
        let mut out = jpeg[..2].to_vec(); // SOI
        out.extend([0xFF, 0xE1]);
        out.extend(((payload.len() + 2) as u16).to_be_bytes());
        out.extend(payload);
        out.extend(&jpeg[2..]);
        out
    }

    fn contains(haystack: &[u8], needle: &[u8]) -> bool {
        haystack.windows(needle.len()).any(|w| w == needle)
    }

    #[test]
    fn large_photos_get_both_variants_without_upscaling_or_distortion() {
        let out = process(&jpeg(3000, 2000)).unwrap();
        assert_eq!(out.format, OutputFormat::Jpeg);
        assert_eq!((out.display.width, out.display.height), (1600, 1067));
        assert_eq!((out.thumb.width, out.thumb.height), (400, 267));

        let small = process(&jpeg(300, 200)).unwrap();
        assert_eq!((small.display.width, small.display.height), (300, 200));
        assert_eq!((small.thumb.width, small.thumb.height), (300, 200));
    }

    #[test]
    fn exif_orientation_is_applied_and_all_metadata_is_stripped() {
        // Orientation 6 = "rotate 90° clockwise to display": a landscape
        // buffer that's really a portrait photo.
        let input = with_exif(&jpeg(800, 400), 6);
        assert!(contains(&input, b"SECRET-GPS"), "fixture carries GPS data");

        let out = process(&input).unwrap();
        assert_eq!(
            (out.display.width, out.display.height),
            (400, 800),
            "rotated upright"
        );
        for variant in [&out.display, &out.thumb] {
            assert!(
                !contains(&variant.bytes, b"Exif"),
                "EXIF segment must be gone"
            );
            assert!(
                !contains(&variant.bytes, b"SECRET-GPS"),
                "GPS data must be gone"
            );
        }
    }

    #[test]
    fn transparency_is_kept_as_png() {
        let img = DynamicImage::ImageRgba8(RgbaImage::from_pixel(50, 50, Rgba([0, 0, 0, 0])));
        let mut png = Vec::new();
        img.write_with_encoder(PngEncoder::new(&mut png)).unwrap();

        let out = process(&png).unwrap();
        assert_eq!(out.format, OutputFormat::Png);
        assert_eq!(out.format.content_type(), "image/png");
        let decoded = image::load_from_memory(&out.display.bytes).unwrap();
        assert!(decoded.color().has_alpha());
    }

    #[test]
    fn rejects_oversized_uploads_before_decoding() {
        let err = process(&vec![0; MAX_UPLOAD_BYTES + 1]).unwrap_err();
        assert_eq!(err.status(), StatusCode::PAYLOAD_TOO_LARGE);
        assert_eq!(err.code(), "images.too_large");
    }

    #[test]
    fn rejects_non_images_and_unsupported_formats() {
        for input in [
            &b"just some text"[..],
            b"%PDF-1.7 not an image",
            b"BM\0\0\0\0",
        ] {
            let err = process(input).unwrap_err();
            assert_eq!(err.code(), "images.unsupported_format", "{input:?}");
            assert_eq!(err.status(), StatusCode::UNSUPPORTED_MEDIA_TYPE);
        }
    }

    #[test]
    fn rejects_truncated_images() {
        let full = jpeg(100, 100);
        let err = process(&full[..full.len() / 3]).unwrap_err();
        assert_eq!(err.code(), "images.invalid");
    }

    #[test]
    fn rejects_decompression_bombs_by_declared_dimensions() {
        // A tiny PNG header that claims 20 000 × 20 000 pixels.
        let mut png = b"\x89PNG\r\n\x1a\n".to_vec();
        let mut ihdr = b"IHDR".to_vec();
        ihdr.extend(20_000u32.to_be_bytes());
        ihdr.extend(20_000u32.to_be_bytes());
        ihdr.extend([8, 2, 0, 0, 0]); // 8-bit RGB
        png.extend(13u32.to_be_bytes());
        png.extend(&ihdr);
        png.extend(crc32(&ihdr).to_be_bytes());

        let err = process(&png).unwrap_err();
        assert_eq!(err.code(), "images.dimensions_too_large");
    }

    /// CRC-32 for the PNG chunk fixture.
    fn crc32(data: &[u8]) -> u32 {
        let mut crc = 0xFFFF_FFFFu32;
        for &byte in data {
            crc ^= u32::from(byte);
            for _ in 0..8 {
                crc = if crc & 1 == 1 {
                    (crc >> 1) ^ 0xEDB8_8320
                } else {
                    crc >> 1
                };
            }
        }
        !crc
    }
}
