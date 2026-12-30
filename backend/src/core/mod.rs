//! # Core
//!
//! Cross-cutting building blocks shared by every domain: configuration,
//! telemetry, the database pool, HTTP middleware and health probes. Domain
//! code (under `crate::domains`, added as features arrive) depends on `core`.
//! `core` never depends on a domain.
//!
//! See `docs/architecture.md` §3.4.

pub mod config;
pub mod db;
pub mod error;
pub mod extract;
pub mod health;
pub mod http;
pub mod id;
pub mod imaging;
pub mod mail;
pub mod openapi;
pub mod pagination;
pub mod storage;
pub mod telemetry;
