//! Business logic for images: store, describe, delete.
//!
//! ## Consistency between the database and object storage
//!
//! The two can't share a transaction, so the order of operations is chosen
//! so that failures leave, at worst, unreferenced *files*, never rows that
//! point at missing files:
//!
//! - **Store**: upload both files first, then insert the row. If the insert
//!   fails, the files are deleted again (best effort).
//! - **Delete**: delete the row first, then the files. If deleting a file
//!   fails, it's logged and left behind. No row points at it, so nobody can
//!   reach it.
//!
//! Stray files are harmless and invisible. A periodic sweep can remove them
//! if it's ever worth it.

use uuid::Uuid;

use super::{
    model::{Image, ImageDto, Size},
    repo,
};
use crate::{
    AppState,
    core::{
        error::{AppError, AppResult},
        id::new_id,
        imaging,
        storage::{Area, Storage},
    },
};

/// Processes an upload (see [`imaging::process`]), stores both variants, and
/// records the image.
///
/// `owner_id` is the uploading user (`None` for imports). `area` decides
/// who can read it: [`Area::Catalog`] for public catalog photos,
/// [`Area::User`] for personal ones.
///
/// # Errors
///
/// The client errors of [`imaging::process`] (`images.too_large`,
/// `images.unsupported_format`, `images.dimensions_too_large`,
/// `images.invalid`), or `500 internal` if storage or the database fails.
pub async fn store(
    state: &AppState,
    owner_id: Option<Uuid>,
    area: Area,
    upload: Vec<u8>,
) -> AppResult<Image> {
    // Decoding and resizing take tens to hundreds of milliseconds of pure
    // CPU. Run them off the async workers so other requests aren't stalled.
    let processed = tokio::task::spawn_blocking(move || imaging::process(&upload))
        .await
        .map_err(AppError::internal)??;

    let image = Image {
        id: new_id(),
        owner_id,
        area,
        format: processed.format,
        width: processed.display.width,
        height: processed.display.height,
        thumb_width: processed.thumb.width,
        thumb_height: processed.thumb.height,
        created_at: chrono::Utc::now(), // replaced by the database's value
    };

    let content_type = processed.format.content_type();
    let display_key = image.key(Size::Display);
    let thumb_key = image.key(Size::Thumb);
    let (display, thumb) = tokio::join!(
        state
            .storage
            .put(&display_key, processed.display.bytes, content_type),
        state
            .storage
            .put(&thumb_key, processed.thumb.bytes, content_type),
    );
    if let Err(error) = display.and(thumb) {
        remove_files(&state.storage, &image).await;
        return Err(error);
    }

    match repo::insert(&state.db, &image).await {
        Ok(stored) => Ok(stored),
        Err(error) => {
            remove_files(&state.storage, &image).await;
            Err(error.into())
        }
    }
}

/// Looks up an image by id.
///
/// # Errors
///
/// `404 images.not_found` if it doesn't exist.
pub async fn get(state: &AppState, id: Uuid) -> AppResult<Image> {
    repo::find(&state.db, id)
        .await?
        .ok_or_else(|| AppError::not_found("images.not_found"))
}

/// Builds the API representation of an image. Catalog images get permanent
/// public CDN URLs. User images get presigned URLs that expire.
///
/// **Call this only after deciding the viewer may see the image.** For user
/// images, the presigned URL *is* the access grant.
///
/// # Errors
///
/// `500 internal` if presigning fails (broken configuration).
pub async fn to_dto(storage: &Storage, image: &Image) -> AppResult<ImageDto> {
    let (thumb_url, display_url) = match image.area {
        Area::Catalog => (
            storage.public_url(&image.key(Size::Thumb)),
            storage.public_url(&image.key(Size::Display)),
        ),
        Area::User => (
            storage.presigned_get(&image.key(Size::Thumb)).await?,
            storage.presigned_get(&image.key(Size::Display)).await?,
        ),
    };
    Ok(ImageDto {
        id: image.id,
        thumb_url,
        display_url,
        width: image.width,
        height: image.height,
    })
}

/// Shorthand for [`to_dto`] with the app's storage.
///
/// # Errors
///
/// As [`to_dto`].
pub async fn urls(state: &AppState, image: &Image) -> AppResult<ImageDto> {
    to_dto(&state.storage, image).await
}

/// Deletes an image: the row first, then its files (see the module docs).
///
/// # Errors
///
/// `404 images.not_found` if it doesn't exist, or `500 internal` if the
/// database fails.
pub async fn delete(state: &AppState, id: Uuid) -> AppResult<()> {
    let image = get(state, id).await?;
    if repo::delete(&state.db, id).await?.rows_affected() == 0 {
        return Err(AppError::not_found("images.not_found"));
    }
    remove_files(&state.storage, &image).await;
    Ok(())
}

/// Removes both files of an image. Failures are logged, not returned: a
/// leftover file is invisible and harmless, and failing the user's request
/// over it would be worse.
async fn remove_files(storage: &Storage, image: &Image) {
    for size in [Size::Display, Size::Thumb] {
        let key = image.key(size);
        if let Err(error) = storage.delete(&key).await {
            tracing::warn!(%key, %error, "could not delete image file; leaving it orphaned");
        }
    }
}
