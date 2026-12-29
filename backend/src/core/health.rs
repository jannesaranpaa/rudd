//! # Health probes
//!
//! Two endpoints for the platform (and for us) to ask "are you OK?". They
//! answer two different questions, on purpose:
//!
//! - **`GET /healthz` (liveness)**: is the process up and serving HTTP? This
//!   never touches dependencies. If it fails, restarting the container is
//!   the right fix.
//! - **`GET /readyz` (readiness)**: can this instance do useful work right
//!   now? It checks the database with a short timeout. If it fails, the
//!   instance should get no traffic for now, but restarting it wouldn't
//!   help: a serverless database waking up isn't fixed by a restart.
//!
//! Both live outside `/api/v1` because they're operational endpoints, not
//! part of the product API. The bodies are tiny JSON objects so humans can
//! read them too.

use std::time::Duration;

use axum::{Json, Router, extract::State, http::StatusCode, routing::get};
use serde::Serialize;

use crate::AppState;

/// Upper bound for the readiness database check. Kept well below typical
/// probe timeouts, so the probe gets an answer instead of timing out itself.
const READINESS_DB_TIMEOUT: Duration = Duration::from_secs(2);

/// Body of both probe responses.
#[derive(Debug, Serialize)]
pub struct ProbeStatus {
    /// `"ok"` or `"unavailable"`.
    pub status: &'static str,
}

/// Routes for the health probes.
pub fn router() -> Router<AppState> {
    Router::new()
        .route("/healthz", get(liveness))
        .route("/readyz", get(readiness))
}

/// Liveness: answering at all is the whole check.
async fn liveness() -> Json<ProbeStatus> {
    Json(ProbeStatus { status: "ok" })
}

/// Readiness: `200` if the database answers a trivial query in time,
/// otherwise `503`. The underlying error is logged rather than returned,
/// because connection errors can reveal hostnames and usernames.
async fn readiness(State(state): State<AppState>) -> (StatusCode, Json<ProbeStatus>) {
    let check = sqlx::query("SELECT 1").execute(&state.db);
    match tokio::time::timeout(READINESS_DB_TIMEOUT, check).await {
        Ok(Ok(_)) => (StatusCode::OK, Json(ProbeStatus { status: "ok" })),
        Ok(Err(error)) => {
            tracing::warn!(%error, "readiness check: database query failed");
            unavailable()
        }
        Err(_) => {
            tracing::warn!(timeout = ?READINESS_DB_TIMEOUT, "readiness check: database timed out");
            unavailable()
        }
    }
}

/// The `503` response for a failed readiness check.
fn unavailable() -> (StatusCode, Json<ProbeStatus>) {
    (
        StatusCode::SERVICE_UNAVAILABLE,
        Json(ProbeStatus {
            status: "unavailable",
        }),
    )
}
