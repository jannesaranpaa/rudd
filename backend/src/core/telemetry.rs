//! # Telemetry
//!
//! Sets up `tracing`, the logging and diagnostics backbone of the server.
//!
//! - **Levels** come from `RUST_LOG` (standard `EnvFilter` syntax). When it's
//!   unset, we log `info` from dependencies and `debug` from our own crate:
//!   detailed enough to follow a request locally without drowning in hyper
//!   internals.
//! - **Format** comes from [`LogFormat`]: readable output for development and
//!   one-JSON-object-per-line in production, so Scaleway Cockpit can index the
//!   fields (request id, status, latency…).
//!
//! The per-request spans themselves are created by the HTTP middleware (see
//! [`crate::core::http`]).

use tracing_subscriber::{EnvFilter, fmt, layer::SubscriberExt, util::SubscriberInitExt};

use crate::core::config::LogFormat;

/// Default filter when `RUST_LOG` isn't set.
const DEFAULT_FILTER: &str = "info,rudd=debug,tower_http=debug";

/// Installs the global tracing subscriber. Call once, at the start of `main`.
///
/// # Panics
///
/// Panics if a global subscriber is already installed. That's a programming
/// error, not a runtime condition.
pub fn init(format: LogFormat) {
    let filter =
        EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new(DEFAULT_FILTER));
    let registry = tracing_subscriber::registry().with(filter);
    match format {
        LogFormat::Pretty => registry.with(fmt::layer()).init(),
        LogFormat::Json => registry
            .with(
                fmt::layer()
                    .json()
                    .flatten_event(true)
                    .with_current_span(true),
            )
            .init(),
    }
}
