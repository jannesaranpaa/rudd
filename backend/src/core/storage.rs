//! # Object storage
//!
//! A thin wrapper around the S3 API for storing image files
//! (`docs/architecture.md` §3.7). Production uses Scaleway Object Storage,
//! and development uses RustFS from `compose.yaml`. Both speak S3, so the
//! code is the same.
//!
//! ## One bucket, two areas
//!
//! Everything lives in one bucket, split by key prefix into two [`Area`]s
//! with different access rules:
//!
//! - **`catalog/`** is publicly readable (a bucket policy allows anonymous
//!   `GetObject` on this prefix only). Product and brand photos are public
//!   content, so they're served directly from the CDN at
//!   `{S3_PUBLIC_BASE_URL}/catalog/…`, cacheable forever.
//! - **`user/`** is private. Users' own photos and avatars can only be read
//!   through short-lived **presigned URLs**, which the API hands out *after*
//!   checking that the viewer may see the image. Leaking a URL exposes the
//!   image only until the URL expires.
//!
//! Keys are written once and never overwritten (each image gets a new id),
//! so objects are marked immutable for caches.
//!
//! ## Compatibility settings
//!
//! - **Path-style addressing** (`endpoint/bucket/key`) works on both RustFS
//!   and Scaleway, so one setting serves every environment.
//! - **Checksums only when required**: recent AWS SDKs add CRC checksums to
//!   every upload by default, which some S3-compatible services reject.
//!   Limiting them to operations that require them keeps uploads portable.

use std::time::Duration;

use aws_sdk_s3::{
    Client,
    config::{
        BehaviorVersion, Credentials, Region, RequestChecksumCalculation,
        ResponseChecksumValidation,
    },
    presigning::PresigningConfig,
    primitives::ByteStream,
};

use crate::core::{
    config::StorageConfig,
    error::{AppError, AppResult},
};

/// How long a presigned URL for a private image stays valid. Long enough to
/// load a page and scroll through it, short enough that a leaked URL soon
/// stops working.
pub const PRESIGNED_URL_TTL: Duration = Duration::from_secs(15 * 60);

/// `Cache-Control` for stored objects. Keys never change content, so caches
/// may keep them forever.
const IMMUTABLE: &str = "public, max-age=31536000, immutable";

/// Which part of the bucket an object lives in, and therefore who may read it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, serde::Serialize, serde::Deserialize)]
#[sqlx(type_name = "storage_area", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum Area {
    /// Public catalog content, readable by anyone through the CDN.
    Catalog,
    /// Private user content, readable only through presigned URLs.
    User,
}

impl Area {
    /// The key prefix for this area, without a trailing slash.
    pub fn prefix(self) -> &'static str {
        match self {
            Self::Catalog => "catalog",
            Self::User => "user",
        }
    }
}

/// Handle to the image bucket. It's cheap to clone, because the S3 client
/// shares its connection pool internally.
#[derive(Clone, Debug)]
pub struct Storage {
    client: Client,
    bucket: String,
    public_base_url: String,
}

impl Storage {
    /// Builds the client from configuration. This doesn't touch the network.
    pub fn new(config: &StorageConfig) -> Self {
        let credentials = Credentials::new(
            &config.access_key,
            &config.secret_key,
            None,
            None,
            "rudd-config",
        );
        let s3_config = aws_sdk_s3::Config::builder()
            .behavior_version(BehaviorVersion::latest())
            .region(Region::new(config.region.clone()))
            .endpoint_url(&config.endpoint)
            .credentials_provider(credentials)
            .force_path_style(true)
            .request_checksum_calculation(RequestChecksumCalculation::WhenRequired)
            .response_checksum_validation(ResponseChecksumValidation::WhenRequired)
            .build();
        Self {
            client: Client::from_conf(s3_config),
            bucket: config.bucket.clone(),
            public_base_url: config.public_base_url.clone(),
        }
    }

    /// The underlying S3 client, for setup tasks such as creating the bucket
    /// in tests.
    pub fn client(&self) -> &Client {
        &self.client
    }

    /// The bucket name.
    pub fn bucket(&self) -> &str {
        &self.bucket
    }

    /// Uploads an object, marked immutable for caches.
    ///
    /// # Errors
    ///
    /// `500 internal` if the upload fails. The cause is logged.
    pub async fn put(&self, key: &str, body: Vec<u8>, content_type: &str) -> AppResult<()> {
        self.client
            .put_object()
            .bucket(&self.bucket)
            .key(key)
            .body(ByteStream::from(body))
            .content_type(content_type)
            .cache_control(IMMUTABLE)
            .send()
            .await
            .map_err(|e| {
                AppError::internal(anyhow::Error::new(e).context(format!("S3 put {key}")))
            })?;
        Ok(())
    }

    /// Deletes an object. Deleting a key that doesn't exist succeeds, as S3
    /// defines it.
    ///
    /// # Errors
    ///
    /// `500 internal` if the request fails.
    pub async fn delete(&self, key: &str) -> AppResult<()> {
        self.client
            .delete_object()
            .bucket(&self.bucket)
            .key(key)
            .send()
            .await
            .map_err(|e| {
                AppError::internal(anyhow::Error::new(e).context(format!("S3 delete {key}")))
            })?;
        Ok(())
    }

    /// The permanent public URL of a **catalog** object.
    pub fn public_url(&self, key: &str) -> String {
        debug_assert!(
            key.starts_with(Area::Catalog.prefix()),
            "only catalog objects are public: {key}"
        );
        format!("{}/{key}", self.public_base_url)
    }

    /// A temporary URL for reading a **private** object, valid for
    /// [`PRESIGNED_URL_TTL`]. Only call this after the visibility check
    /// has passed.
    ///
    /// Signing happens locally, without a network request.
    ///
    /// # Errors
    ///
    /// `500 internal` if signing fails, which means the configuration is broken.
    pub async fn presigned_get(&self, key: &str) -> AppResult<String> {
        let presigning =
            PresigningConfig::expires_in(PRESIGNED_URL_TTL).map_err(AppError::internal)?;
        let request = self
            .client
            .get_object()
            .bucket(&self.bucket)
            .key(key)
            .presigned(presigning)
            .await
            .map_err(|e| {
                AppError::internal(anyhow::Error::new(e).context(format!("presign {key}")))
            })?;
        Ok(request.uri().to_owned())
    }
}
