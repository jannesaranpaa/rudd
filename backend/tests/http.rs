//! Integration tests for the application skeleton: health probes, the
//! middleware stack (request ids, CORS, compression, panics) and the JSON
//! fallbacks for unknown routes and methods.

mod common;

use axum::{
    Router,
    body::Body,
    http::{Method, Request, StatusCode, header},
    routing::get,
};
use common::{FRONTEND, TestApp, test_config};
use serde_json::json;
use sqlx::PgPool;

#[tokio::test]
async fn liveness_is_ok_even_without_a_database() {
    let res = TestApp::without_db().get("/healthz").await;
    assert_eq!(res.status, StatusCode::OK);
    assert_eq!(res.json(), json!({ "status": "ok" }));
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn readiness_is_ok_when_the_database_answers(db: PgPool) {
    let res = TestApp::new(db).get("/readyz").await;
    assert_eq!(res.status, StatusCode::OK);
    assert_eq!(res.json(), json!({ "status": "ok" }));
}

#[tokio::test]
async fn readiness_is_unavailable_without_a_database() {
    let res = TestApp::without_db().get("/readyz").await;
    assert_eq!(res.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(res.json(), json!({ "status": "unavailable" }));
}

#[tokio::test]
async fn unknown_routes_get_the_standard_error() {
    TestApp::without_db()
        .get("/nope")
        .await
        .assert_error(StatusCode::NOT_FOUND, "route_not_found");
}

#[tokio::test]
async fn unsupported_methods_get_the_standard_error() {
    TestApp::without_db()
        .delete("/healthz")
        .await
        .assert_error(StatusCode::METHOD_NOT_ALLOWED, "method_not_allowed");
}

#[tokio::test]
async fn panics_become_internal_errors_without_leaking_the_message() {
    let config = test_config(common::UNREACHABLE_DB);
    let router = rudd::core::http::with_middleware(
        Router::new().route(
            "/boom",
            get(|| async {
                panic!("secret internal detail");
                #[allow(unreachable_code)]
                ""
            }),
        ),
        &config,
    );
    let app = TestApp::from_router(router, TestApp::without_db().state);
    let res = app.get("/boom").await;
    res.assert_error(StatusCode::INTERNAL_SERVER_ERROR, "internal");
    assert!(!String::from_utf8_lossy(&res.body).contains("secret"));
}

#[tokio::test]
async fn generates_a_request_id_when_none_is_sent() {
    let res = TestApp::without_db().get("/healthz").await;
    let id = res.headers["x-request-id"].to_str().unwrap();
    assert_eq!(id.len(), 36, "expected a UUID, got {id}");
}

#[tokio::test]
async fn keeps_an_incoming_request_id() {
    let request = Request::get("/healthz")
        .header("x-request-id", "trace-me-123")
        .body(Body::empty())
        .unwrap();
    let res = TestApp::without_db().send(request).await;
    assert_eq!(res.headers["x-request-id"], "trace-me-123");
}

/// A browser preflight from the frontend: allowed, with credentials.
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
    let res = TestApp::without_db().send(request).await;
    assert_eq!(res.headers[header::ACCESS_CONTROL_ALLOW_ORIGIN], FRONTEND);
    assert_eq!(
        res.headers[header::ACCESS_CONTROL_ALLOW_CREDENTIALS],
        "true"
    );
    assert!(
        res.headers[header::ACCESS_CONTROL_ALLOW_METHODS]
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
    let res = TestApp::without_db().send(request).await;
    assert_eq!(res.headers[header::ACCESS_CONTROL_ALLOW_ORIGIN], FRONTEND);
    assert!(
        res.headers[header::ACCESS_CONTROL_EXPOSE_HEADERS]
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
    let res = TestApp::without_db().send(request).await;
    let allowed = res.headers.get(header::ACCESS_CONTROL_ALLOW_ORIGIN);
    assert!(allowed.is_none_or(|v| v == FRONTEND), "{allowed:?}");
}

/// Compression skips tiny bodies (tower-http's default threshold), so this
/// uses a stand-in route with a large response, wrapped in the same
/// middleware stack as the real app.
#[tokio::test]
async fn compresses_large_responses_when_the_client_accepts_it() {
    let config = test_config(common::UNREACHABLE_DB);
    let router = rudd::core::http::with_middleware(
        Router::new().route("/big", get(|| async { "rudd ".repeat(1000) })),
        &config,
    );
    let app = TestApp::from_router(router, TestApp::without_db().state);
    let request = Request::get("/big")
        .header(header::ACCEPT_ENCODING, "gzip")
        .body(Body::empty())
        .unwrap();
    let res = app.send(request).await;
    assert_eq!(res.headers[header::CONTENT_ENCODING], "gzip");
}
