//! SQL for the `images` table. Only this domain's service calls it.

use sqlx::{PgExecutor, postgres::PgQueryResult};
use uuid::Uuid;

use super::model::Image;
use crate::core::{imaging::OutputFormat, storage::Area};

/// Row as stored. It's converted into [`Image`] so the rest of the code
/// works with real types (unsigned sizes, a format enum) instead of SQL ones.
struct ImageRow {
    id: Uuid,
    owner_id: Option<Uuid>,
    area: Area,
    format: String,
    width: i32,
    height: i32,
    thumb_width: i32,
    thumb_height: i32,
    created_at: chrono::DateTime<chrono::Utc>,
}

impl From<ImageRow> for Image {
    fn from(row: ImageRow) -> Self {
        // The CHECK constraints guarantee positive sizes and a known format.
        let size = |v: i32| u32::try_from(v).expect("CHECK (> 0) holds");
        Self {
            id: row.id,
            owner_id: row.owner_id,
            area: row.area,
            format: match row.format.as_str() {
                "png" => OutputFormat::Png,
                _ => OutputFormat::Jpeg,
            },
            width: size(row.width),
            height: size(row.height),
            thumb_width: size(row.thumb_width),
            thumb_height: size(row.thumb_height),
            created_at: row.created_at,
        }
    }
}

/// The text stored in `images.format`.
fn format_name(format: OutputFormat) -> &'static str {
    match format {
        OutputFormat::Jpeg => "jpeg",
        OutputFormat::Png => "png",
    }
}

/// Converts a pixel size for storage. Processed images are at most 1600 px,
/// far below `i32::MAX`.
fn pixels(value: u32) -> i32 {
    i32::try_from(value).expect("image dimensions fit in i32")
}

/// Inserts an image row and returns it with its database-assigned
/// `created_at`.
pub async fn insert(db: impl PgExecutor<'_>, image: &Image) -> sqlx::Result<Image> {
    let row = sqlx::query_as!(
        ImageRow,
        r#"INSERT INTO images (id, owner_id, area, format, width, height, thumb_width, thumb_height)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id, owner_id, area AS "area: Area", format,
                     width, height, thumb_width, thumb_height, created_at"#,
        image.id,
        image.owner_id,
        image.area as Area,
        format_name(image.format),
        pixels(image.width),
        pixels(image.height),
        pixels(image.thumb_width),
        pixels(image.thumb_height),
    )
    .fetch_one(db)
    .await?;
    Ok(row.into())
}

/// Finds an image by id.
pub async fn find(db: impl PgExecutor<'_>, id: Uuid) -> sqlx::Result<Option<Image>> {
    let row = sqlx::query_as!(
        ImageRow,
        r#"SELECT id, owner_id, area AS "area: Area", format,
                  width, height, thumb_width, thumb_height, created_at
           FROM images WHERE id = $1"#,
        id,
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(Into::into))
}

/// Deletes an image row. Reports how many rows were deleted (0 or 1).
pub async fn delete(db: impl PgExecutor<'_>, id: Uuid) -> sqlx::Result<PgQueryResult> {
    sqlx::query!("DELETE FROM images WHERE id = $1", id)
        .execute(db)
        .await
}
