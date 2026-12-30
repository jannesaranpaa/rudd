//! Integration tests for the auth domain: registering, verifying the
//! address, signing in and out, sessions, and the protections around them
//! (no account enumeration, CSRF, rate limiting).

mod common;

use std::sync::atomic::{AtomicU32, Ordering};

use axum::http::{HeaderMap, Method, StatusCode, header};
use common::{FRONTEND, TestApp, TestResponse, request};
use serde_json::{Value, json};
use sqlx::PgPool;

const PASSWORD: &str = "correct horse battery";

/// A different client IP for every request, so tests that make many
/// requests don't run into the rate limit. The rate-limit test sets its own.
fn next_ip() -> String {
    static NEXT: AtomicU32 = AtomicU32::new(1);
    let n = NEXT.fetch_add(1, Ordering::Relaxed);
    format!("10.{}.{}.{}", (n >> 16) & 255, (n >> 8) & 255, n & 255)
}

/// Sends a request as the web app would: from its origin, with an optional
/// session cookie.
async fn send(
    app: &TestApp,
    method: Method,
    path: &str,
    body: Option<&Value>,
    cookie: Option<&str>,
) -> TestResponse {
    let mut req = request(method, path, body);
    let headers = req.headers_mut();
    headers.insert(header::ORIGIN, FRONTEND.parse().unwrap());
    headers.insert("sec-fetch-site", "same-site".parse().unwrap());
    if !headers.contains_key("x-forwarded-for") {
        headers.insert("x-forwarded-for", next_ip().parse().unwrap());
    }
    if let Some(token) = cookie {
        headers.insert(
            header::COOKIE,
            format!("rudd_session={token}").parse().unwrap(),
        );
    }
    app.send(req).await
}

async fn post(app: &TestApp, path: &str, body: Value) -> TestResponse {
    send(app, Method::POST, path, Some(&body), None).await
}

async fn me(app: &TestApp, cookie: &str) -> TestResponse {
    send(app, Method::GET, "/api/v1/auth/me", None, Some(cookie)).await
}

/// The session token from a response's `Set-Cookie`, if it sets one.
fn session_cookie(headers: &HeaderMap) -> Option<String> {
    headers
        .get_all(header::SET_COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .find_map(|value| value.strip_prefix("rudd_session="))
        .map(|rest| rest.split(';').next().unwrap_or_default().to_owned())
        .filter(|token| !token.is_empty())
}

/// The token from the newest verification link sent to `email`.
fn verify_token(app: &TestApp, email: &str) -> String {
    let mail = app.outbox.to(email).pop().expect("an email was sent");
    let (_, rest) = mail
        .body
        .split_once("/verify-email?token=")
        .unwrap_or_else(|| panic!("no verification link in: {}", mail.body));
    rest.split_whitespace().next().unwrap().to_owned()
}

async fn register(app: &TestApp, email: &str, password: &str) -> TestResponse {
    post(
        app,
        "/api/v1/auth/register",
        json!({ "email": email, "password": password, "locale": "en" }),
    )
    .await
}

async fn login(app: &TestApp, email: &str, password: &str) -> TestResponse {
    post(
        app,
        "/api/v1/auth/login",
        json!({ "email": email, "password": password }),
    )
    .await
}

/// Registers and verifies an account, and returns its session token.
async fn signed_up(app: &TestApp, email: &str) -> String {
    assert_eq!(
        register(app, email, PASSWORD).await.status,
        StatusCode::ACCEPTED
    );
    let token = verify_token(app, email);
    let res = post(app, "/api/v1/auth/verify-email", json!({ "token": token })).await;
    assert_eq!(res.status, StatusCode::OK, "{}", res.json());
    session_cookie(&res.headers).expect("verification signs in")
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn register_verify_and_use_the_session(db: PgPool) {
    let app = TestApp::new(db);

    let res = register(&app, "jane@example.com", PASSWORD).await;
    assert_eq!(res.status, StatusCode::ACCEPTED);
    let mail = &app.outbox.to("jane@example.com")[0];
    assert!(
        mail.body
            .contains(&format!("{FRONTEND}/verify-email?token="))
    );

    let token = verify_token(&app, "jane@example.com");
    let res = post(&app, "/api/v1/auth/verify-email", json!({ "token": token })).await;
    assert_eq!(res.status, StatusCode::OK);
    assert_eq!(res.json()["email"], "jane@example.com");

    let set_cookie = res
        .headers
        .get(header::SET_COOKIE)
        .unwrap()
        .to_str()
        .unwrap();
    for part in ["HttpOnly", "Secure", "SameSite=Lax", "Path=/"] {
        assert!(set_cookie.contains(part), "{set_cookie} lacks {part}");
    }
    let cookie = session_cookie(&res.headers).unwrap();
    let res = me(&app, &cookie).await;
    assert_eq!(res.status, StatusCode::OK);
    assert_eq!(res.json()["email"], "jane@example.com");

    // Only the hash is stored.
    let stored: Vec<u8> = sqlx::query_scalar("SELECT token_hash FROM sessions")
        .fetch_one(&app.db)
        .await
        .unwrap();
    assert_ne!(stored, cookie.as_bytes());
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn a_verification_link_works_once(db: PgPool) {
    let app = TestApp::new(db);
    register(&app, "jane@example.com", PASSWORD).await;
    let token = verify_token(&app, "jane@example.com");

    let first = post(&app, "/api/v1/auth/verify-email", json!({ "token": token })).await;
    assert_eq!(first.status, StatusCode::OK);
    post(&app, "/api/v1/auth/verify-email", json!({ "token": token }))
        .await
        .assert_error(StatusCode::BAD_REQUEST, "auth.invalid_token");
    post(
        &app,
        "/api/v1/auth/verify-email",
        json!({ "token": "made-up" }),
    )
    .await
    .assert_error(StatusCode::BAD_REQUEST, "auth.invalid_token");
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn expired_links_dont_work(db: PgPool) {
    let app = TestApp::new(db);
    register(&app, "jane@example.com", PASSWORD).await;
    sqlx::query("UPDATE email_tokens SET expires_at = now() - interval '1 second'")
        .execute(&app.db)
        .await
        .unwrap();
    let token = verify_token(&app, "jane@example.com");
    post(&app, "/api/v1/auth/verify-email", json!({ "token": token }))
        .await
        .assert_error(StatusCode::BAD_REQUEST, "auth.invalid_token");
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn login_logout_and_the_session_ends(db: PgPool) {
    let app = TestApp::new(db);
    signed_up(&app, "jane@example.com").await;

    // Email addresses are case-insensitive.
    let res = login(&app, "  Jane@Example.com ", PASSWORD).await;
    assert_eq!(res.status, StatusCode::OK, "{}", res.json());
    assert_eq!(res.json()["email"], "jane@example.com");
    let cookie = session_cookie(&res.headers).unwrap();
    assert_eq!(me(&app, &cookie).await.status, StatusCode::OK);

    let res = send(
        &app,
        Method::POST,
        "/api/v1/auth/logout",
        None,
        Some(&cookie),
    )
    .await;
    assert_eq!(res.status, StatusCode::NO_CONTENT);
    let cleared = res
        .headers
        .get(header::SET_COOKIE)
        .unwrap()
        .to_str()
        .unwrap();
    assert!(cleared.contains("Max-Age=0"), "{cleared}");

    me(&app, &cookie)
        .await
        .assert_error(StatusCode::UNAUTHORIZED, "unauthorized");
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn wrong_password_and_unknown_email_look_the_same(db: PgPool) {
    let app = TestApp::new(db);
    signed_up(&app, "jane@example.com").await;

    let wrong = login(&app, "jane@example.com", "not the password").await;
    let unknown = login(&app, "nobody@example.com", PASSWORD).await;
    let wrong = wrong.assert_error(StatusCode::UNAUTHORIZED, "auth.invalid_credentials");
    let unknown = unknown.assert_error(StatusCode::UNAUTHORIZED, "auth.invalid_credentials");
    assert_eq!(wrong, unknown);
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn unverified_accounts_cant_sign_in(db: PgPool) {
    let app = TestApp::new(db);
    register(&app, "jane@example.com", PASSWORD).await;

    // Only the right password reveals that the address isn't verified.
    login(&app, "jane@example.com", PASSWORD)
        .await
        .assert_error(StatusCode::FORBIDDEN, "auth.email_not_verified");
    login(&app, "jane@example.com", "not the password")
        .await
        .assert_error(StatusCode::UNAUTHORIZED, "auth.invalid_credentials");
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn registering_a_taken_address_changes_nothing_and_tells_the_owner(db: PgPool) {
    let app = TestApp::new(db);
    signed_up(&app, "jane@example.com").await;

    let res = register(&app, "JANE@example.com", "someone else's password").await;
    assert_eq!(
        res.status,
        StatusCode::ACCEPTED,
        "same answer as for a new address"
    );

    let mail = app.outbox.to("jane@example.com").pop().unwrap();
    assert!(mail.subject.contains("already have"), "{}", mail.subject);
    assert!(!mail.body.contains("verify-email"));
    assert_eq!(
        login(&app, "jane@example.com", PASSWORD).await.status,
        StatusCode::OK
    );
    login(&app, "jane@example.com", "someone else's password")
        .await
        .assert_error(StatusCode::UNAUTHORIZED, "auth.invalid_credentials");
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn re_registering_an_unverified_address_keeps_only_the_newest_password(db: PgPool) {
    let app = TestApp::new(db);
    // Someone registers Jane's address first, with their own password.
    register(&app, "jane@example.com", "the squatter's password").await;
    let squatter_link = verify_token(&app, "jane@example.com");

    // Jane registers too.
    register(&app, "jane@example.com", PASSWORD).await;
    let jane_link = verify_token(&app, "jane@example.com");

    post(
        &app,
        "/api/v1/auth/verify-email",
        json!({ "token": squatter_link }),
    )
    .await
    .assert_error(StatusCode::BAD_REQUEST, "auth.invalid_token");
    let res = post(
        &app,
        "/api/v1/auth/verify-email",
        json!({ "token": jane_link }),
    )
    .await;
    assert_eq!(res.status, StatusCode::OK);

    assert_eq!(
        login(&app, "jane@example.com", PASSWORD).await.status,
        StatusCode::OK
    );
    login(&app, "jane@example.com", "the squatter's password")
        .await
        .assert_error(StatusCode::UNAUTHORIZED, "auth.invalid_credentials");
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn resending_the_link_only_emails_unverified_accounts(db: PgPool) {
    let app = TestApp::new(db);
    register(&app, "new@example.com", PASSWORD).await;
    let first = verify_token(&app, "new@example.com");
    signed_up(&app, "done@example.com").await;
    let sent_before = app.outbox.all().len();

    for email in ["new@example.com", "done@example.com", "nobody@example.com"] {
        let res = post(
            &app,
            "/api/v1/auth/resend-verification",
            json!({ "email": email, "locale": "fi" }),
        )
        .await;
        assert_eq!(res.status, StatusCode::ACCEPTED, "{email}");
    }

    let sent = &app.outbox.all()[sent_before..];
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0].to, "new@example.com");
    assert!(
        sent[0].subject.contains("Vahvista"),
        "Finnish: {}",
        sent[0].subject
    );
    // The new link replaced the old one.
    post(&app, "/api/v1/auth/verify-email", json!({ "token": first }))
        .await
        .assert_error(StatusCode::BAD_REQUEST, "auth.invalid_token");
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn passwords_must_be_long_enough(db: PgPool) {
    let app = TestApp::new(db);
    let body = register(&app, "jane@example.com", "short")
        .await
        .assert_error(StatusCode::UNPROCESSABLE_ENTITY, "validation_failed");
    assert_eq!(body["details"]["fields"][0]["path"], "password");
    assert_eq!(body["details"]["fields"][0]["code"], "length");
    assert!(app.outbox.all().is_empty());
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn sessions_expire_and_slide(db: PgPool) {
    let app = TestApp::new(db);
    let cookie = signed_up(&app, "jane@example.com").await;

    // Used two hours ago: using it now moves the expiry a full 30 days ahead.
    sqlx::query(
        "UPDATE sessions SET last_seen_at = now() - interval '2 hours',
                             expires_at = now() + interval '1 day'",
    )
    .execute(&app.db)
    .await
    .unwrap();
    assert_eq!(me(&app, &cookie).await.status, StatusCode::OK);
    let days_left: f64 = sqlx::query_scalar(
        "SELECT extract(epoch FROM expires_at - now())::float8 / 86400 FROM sessions",
    )
    .fetch_one(&app.db)
    .await
    .unwrap();
    assert!(days_left > 29.9, "expiry slid to {days_left} days");

    sqlx::query("UPDATE sessions SET expires_at = now() - interval '1 second'")
        .execute(&app.db)
        .await
        .unwrap();
    me(&app, &cookie)
        .await
        .assert_error(StatusCode::UNAUTHORIZED, "unauthorized");
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn other_sites_cant_make_changes(db: PgPool) {
    let app = TestApp::new(db);
    let cookie = signed_up(&app, "jane@example.com").await;

    // A form on another site posting to the API, with the user's cookie.
    let mut req = request(Method::POST, "/api/v1/auth/logout", None::<&()>);
    let headers = req.headers_mut();
    headers.insert(header::ORIGIN, "https://evil.example".parse().unwrap());
    headers.insert("sec-fetch-site", "cross-site".parse().unwrap());
    headers.insert(
        header::COOKIE,
        format!("rudd_session={cookie}").parse().unwrap(),
    );
    app.send(req)
        .await
        .assert_error(StatusCode::FORBIDDEN, "cross_origin_request");

    // The session survived, and reading is still allowed.
    assert_eq!(me(&app, &cookie).await.status, StatusCode::OK);
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn guessing_passwords_is_rate_limited(db: PgPool) {
    let app = TestApp::new(db);
    let guess = |ip: &'static str| {
        let mut req = request(
            Method::POST,
            "/api/v1/auth/login",
            Some(&json!({ "email": "jane@example.com", "password": "guess" })),
        );
        req.headers_mut()
            .insert("x-forwarded-for", ip.parse().unwrap());
        app.send(req)
    };
    for _ in 0..5 {
        assert_eq!(guess("203.0.113.7").await.status, StatusCode::UNAUTHORIZED);
    }
    let res = guess("203.0.113.7").await;
    res.assert_error(StatusCode::TOO_MANY_REQUESTS, "too_many_requests");
    assert!(res.headers.contains_key(header::RETRY_AFTER));

    // Other clients aren't affected.
    assert_eq!(guess("198.51.100.1").await.status, StatusCode::UNAUTHORIZED);
}
