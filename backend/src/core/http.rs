//! # HTTP middleware
//!
//! The tower middleware stack wrapped around every route. The order matters.
//! Requests pass through the layers top to bottom, and responses pass back
//! bottom to top:
//!
//! 1. **Request id**: reuse an incoming `x-request-id`, or generate a UUID. It
//!    comes first so that everything below, including the trace span, can
//!    see it.
//! 2. **Trace**: one span per request (method, path, request id), with
//!    latency and status logged on the response.
//! 3. **Propagate request id**: copy the id onto the response, so a user
//!    reporting an error can quote it and we can find the matching log lines.
//! 4. **CORS**: only the configured frontend origin, with credentials, because
//!    sessions are cookies (`docs/architecture.md` §3.6). It sits above the
//!    layers that can produce error responses, so those get CORS headers too
//!    and the browser can read them.
//! 5. **Compression**: gzip/brotli for clients that ask for it.
//! 6. **Catch panic**: a panicking handler becomes the standard `500 internal`
//!    error JSON instead of a dropped
//!    connection.
//! 7. **Timeout**: a request that runs longer than the configured limit gets
//!    `408`.
//! 8. **CSRF**: a state-changing request (anything but GET, HEAD, OPTIONS)
//!    from another site is refused with `403 cross_origin_request`. Sessions
//!    are cookies, which the browser attaches to cross-site requests too,
//!    so this is what stops another site from acting as the signed-in user.
//!    It uses the browser's `Sec-Fetch-Site` header and trusts exactly one
//!    `Origin`, the frontend (`docs/architecture.md` §3.6). It's innermost,
//!    right around the routes, so its refusal gets CORS headers and the
//!    frontend can read it.

use axum::{
    Router,
    http::{HeaderName, Method, Request, StatusCode, header},
    response::{IntoResponse, Response},
};
use tower_http::{
    ServiceBuilderExt,
    catch_panic::CatchPanicLayer,
    compression::CompressionLayer,
    cors::CorsLayer,
    csrf::{CsrfLayer, ProtectionError},
    request_id::MakeRequestUuid,
    timeout::TimeoutLayer,
    trace::{DefaultOnResponse, TraceLayer},
};
use tracing::Level;

use crate::core::{config::Config, error::AppError};

/// The header carrying the request id in both directions.
pub const REQUEST_ID_HEADER: HeaderName = HeaderName::from_static("x-request-id");

/// How long browsers may cache a CORS preflight response, in seconds.
const CORS_MAX_AGE_SECS: u64 = 60 * 60;

/// Wraps `router` in the standard middleware stack described in the module docs.
pub fn with_middleware<S>(router: Router<S>, config: &Config) -> Router<S>
where
    S: Clone + Send + Sync + 'static,
{
    let stack = tower::ServiceBuilder::new()
        .set_x_request_id(MakeRequestUuid)
        .layer(
            TraceLayer::new_for_http()
                .make_span_with(|req: &Request<_>| {
                    let request_id = req
                        .headers()
                        .get(&REQUEST_ID_HEADER)
                        .and_then(|v| v.to_str().ok())
                        .unwrap_or("-");
                    tracing::info_span!(
                        "request",
                        method = %req.method(),
                        path = %req.uri().path(),
                        request_id,
                    )
                })
                .on_response(DefaultOnResponse::new().level(Level::INFO)),
        )
        .propagate_x_request_id()
        .layer(cors(config))
        .layer(CompressionLayer::new())
        .layer(CatchPanicLayer::custom(panic_response))
        .layer(TimeoutLayer::with_status_code(
            StatusCode::REQUEST_TIMEOUT,
            config.request_timeout,
        ))
        .layer(csrf(config));

    router.layer(stack)
}

/// Turns a handler panic into the standard `500 internal` error JSON. The
/// panic message is logged (through [`AppError::internal`]) and never sent.
fn panic_response(payload: Box<dyn std::any::Any + Send + 'static>) -> Response {
    let message = payload
        .downcast_ref::<&str>()
        .map(|s| (*s).to_owned())
        .or_else(|| payload.downcast_ref::<String>().cloned())
        .unwrap_or_else(|| "non-string panic payload".to_owned());
    AppError::internal(anyhow::anyhow!("handler panicked: {message}")).into_response()
}

/// Cross-site request forgery protection. See the module docs.
fn csrf(config: &Config) -> CsrfLayer<impl Fn(ProtectionError) -> Response + Clone + use<>> {
    let origin = config
        .frontend_origin
        .to_str()
        .expect("the frontend origin was validated as ASCII when the config was parsed");
    CsrfLayer::new()
        .add_trusted_origin(origin)
        .expect(
            "the frontend origin was validated as scheme://host[:port] when the config was parsed",
        )
        .with_rejection_response(|_: ProtectionError| {
            AppError::forbidden("cross_origin_request").into_response()
        })
}

/// CORS for exactly one origin, the frontend, with credentials (cookies)
/// allowed. Wildcards are not an option once credentials are involved, and
/// we wouldn't want them anyway.
fn cors(config: &Config) -> CorsLayer {
    CorsLayer::new()
        .allow_origin(config.frontend_origin.clone())
        .allow_credentials(true)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
        ])
        .allow_headers([header::CONTENT_TYPE, header::ACCEPT, REQUEST_ID_HEADER])
        .expose_headers([REQUEST_ID_HEADER])
        .max_age(std::time::Duration::from_secs(CORS_MAX_AGE_SECS))
}
