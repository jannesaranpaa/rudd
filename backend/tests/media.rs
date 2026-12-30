//! Integration tests for the media domain against real object storage
//! (RustFS locally and in CI) and a real database.
//!
//! They check the guarantees other domains rely on: catalog images are
//! publicly readable, user images only through presigned URLs, rejected
//! uploads leave nothing behind, and deletion removes both row and files.

mod common;

use axum::http::StatusCode;
use common::{TestApp, prepare_test_bucket};
use image::{DynamicImage, Rgb, RgbImage, codecs::jpeg::JpegEncoder};
use rudd::{
    core::storage::Area,
    domains::media::{
        model::{Image, Size},
        service,
    },
};
use sqlx::PgPool;

/// A 2000×1000 JPEG upload, like a phone photo.
fn photo() -> Vec<u8> {
    let img = DynamicImage::ImageRgb8(RgbImage::from_pixel(2000, 1000, Rgb([180, 110, 80])));
    let mut out = Vec::new();
    img.write_with_encoder(JpegEncoder::new_with_quality(&mut out, 90))
        .unwrap();
    out
}

/// An app with a ready test bucket.
async fn app(db: PgPool) -> TestApp {
    let app = TestApp::new(db);
    prepare_test_bucket(&app.state.storage).await;
    app
}

/// Anonymous HTTP GET, like a browser that isn't signed in to anything.
async fn fetch(url: &str) -> (reqwest::StatusCode, Option<String>, usize) {
    let res = reqwest::get(url).await.expect("S3 reachable");
    let status = res.status();
    let content_type = res
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .map(|v| v.to_str().unwrap().to_owned());
    let len = res.bytes().await.map(|b| b.len()).unwrap_or(0);
    (status, content_type, len)
}

async fn row_count(db: &PgPool) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM images")
        .fetch_one(db)
        .await
        .unwrap()
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn catalog_images_are_stored_and_publicly_readable(db: PgPool) {
    let app = app(db).await;
    let image = service::store(&app.state, None, Area::Catalog, photo())
        .await
        .unwrap();

    assert_eq!((image.width, image.height), (1600, 800));
    assert_eq!((image.thumb_width, image.thumb_height), (400, 200));
    assert_eq!(service::get(&app.state, image.id).await.unwrap(), image);

    let dto = service::urls(&app.state, &image).await.unwrap();
    assert!(
        dto.display_url
            .ends_with(&format!("catalog/{}/display.jpg", image.id)),
        "{}",
        dto.display_url
    );
    assert!(
        !dto.display_url.contains("X-Amz-Signature"),
        "public URLs aren't signed"
    );
    for url in [&dto.display_url, &dto.thumb_url] {
        let (status, content_type, len) = fetch(url).await;
        assert_eq!(status, reqwest::StatusCode::OK, "{url}");
        assert_eq!(content_type.as_deref(), Some("image/jpeg"));
        assert!(len > 0);
    }
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn user_images_are_private_except_through_presigned_urls(db: PgPool) {
    let app = app(db).await;
    let (user, _) = common::factories::user(&app, "jane@example.com").await;
    let owner = user.id;
    let image = service::store(&app.state, Some(owner), Area::User, photo())
        .await
        .unwrap();
    assert_eq!(image.owner_id, Some(owner));

    // The plain object URL is refused to anonymous readers…
    let plain = format!(
        "{}/{}",
        app.state.config.storage.public_base_url,
        image.key(Size::Display)
    );
    let (status, _, _) = fetch(&plain).await;
    assert_eq!(status, reqwest::StatusCode::FORBIDDEN, "{plain}");

    // …while the presigned URL works.
    let dto = service::urls(&app.state, &image).await.unwrap();
    assert!(
        dto.display_url.contains("X-Amz-Signature"),
        "{}",
        dto.display_url
    );
    let (status, content_type, _) = fetch(&dto.display_url).await;
    assert_eq!(status, reqwest::StatusCode::OK);
    assert_eq!(content_type.as_deref(), Some("image/jpeg"));
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn rejected_uploads_leave_nothing_behind(db: PgPool) {
    let app = app(db).await;
    let err = service::store(&app.state, None, Area::Catalog, b"not an image".to_vec())
        .await
        .unwrap_err();
    assert_eq!(err.status(), StatusCode::UNSUPPORTED_MEDIA_TYPE);
    assert_eq!(err.code(), "images.unsupported_format");
    assert_eq!(row_count(&app.db).await, 0);
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn deleting_removes_the_row_and_both_files(db: PgPool) {
    let app = app(db).await;
    let image: Image = service::store(&app.state, None, Area::Catalog, photo())
        .await
        .unwrap();
    let storage = &app.state.storage;
    let exists = |key: String| async move {
        storage
            .client()
            .head_object()
            .bucket(storage.bucket())
            .key(key)
            .send()
            .await
            .is_ok()
    };
    assert!(exists(image.key(Size::Display)).await);

    service::delete(&app.state, image.id).await.unwrap();

    assert_eq!(row_count(&app.db).await, 0);
    // Checked with credentials: anonymous readers get 403 for missing keys,
    // because S3 hides whether an object exists from anyone who can't list
    // the bucket.
    for size in [Size::Display, Size::Thumb] {
        assert!(
            !exists(image.key(size)).await,
            "{size:?} file should be gone"
        );
    }
    let err = service::delete(&app.state, image.id).await.unwrap_err();
    assert_eq!(err.code(), "images.not_found");
}
