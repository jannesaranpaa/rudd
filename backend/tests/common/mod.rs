//! # Integration test harness
//!
//! Shared helpers for driving the real application in tests. Every
//! integration test file starts with `mod common;`.
//!
//! ## Databases: `#[sqlx::test]`
//!
//! Tests that touch the database take a fresh, migrated database per test:
//!
//! ```ignore
//! #[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
//! async fn creates_a_product(db: PgPool) {
//!     let app = TestApp::new(db);
//!     let res = app.post_json("/api/v1/products", &json!({ … })).await;
//!     assert_eq!(res.status, StatusCode::CREATED);
//! }
//! ```
//!
//! sqlx creates a throwaway database for each test (using `DATABASE_URL` to
//! reach the server), runs all migrations, and drops it afterwards. Tests are
//! fully isolated and run in parallel. Locally this needs `just up`. In CI,
//! the Postgres service provides it.
//!
//! ## Requests: [`TestApp`]
//!
//! [`TestApp`] wraps the production router from [`rudd::app`] and sends
//! requests in memory (no port, no network), returning a [`TestResponse`]
//! with the status, headers and parsed body.
//!
//! ## Test data: factories
//!
//! As domains arrive, each one adds a `factories` function here (e.g.
//! `factories::user(&db)`) that inserts a valid row through the domain's
//! service, with sensible defaults, and returns it. Tests then state only
//! the fields they care about. Going through services, not raw SQL, keeps
//! test data consistent with the invariants the real code enforces.

// Each test binary uses a different subset of these helpers.
#![allow(dead_code)]

use axum::{
    Router,
    body::Body,
    http::{HeaderMap, Method, Request, StatusCode, header},
};
use bytes::Bytes;
use http_body_util::BodyExt;
use rudd::{AppState, app, core::config::Config};
use serde::Serialize;
use serde_json::Value;
use sqlx::PgPool;
use tower::ServiceExt;

/// The frontend origin configured in test apps.
pub const FRONTEND: &str = "https://rudd.example";

/// A Postgres URL where nothing listens, for tests about a missing database.
pub const UNREACHABLE_DB: &str = "postgres://rudd:rudd@127.0.0.1:1/rudd";

/// Configuration used by every test app: defaults, plus the given database
/// and a fixed frontend origin.
pub fn test_config(database_url: &str) -> Config {
    Config::from_lookup(|key| match key {
        "DATABASE_URL" => Some(database_url.to_owned()),
        "RUDD_FRONTEND_ORIGIN" => Some(FRONTEND.to_owned()),
        _ => None,
    })
    .expect("test config is valid")
}

/// The real application, ready to receive in-memory requests.
#[derive(Clone)]
pub struct TestApp {
    router: Router,
    /// The pool the app uses. Handy for arranging and asserting database state.
    pub db: PgPool,
}

/// A response with its body already collected.
#[derive(Debug)]
pub struct TestResponse {
    /// HTTP status.
    pub status: StatusCode,
    /// Response headers.
    pub headers: HeaderMap,
    /// Raw body bytes.
    pub body: Bytes,
}

impl TestApp {
    /// The app wired to a test database from `#[sqlx::test]`.
    pub fn new(db: PgPool) -> Self {
        let config = test_config("postgres://unused-the-pool-is-injected@localhost/x");
        Self {
            router: app(AppState::new(config, db.clone())),
            db,
        }
    }

    /// The app wired to a database that doesn't exist. The pool is lazy, so
    /// only requests that query it fail.
    pub fn without_db() -> Self {
        let config = test_config(UNREACHABLE_DB);
        let db = rudd::core::db::pool(&config).expect("valid url");
        Self {
            router: app(AppState::new(config, db.clone())),
            db,
        }
    }

    /// Wraps any router (e.g. a stand-in route under test) instead of the
    /// production one.
    pub fn from_router(router: Router, db: PgPool) -> Self {
        Self { router, db }
    }

    /// Sends any request.
    pub async fn send(&self, request: Request<Body>) -> TestResponse {
        let response = self
            .router
            .clone()
            .oneshot(request)
            .await
            .expect("router is infallible");
        let status = response.status();
        let headers = response.headers().clone();
        let body = response
            .into_body()
            .collect()
            .await
            .expect("body can be read")
            .to_bytes();
        TestResponse {
            status,
            headers,
            body,
        }
    }

    /// `GET path`.
    pub async fn get(&self, path: &str) -> TestResponse {
        self.send(request(Method::GET, path, None::<&()>)).await
    }

    /// `DELETE path`.
    pub async fn delete(&self, path: &str) -> TestResponse {
        self.send(request(Method::DELETE, path, None::<&()>)).await
    }

    /// `POST path` with a JSON body.
    pub async fn post_json(&self, path: &str, body: &impl Serialize) -> TestResponse {
        self.send(request(Method::POST, path, Some(body))).await
    }

    /// `PATCH path` with a JSON body.
    pub async fn patch_json(&self, path: &str, body: &impl Serialize) -> TestResponse {
        self.send(request(Method::PATCH, path, Some(body))).await
    }
}

/// Builds a request, with a JSON body if one is given.
pub fn request(method: Method, path: &str, body: Option<&impl Serialize>) -> Request<Body> {
    let builder = Request::builder().method(method).uri(path);
    match body {
        Some(body) => builder
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(
                serde_json::to_vec(body).expect("serializable body"),
            ))
            .unwrap(),
        None => builder.body(Body::empty()).unwrap(),
    }
}

impl TestResponse {
    /// The body parsed as JSON. Panics with the raw body if it isn't JSON.
    pub fn json(&self) -> Value {
        serde_json::from_slice(&self.body).unwrap_or_else(|e| {
            panic!(
                "body is not JSON ({e}): {}",
                String::from_utf8_lossy(&self.body)
            )
        })
    }

    /// Asserts this is a standard error response with the given status and
    /// code, and returns the body for further checks (e.g. on `details`).
    #[track_caller]
    pub fn assert_error(&self, status: StatusCode, code: &str) -> Value {
        let body = self.json();
        assert_eq!(self.status, status, "unexpected status, body: {body}");
        assert_eq!(body["code"], code, "unexpected error code, body: {body}");
        assert_eq!(
            body["status"],
            status.as_u16(),
            "body status mismatch: {body}"
        );
        body
    }
}
