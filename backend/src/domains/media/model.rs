//! Types of the media domain.

use chrono::{DateTime, Utc};
use serde::Serialize;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::core::{imaging::OutputFormat, storage::Area};

/// A stored image, i.e. one row of `images`. The two files it describes live
/// in object storage under keys derived by [`Image::key`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Image {
    /// Primary key, also part of the storage keys.
    pub id: Uuid,
    /// Uploader, if any (catalog imports have none).
    pub owner_id: Option<Uuid>,
    /// Public catalog or private user area.
    pub area: Area,
    /// File format of both variants.
    pub format: OutputFormat,
    /// Size of the `display` variant.
    pub width: u32,
    /// Size of the `display` variant.
    pub height: u32,
    /// Size of the `thumb` variant.
    pub thumb_width: u32,
    /// Size of the `thumb` variant.
    pub thumb_height: u32,
    /// When it was stored.
    pub created_at: DateTime<Utc>,
}

/// The two stored sizes of an image.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Size {
    /// Small, for lists and grids.
    Thumb,
    /// Large, for full views.
    Display,
}

impl Image {
    /// The object storage key of one size, e.g.
    /// `catalog/0193…/display.jpg`. Keys are derived rather than stored, so
    /// they can never disagree with the row.
    pub fn key(&self, size: Size) -> String {
        let name = match size {
            Size::Thumb => "thumb",
            Size::Display => "display",
        };
        format!(
            "{}/{}/{name}.{}",
            self.area.prefix(),
            self.id,
            self.format.extension()
        )
    }
}

/// How an image appears in API responses: URLs for both sizes plus the
/// dimensions, so the client can reserve space before the image loads (no
/// layout jump).
///
/// For private images the URLs are presigned and expire after about 15
/// minutes, so clients shouldn't cache them for longer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ImageDto {
    /// Image id.
    pub id: Uuid,
    /// URL of the small variant (longest edge ≤ 400 px).
    pub thumb_url: String,
    /// URL of the large variant (longest edge ≤ 1600 px).
    pub display_url: String,
    /// Width of the large variant in pixels.
    pub width: u32,
    /// Height of the large variant in pixels.
    pub height: u32,
}
