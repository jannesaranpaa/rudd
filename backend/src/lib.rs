//! # Rudd backend
//!
//! The HTTP API behind Rudd, a platform for managing your makeup collection.
//!
//! The crate is a library plus a thin binary (`main.rs`). The library builds
//! the whole application ([`app`]), so integration tests can drive exactly
//! the router that production runs, without binding a port.
//!
//! Layout (see `docs/architecture.md` §3):
//! - [`core`]: configuration, telemetry, database pool, middleware, health probes.
//! - `domains`: one module per product domain (auth, products, collection…),
//!   added by the feature issues.

use std::sync::Arc;

use axum::{Router, http::StatusCode};
use sqlx::PgPool;

pub mod core;

use crate::core::{config::Config, error::AppError};

/// State shared by every handler. It's cheap to clone: the pool is reference
/// counted internally and the config sits behind an [`Arc`].
#[derive(Clone)]
pub struct AppState {
    /// Parsed configuration.
    pub config: Arc<Config>,
    /// Postgres connection pool.
    pub db: PgPool,
}

impl AppState {
    /// Bundles configuration and pool into shared state.
    pub fn new(config: Config, db: PgPool) -> Self {
        Self {
            config: Arc::new(config),
            db,
        }
    }
}

/// Builds the complete application: all routes plus the standard middleware
/// stack.
///
/// Unknown paths and unsupported methods answer with the standard error JSON
/// (`route_not_found`, `method_not_allowed`), like every other error.
pub fn app(state: AppState) -> Router {
    let router = Router::new()
        .merge(core::health::router())
        .fallback(|| async { AppError::not_found("route_not_found") })
        .method_not_allowed_fallback(|| async {
            AppError::new(StatusCode::METHOD_NOT_ALLOWED, "method_not_allowed")
        });
    core::http::with_middleware(router, &state.config).with_state(state)
}
