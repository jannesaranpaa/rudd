//! Integration tests for the application skeleton: health probes and the
//! middleware stack (request ids, CORS, compression).
//!
//! Tests drive the real router built by [`rudd::app`] in memory, with
//! `tower::ServiceExt::oneshot`, so no port is bound. Tests that need a
//! working database read `DATABASE_URL` (provided by `just test` from `.env`
//! locally, and by the Postgres service in CI).

use axum::{
    Router,
    body::Body,
    http::{Method, Request, StatusCode, header},
};
use http_body_util::BodyExt;
use rudd::{AppState, app, core::config::Config};
use serde_json::Value;
use tower::ServiceExt;

const FRONTEND: &str = "https://rudd.example";

/// Builds the app against `database_url`. The pool is lazy, so an
/// unreachable URL only fails when something queries it.
fn test_app(database_url: &str) -> Router {
    let config = Config::from_lookup(|key| match key {
        "DATABASE_URL" => Some(database_url.to_owned()),
        "RUDD_FRONTEND_ORIGIN" => Some(FRONTEND.to_owned()),
        _ => None,
    })
    .expect("test config is valid");
    let db = rudd::core::db::pool(&config).expect("valid database url");
    app(AppState::new(config, db))
}

/// The app wired to the real dev/CI database.
fn app_with_db() -> Router {
    let url = std::env::var("DATABASE_URL")
        .expect("DATABASE_URL must be set for integration tests: run `just up` and `just test`");
    test_app(&url)
}

/// The app wired to a port where nothing listens.
fn app_without_db() -> Router {
    test_app("postgres://rudd:rudd@127.0.0.1:1/rudd")
}

async fn send(app: Router, request: Request<Body>) -> axum::response::Response {
    app.oneshot(request).await.expect("router is infallible")
}

fn get(uri: &str) -> Request<Body> {
    Request::get(uri).body(Body::empty()).unwrap()
}

async fn json(response: axum::response::Response) -> Value {
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    serde_json::from_slice(&bytes).expect("body is JSON")
}

#[tokio::test]
async fn liveness_is_ok_even_without_a_database() {
    let response = send(app_without_db(), get("/healthz")).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(json(response).await, serde_json::json!({ "status": "ok" }));
}

#[tokio::test]
async fn readiness_is_ok_when_the_database_answers() {
    let response = send(app_with_db(), get("/readyz")).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(json(response).await, serde_json::json!({ "status": "ok" }));
}

#[tokio::test]
async fn readiness_is_unavailable_without_a_database() {
    let response = send(app_without_db(), get("/readyz")).await;
    assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(
        json(response).await,
        serde_json::json!({ "status": "unavailable" })
    );
}

#[tokio::test]
async fn unknown_routes_are_not_found() {
    let response = send(app_without_db(), get("/nope")).await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn generates_a_request_id_when_none_is_sent() {
    let response = send(app_without_db(), get("/healthz")).await;
    let id = response
        .headers()
        .get("x-request-id")
        .expect("response carries a request id")
        .to_str()
        .unwrap();
    assert_eq!(id.len(), 36, "expected a UUID, got {id}");
}

#[tokio::test]
async fn keeps_an_incoming_request_id() {
    let request = Request::get("/healthz")
        .header("x-request-id", "trace-me-123")
        .body(Body::empty())
        .unwrap();
    let response = send(app_without_db(), request).await;
    assert_eq!(response.headers()["x-request-id"], "trace-me-123");
}

/// A browser preflight from the frontend: allowed, with credentials, and the
/// request id header is both accepted and exposed.
#[tokio::test]
async fn cors_preflight_from_the_frontend_is_allowed_with_credentials() {
    let request = Request::builder()
        .method(Method::OPTIONS)
        .uri("/healthz")
        .header(header::ORIGIN, FRONTEND)
        .header(header::ACCESS_CONTROL_REQUEST_METHOD, "PATCH")
        .header(header::ACCESS_CONTROL_REQUEST_HEADERS, "content-type")
        .body(Body::empty())
        .unwrap();
    let response = send(app_without_db(), request).await;
    let headers = response.headers();
    assert_eq!(headers[header::ACCESS_CONTROL_ALLOW_ORIGIN], FRONTEND);
    assert_eq!(headers[header::ACCESS_CONTROL_ALLOW_CREDENTIALS], "true");
    assert!(
        headers[header::ACCESS_CONTROL_ALLOW_METHODS]
            .to_str()
            .unwrap()
            .contains("PATCH")
    );
}

#[tokio::test]
async fn cors_exposes_the_request_id_to_the_frontend() {
    let request = Request::get("/healthz")
        .header(header::ORIGIN, FRONTEND)
        .body(Body::empty())
        .unwrap();
    let response = send(app_without_db(), request).await;
    assert_eq!(
        response.headers()[header::ACCESS_CONTROL_ALLOW_ORIGIN],
        FRONTEND
    );
    assert!(
        response.headers()[header::ACCESS_CONTROL_EXPOSE_HEADERS]
            .to_str()
            .unwrap()
            .contains("x-request-id")
    );
}

/// Any other origin is never echoed back. With a single allowed origin,
/// tower-http always answers with *that* origin, and the browser blocks
/// the response because it doesn't match the page's own origin.
#[tokio::test]
async fn cors_never_allows_other_origins() {
    let request = Request::get("/healthz")
        .header(header::ORIGIN, "https://evil.example")
        .body(Body::empty())
        .unwrap();
    let response = send(app_without_db(), request).await;
    let allowed = response.headers().get(header::ACCESS_CONTROL_ALLOW_ORIGIN);
    assert_ne!(
        allowed.map(|v| v.to_str().unwrap()),
        Some("https://evil.example")
    );
    assert!(allowed.is_none_or(|v| v == FRONTEND));
}

/// Compression skips tiny bodies (tower-http's default threshold), so this
/// uses a stand-in route with a large response, wrapped in the same
/// middleware stack as the real app.
#[tokio::test]
async fn compresses_large_responses_when_the_client_accepts_it() {
    let config = Config::from_lookup(|key| {
        (key == "DATABASE_URL").then(|| "postgres://unused@localhost/x".to_owned())
    })
    .unwrap();
    let router = rudd::core::http::with_middleware(
        Router::new().route(
            "/big",
            axum::routing::get(|| async { "rudd ".repeat(1000) }),
        ),
        &config,
    );
    let request = Request::get("/big")
        .header(header::ACCEPT_ENCODING, "gzip")
        .body(Body::empty())
        .unwrap();
    let response = send(router, request).await;
    assert_eq!(response.headers()[header::CONTENT_ENCODING], "gzip");
}
