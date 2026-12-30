//! # Domains
//!
//! One module per product domain, each owning its tables
//! (`docs/architecture.md` §3.2–3.3). A domain's SQL lives only in its own
//! `repo`. Other code goes through its `service`.

pub mod auth;
pub mod media;
