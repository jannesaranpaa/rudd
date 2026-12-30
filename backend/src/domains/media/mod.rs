//! # Media domain
//!
//! Owns the `images` table and the image files in object storage: storing
//! an upload, handing out URLs, and deleting images
//! (`docs/architecture.md` §3.7).
//!
//! Other domains never handle image bytes or storage keys themselves. They
//! call [`service::store`] with the uploaded bytes, keep the returned image
//! id in their own table (e.g. `products.image_id`), and call
//! [`service::urls`] when building a response.
//!
//! There are no HTTP routes here yet. Uploads always belong to something
//! (a product, a photo, an avatar), and need a signed-in user, so each
//! owning domain exposes its own upload endpoint once auth exists (#19).

pub mod model;
mod repo;
pub mod service;
