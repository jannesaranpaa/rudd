//! # Rudd backend
//!
//! The HTTP API behind Rudd, a platform for managing your makeup collection.
//!
//! The crate is a library plus a thin binary (`main.rs`). The library builds
//! the whole application ([`app`]), so integration tests can drive exactly
//! the router that production runs, without binding a port.
//!
//! Layout (see `docs/architecture.md` §3):
//! - [`core`]: configuration, telemetry, database pool, middleware, errors,
//!   extractors, pagination, OpenAPI, health probes.
//! - `domains`: one module per product domain (auth, products, collection…),
//!   added by the feature issues.

use std::sync::Arc;

use axum::{Router, http::StatusCode};
use sqlx::PgPool;
use utoipa_axum::router::OpenApiRouter;
use utoipa_swagger_ui::SwaggerUi;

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

/// Every documented route of the application, with its OpenAPI metadata.
///
/// This is the single place where modules are mounted. Product domains are
/// nested under `/api/v1` here as they arrive. Operational routes
/// (health probes) live at the root.
pub fn routes() -> OpenApiRouter<AppState> {
    core::openapi::base_router().merge(core::health::router())
}

/// The OpenAPI spec of the whole API, built from [`routes`] without starting
/// a server. Used by `rudd openapi` and by tests.
pub fn api_spec() -> utoipa::openapi::OpenApi {
    routes().split_for_parts().1
}

/// Builds the complete application: all routes, the API docs (spec at
/// `/openapi.json`, Swagger UI at `/docs`), and the standard middleware stack.
///
/// Unknown paths and unsupported methods answer with the standard error JSON
/// (`route_not_found`, `method_not_allowed`), like every other error.
pub fn app(state: AppState) -> Router {
    let (router, spec) = routes().split_for_parts();
    let router = router
        .merge(SwaggerUi::new("/docs").url("/openapi.json", spec))
        .fallback(|| async { AppError::not_found("route_not_found") })
        .method_not_allowed_fallback(|| async {
            AppError::new(StatusCode::METHOD_NOT_ALLOWED, "method_not_allowed")
        });
    core::http::with_middleware(router, &state.config).with_state(state)
}
