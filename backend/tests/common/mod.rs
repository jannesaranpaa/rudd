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
use rudd::{
    AppState, app,
    core::{
        config::Config,
        mail::{Mailer, Outbox},
    },
};
use serde::Serialize;
use serde_json::Value;
use sqlx::PgPool;
use tower::ServiceExt;

/// The frontend origin configured in test apps.
pub const FRONTEND: &str = "https://rudd.example";

/// A Postgres URL where nothing listens, for tests about a missing database.
pub const UNREACHABLE_DB: &str = "postgres://rudd:rudd@127.0.0.1:1/rudd";

/// Configuration used by every test app: defaults, plus the given database,
/// a fixed frontend origin, and object storage.
///
/// Storage settings come from the environment (`.env` locally, the RustFS
/// service in CI), falling back to the `compose.yaml` defaults. Tests that
/// store files use a separate bucket ([`TEST_BUCKET`]), so they never touch
/// dev data.
pub fn test_config(database_url: &str) -> Config {
    let env = |key: &str, default: &str| std::env::var(key).unwrap_or_else(|_| default.to_owned());
    let endpoint = env("S3_ENDPOINT", "http://localhost:9000");
    Config::from_lookup(|key| match key {
        "DATABASE_URL" => Some(database_url.to_owned()),
        "RUDD_FRONTEND_ORIGIN" => Some(FRONTEND.to_owned()),
        "S3_ENDPOINT" => Some(endpoint.clone()),
        "S3_BUCKET" => Some(TEST_BUCKET.to_owned()),
        "S3_ACCESS_KEY" => Some(env("S3_ACCESS_KEY", "rudd")),
        "S3_SECRET_KEY" => Some(env("S3_SECRET_KEY", "rudd-dev-secret")),
        "S3_PUBLIC_BASE_URL" => Some(format!("{endpoint}/{TEST_BUCKET}")),
        _ => None,
    })
    .expect("test config is valid")
}

/// Bucket used by tests that store files.
pub const TEST_BUCKET: &str = "rudd-test";

/// Creates [`TEST_BUCKET`] if needed and applies the same access rule as
/// production: anonymous reads on `catalog/` only. Idempotent, so every
/// storage test can call it first.
pub async fn prepare_test_bucket(storage: &rudd::core::storage::Storage) {
    let client = storage.client();
    if client
        .head_bucket()
        .bucket(TEST_BUCKET)
        .send()
        .await
        .is_err()
    {
        // Two tests may race to create it. "Already exists" is fine.
        let _ = client.create_bucket().bucket(TEST_BUCKET).send().await;
    }
    let policy = serde_json::json!({
        "Version": "2012-10-17",
        "Statement": [{
            "Effect": "Allow",
            "Principal": { "AWS": ["*"] },
            "Action": ["s3:GetObject"],
            "Resource": [format!("arn:aws:s3:::{TEST_BUCKET}/catalog/*")],
        }],
    });
    client
        .put_bucket_policy()
        .bucket(TEST_BUCKET)
        .policy(policy.to_string())
        .send()
        .await
        .expect("S3 must be reachable for storage tests: run `just up`");
}

/// The real application, ready to receive in-memory requests.
#[derive(Clone)]
pub struct TestApp {
    router: Router,
    /// The pool the app uses. Handy for arranging and asserting database state.
    pub db: PgPool,
    /// The full app state, for calling services directly in tests.
    pub state: AppState,
    /// Every email the app "sent".
    pub outbox: Outbox,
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
        let (mailer, outbox) = Mailer::memory();
        let state = AppState::new(config, db.clone(), mailer);
        Self {
            router: app(state.clone()),
            db,
            state,
            outbox,
        }
    }

    /// The app wired to a database that doesn't exist. The pool is lazy, so
    /// only requests that query it fail.
    pub fn without_db() -> Self {
        let config = test_config(UNREACHABLE_DB);
        let db = rudd::core::db::pool(&config).expect("valid url");
        let (mailer, outbox) = Mailer::memory();
        let state = AppState::new(config, db.clone(), mailer);
        Self {
            router: app(state.clone()),
            db,
            state,
            outbox,
        }
    }

    /// Wraps any router (e.g. a stand-in route under test) instead of the
    /// production one. `state` is what services under test receive.
    pub fn from_router(router: Router, state: AppState) -> Self {
        Self {
            router,
            db: state.db.clone(),
            state,
            outbox: Outbox::default(),
        }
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

/// Test data, created through the domains' services (see the module docs).
pub mod factories {
    use rudd::domains::auth::{dto::Locale, model::ClientInfo, model::SessionUser, service};

    use super::TestApp;

    /// The password every factory user has.
    pub const PASSWORD: &str = "correct horse battery";

    /// A registered, verified user, with a live session. Returns the user
    /// and the session token (the `rudd_session` cookie value).
    pub async fn user(app: &TestApp, email: &str) -> (SessionUser, String) {
        service::register(&app.state, email, PASSWORD.to_owned(), Locale::En)
            .await
            .expect("registering works");
        let mail = app.outbox.to(email).pop().expect("a verification email");
        let token = mail
            .body
            .split_once("token=")
            .and_then(|(_, rest)| rest.split_whitespace().next())
            .expect("a verification link");
        service::verify_email(&app.state, token, &ClientInfo::default())
            .await
            .expect("verifying works")
    }
}
