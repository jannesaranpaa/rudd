//! # Auth domain
//!
//! Accounts and how people prove who they are (`docs/architecture.md`
//! §3.6): registering with email and password, verifying the address,
//! signing in and out, and recognizing a signed-in browser by its session
//! cookie. It owns `users`, `credentials`, `sessions` and `email_tokens`.
//!
//! Other domains use it for one thing: [`CurrentUser`] and [`MaybeUser`],
//! the only way a handler learns who is calling.
//!
//! - [`service`]: the rules (no account enumeration, verified addresses
//!   only, hashed secrets).
//! - [`session`]: the cookie and the extractors.
//! - [`secret`]: tokens and password hashing.
//! - [`rate_limit`]: limits on the endpoints that check secrets or send
//!   email.
//! - `email`: the texts of the emails, in English and Finnish.
//!
//! Password reset (#20) and the session list (#21) build on the same
//! tables.

pub mod dto;
mod email;
pub mod model;
mod rate_limit;
mod repo;
mod routes;
pub mod secret;
pub mod service;
pub mod session;

pub use routes::router;
pub use session::{CurrentUser, MaybeUser};
