//! Rate limiting for the endpoints that guess at secrets: login, register,
//! verifying an email and resending its link.
//!
//! Each client IP (see [`super::session::client_ip`]) may make a burst of
//! 5 such requests (`RUDD_AUTH_RATE_BURST`), then one more every 12 seconds
//! (5 a minute). That's
//! plenty for a person mistyping a password, and makes guessing passwords,
//! or flooding inboxes with verification emails, impractical. Past the
//! limit the answer is `429 too_many_requests` with `Retry-After`.
//!
//! The counters live in the server's memory. That's enough while the API
//! runs as a single container (`max_scale = 1`, infra/main/api.tf). With
//! more instances each one would count on its own.

use std::time::Duration;

use axum::{
    http::{HeaderValue, Request, header},
    response::IntoResponse,
};
use tower_governor::{
    GovernorError, GovernorLayer, governor::GovernorConfigBuilder, key_extractor::KeyExtractor,
};
use utoipa_axum::router::OpenApiRouter;

use super::session::client_ip;
use crate::core::error::AppError;

/// After the burst, one more request per this period.
const PERIOD: Duration = Duration::from_secs(12);

/// Keys the limit by client IP. Requests without one (only possible in
/// tests, which don't come over a socket) share a single key.
#[derive(Debug, Clone, Copy)]
struct ClientIp;

impl KeyExtractor for ClientIp {
    type Key = String;

    fn extract<T>(&self, req: &Request<T>) -> Result<Self::Key, GovernorError> {
        Ok(client_ip(req.headers(), req.extensions().get())
            .map_or_else(|| "unknown".to_owned(), |ip| ip.to_string()))
    }
}

/// Applies the limit, with bursts of `burst` requests, to every route of
/// `router`. Each call starts its own counters.
pub fn limit<S>(router: OpenApiRouter<S>, burst: u32) -> OpenApiRouter<S>
where
    S: Clone + Send + Sync + 'static,
{
    let config = GovernorConfigBuilder::default()
        .key_extractor(ClientIp)
        .period(PERIOD)
        .burst_size(burst.max(1))
        .finish()
        .expect("the period and burst are non-zero");
    let layer = GovernorLayer::new(config).error_handler(|error| match error {
        GovernorError::TooManyRequests { wait_time, .. } => {
            let mut response = AppError::too_many_requests().into_response();
            response
                .headers_mut()
                .insert(header::RETRY_AFTER, HeaderValue::from(wait_time));
            response
        }
        other => {
            AppError::internal(anyhow::anyhow!("rate limiter failed: {other}")).into_response()
        }
    });
    router.layer(layer)
}
