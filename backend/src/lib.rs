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
//! - [`domains`]: one module per product domain (media, and auth, products,
//!   collection… as the feature issues add them).

use std::sync::Arc;

use axum::{Router, http::StatusCode};
use sqlx::PgPool;
use utoipa_axum::router::OpenApiRouter;
use utoipa_swagger_ui::SwaggerUi;

pub mod core;
pub mod domains;

use crate::core::{config::Config, error::AppError, mail::Mailer, storage::Storage};

/// State shared by every handler. It's cheap to clone: the pool is reference
/// counted internally and the config sits behind an [`Arc`].
#[derive(Clone)]
pub struct AppState {
    /// Parsed configuration.
    pub config: Arc<Config>,
    /// Postgres connection pool.
    pub db: PgPool,
    /// Object storage for images.
    pub storage: Storage,
    /// Outgoing email.
    pub mailer: Mailer,
}

impl AppState {
    /// Bundles configuration, pool, mailer and storage client into shared
    /// state. Building the storage client doesn't touch the network. The
    /// mailer is passed in, so tests can use [`Mailer::memory`].
    pub fn new(config: Config, db: PgPool, mailer: Mailer) -> Self {
        let storage = Storage::new(&config.storage);
        Self {
            config: Arc::new(config),
            db,
            storage,
            mailer,
        }
    }
}

/// Every documented route of the application, with its OpenAPI metadata.
///
/// This is the single place where modules are mounted. Product domains are
/// nested under `/api/v1` here as they arrive. Operational routes
/// (health probes) live at the root.
pub fn routes() -> OpenApiRouter<AppState> {
    routes_with(&RouteSettings::default())
}

/// Settings that change how routes behave, not which routes exist. The
/// spec is the same for any of them.
struct RouteSettings {
    auth_rate_burst: u32,
}

impl Default for RouteSettings {
    fn default() -> Self {
        Self { auth_rate_burst: 5 }
    }
}

fn routes_with(settings: &RouteSettings) -> OpenApiRouter<AppState> {
    let api = OpenApiRouter::new().nest("/auth", domains::auth::router(settings.auth_rate_burst));
    core::openapi::base_router()
        .merge(core::health::router())
        .nest("/api/v1", api)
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
    let settings = RouteSettings {
        auth_rate_burst: state.config.auth_rate_burst,
    };
    let (router, spec) = routes_with(&settings).split_for_parts();
    let router = router
        .merge(SwaggerUi::new("/docs").url("/openapi.json", spec))
        .fallback(|| async { AppError::not_found("route_not_found") })
        .method_not_allowed_fallback(|| async {
            AppError::new(StatusCode::METHOD_NOT_ALLOWED, "method_not_allowed")
        });
    core::http::with_middleware(router, &state.config).with_state(state)
}
