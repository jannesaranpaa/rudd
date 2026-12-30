//! # OpenAPI
//!
//! The API is documented from the code itself with `utoipa`. The spec can't
//! drift from the implementation, because the same router builds both
//! (`docs/architecture.md` §3.5):
//!
//! - Handlers are annotated with `#[utoipa::path]` and registered with
//!   `utoipa_axum`'s `routes!` on an [`OpenApiRouter`], which records the
//!   route *and* its documentation in one go.
//! - [`crate::routes`] composes every module's router. [`crate::app`]
//!   serves it, and [`crate::api_spec`] returns the merged spec.
//! - The spec is served at `/openapi.json`, with a Swagger UI at `/docs`.
//! - `rudd openapi` prints the spec. `just openapi` writes it to
//!   `api/openapi.json`, which is committed. CI regenerates it and fails if
//!   it differs, so the frontend's generated client always matches the
//!   server.
//!
//! ## Shared error responses
//!
//! Every error has the same body ([`ErrorBody`]). Instead of repeating it in
//! each path, the common cases are declared once here as reusable responses.
//! A path refers to them by name:
//!
//! ```ignore
//! #[utoipa::path(
//!     get, path = "/products/{id}", tag = "products",
//!     responses(
//!         (status = 200, body = ProductDto),
//!         (status = 404, response = NotFound),
//!         (status = 500, response = Internal),
//!     ),
//! )]
//! ```
//!
//! Each response's description lists the generic codes it can carry. A path
//! documents its domain-specific codes (e.g. `products.version_conflict`) in
//! its own description.

use utoipa::{
    Modify, OpenApi, ToResponse,
    openapi::{
        OpenApi as Spec,
        security::{ApiKey, ApiKeyValue, SecurityScheme},
    },
};
use utoipa_axum::router::OpenApiRouter;

use crate::core::error::{ErrorBody, FieldError};

/// Builds an empty [`OpenApiRouter`] that carries the API-wide metadata
/// (info, tags, shared components). [`crate::routes`] starts from this.
pub fn base_router<S>() -> OpenApiRouter<S>
where
    S: Clone + Send + Sync + 'static,
{
    OpenApiRouter::with_openapi(ApiDoc::openapi())
}

/// Serializes a spec the way `api/openapi.json` stores it: pretty-printed,
/// with a trailing newline, so diffs are readable and editors leave the file
/// alone.
pub fn to_pretty_json(spec: &Spec) -> String {
    let mut json = spec
        .to_pretty_json()
        .expect("an OpenAPI spec always serializes");
    json.push('\n');
    json
}

/// API-wide metadata and shared components. Paths are not listed here. They
/// come from the routers.
#[derive(OpenApi)]
#[openapi(
    info(
        title = "Rudd API",
        description = "HTTP API behind Rudd, a platform for managing your makeup collection.\n\n\
            **Errors** all share one shape, `ErrorBody`: `{ code, status, details? }`. \
            `code` is a stable identifier that the client translates as `error_<code>`. \
            The API never returns user-facing text.\n\n\
            **Lists** use keyset pagination: pass `limit` (1–100, default 25) and the \
            previous page's `nextCursor` as `cursor`.\n\n\
            Catalog data (brands, products, variants, ingredients) is available under the ODbL.",
        license(name = "AGPL-3.0-only", identifier = "AGPL-3.0-only"),
    ),
    tags(
        (name = "health", description = "Operational probes for the platform and for monitoring."),
        (name = "auth", description = "Accounts and sessions: register, verify the email address, \
            sign in and out. A session is the `rudd_session` cookie, which the API sets and the \
            browser sends back. Requests that change something must come from the web app's \
            origin (`403 cross_origin_request` otherwise)."),
    ),
    components(
        schemas(ErrorBody, FieldError),
        responses(BadRequest, Unauthorized, Forbidden, NotFound, Conflict, ValidationFailed, TooManyRequests, Internal),
    ),
    modifiers(&SessionCookie),
)]
struct ApiDoc;

/// Name of the session security scheme. Paths that need a signed-in user
/// declare `security(("session" = []))`.
pub const SESSION_SCHEME: &str = "session";

/// Declares the `rudd_session` cookie as the API's security scheme.
struct SessionCookie;

impl Modify for SessionCookie {
    fn modify(&self, spec: &mut Spec) {
        let components = spec.components.get_or_insert_with(Default::default);
        components.add_security_scheme(
            SESSION_SCHEME,
            SecurityScheme::ApiKey(ApiKey::Cookie(ApiKeyValue::with_description(
                "rudd_session",
                "The session cookie, set by `POST /api/v1/auth/login` and \
                 `POST /api/v1/auth/verify-email`. HttpOnly, so the browser sends it, \
                 not page scripts.",
            ))),
        );
    }
}

/// `400`: the request couldn't be understood.
#[derive(ToResponse)]
#[response(
    description = "The request is malformed. Codes: `invalid_json`, `invalid_body`, \
                   `invalid_path`, `invalid_query`, `invalid_cursor`, or a domain-specific code."
)]
pub struct BadRequest(pub ErrorBody);

/// `401`: not signed in.
#[derive(ToResponse)]
#[response(description = "Not signed in, or the session expired. Code: `unauthorized`.")]
pub struct Unauthorized(pub ErrorBody);

/// `403`: signed in, but not allowed.
#[derive(ToResponse)]
#[response(
    description = "Not allowed. Codes: `cross_origin_request` for a state-changing request \
                   from another site, or a domain-specific code."
)]
pub struct Forbidden(pub ErrorBody);

/// `404`: missing or hidden.
#[derive(ToResponse)]
#[response(
    description = "The resource doesn't exist, or the caller may not see it. Codes: \
                   `not_found`, `route_not_found`, or a domain-specific code."
)]
pub struct NotFound(pub ErrorBody);

/// `409`: conflicts with the current state.
#[derive(ToResponse)]
#[response(
    description = "The request conflicts with the current state, e.g. a stale \
                   `expectedVersion`. `details` may carry the current state."
)]
pub struct Conflict(pub ErrorBody);

/// `422`: fields failed validation.
#[derive(ToResponse)]
#[response(
    description = "Some fields are invalid. Code: `validation_failed`, with \
                   `details.fields: FieldError[]`."
)]
pub struct ValidationFailed(pub ErrorBody);

/// `429`: slow down.
#[derive(ToResponse)]
#[response(
    description = "Too many requests in a short time. Code: `too_many_requests`. \
                   `Retry-After` says how many seconds to wait.",
    headers(("Retry-After" = u64, description = "Seconds until another request is allowed."))
)]
pub struct TooManyRequests(pub ErrorBody);

/// `500`: our fault.
#[derive(ToResponse)]
#[response(
    description = "Something went wrong on the server. Code: `internal`. Safe to retry later."
)]
pub struct Internal(pub ErrorBody);
