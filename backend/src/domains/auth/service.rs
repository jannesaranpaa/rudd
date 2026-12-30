//! Auth rules: registering, verifying an address, signing in and out, and
//! recognizing a session.
//!
//! Three rules shape everything here:
//!
//! - **No account enumeration.** Registering and asking for a new
//!   verification link answer the same whether or not the address has an
//!   account. Login answers "wrong email or password" for both an unknown
//!   address and a wrong password, and spends the same time on each. The
//!   owner of an address learns what happened by email instead.
//! - **Only the owner of an address can activate it.** An account can't
//!   sign in until its address is verified. Registering an unverified
//!   address again replaces the password and invalidates earlier links, so
//!   someone who registered your address first can't keep a password you
//!   don't know: only the newest link works, and it carries your password.
//! - **Secrets are stored hashed** (see [`super::secret`]).

use chrono::{Duration, Utc};

use super::{
    dto::Locale,
    email,
    model::{ClientInfo, EmailTokenPurpose, SessionUser},
    repo,
    secret::{self, NewToken},
};
use crate::{
    AppState,
    core::{
        error::{AppError, AppResult},
        id::new_id,
    },
};

/// How long a session lasts without being used.
pub const SESSION_TTL: Duration = Duration::days(30);
/// A session's expiry is moved forward at most this often, so a busy user
/// doesn't cause a write on every request.
const SESSION_TOUCH_INTERVAL: Duration = Duration::hours(1);
/// How long a verification link works.
const VERIFY_TOKEN_TTL: Duration = Duration::hours(24);

/// Registers an address, or re-registers one that was never verified, and
/// emails the next step. See the module docs for why both cases, and an
/// already verified address, look the same to the caller.
pub async fn register(
    state: &AppState,
    email: &str,
    password: String,
    locale: Locale,
) -> AppResult<()> {
    let email = email.trim();
    // Hashed even when it isn't stored, so a verified address doesn't
    // answer faster than a new one.
    let hash = secret::hash_password(password).await?;

    let mut tx = state.db.begin().await?;
    let (user_id, verified) = repo::lock_or_create_user(&mut tx, new_id(), email).await?;
    let message = if verified {
        email::already_registered(locale, email, &frontend_link(state, "/login"))
    } else {
        repo::set_password(&mut tx, new_id(), user_id, &hash).await?;
        let token = new_verify_token(&mut tx, user_id).await?;
        email::verify(locale, email, &verify_link(state, &token))
    };
    tx.commit().await?;

    state.mailer.send(message).await?;
    Ok(())
}

/// Emails a fresh verification link, if the address has an unverified
/// account. Answers the same in every case.
pub async fn resend_verification(state: &AppState, email: &str, locale: Locale) -> AppResult<()> {
    let email = email.trim();
    let Some((user_id, false)) = repo::find_user_id(&state.db, email).await? else {
        return Ok(());
    };
    let mut tx = state.db.begin().await?;
    let token = new_verify_token(&mut tx, user_id).await?;
    tx.commit().await?;
    state
        .mailer
        .send(email::verify(locale, email, &verify_link(state, &token)))
        .await?;
    Ok(())
}

/// Verifies the address a link was sent to, and signs its owner in.
///
/// # Errors
///
/// `400 auth.invalid_token` if the token is unknown, used or expired.
pub async fn verify_email(
    state: &AppState,
    token: &str,
    client: &ClientInfo,
) -> AppResult<(SessionUser, String)> {
    let invalid = || AppError::bad_request("auth.invalid_token");
    let hash = secret::token_hash(token).ok_or_else(invalid)?;

    let mut tx = state.db.begin().await?;
    let user_id = repo::consume_email_token(&mut tx, &hash, EmailTokenPurpose::Verify)
        .await?
        .ok_or_else(invalid)?;
    let email = repo::mark_verified(&mut tx, user_id).await?;
    let session = new_session(&mut *tx, user_id, client).await?;
    tx.commit().await?;

    Ok((
        SessionUser {
            id: user_id,
            email,
            is_admin: false,
            session_id: session.0,
        },
        session.1,
    ))
}

/// Signs in with email and password.
///
/// # Errors
///
/// - `401 auth.invalid_credentials` for an unknown address or a wrong
///   password, deliberately the same.
/// - `403 auth.email_not_verified` if the password is right but the address
///   was never verified. Only someone who knows the password learns this.
pub async fn login(
    state: &AppState,
    email: &str,
    password: String,
    client: &ClientInfo,
) -> AppResult<(SessionUser, String)> {
    let invalid = || {
        AppError::new(
            axum::http::StatusCode::UNAUTHORIZED,
            "auth.invalid_credentials",
        )
    };

    let row = repo::find_login(&state.db, email.trim()).await?;
    let Some(row) = row else {
        secret::verify_dummy_password(password).await?;
        return Err(invalid());
    };
    let Some(hash) = row.password_hash else {
        // An account without a password (e.g. a future OAuth-only one).
        secret::verify_dummy_password(password).await?;
        return Err(invalid());
    };
    if !secret::verify_password(password, hash).await? {
        return Err(invalid());
    }
    if !row.verified {
        return Err(AppError::forbidden("auth.email_not_verified"));
    }

    repo::touch_password(&state.db, row.id).await?;
    let (session_id, token) = new_session(&state.db, row.id, client).await?;
    let user = SessionUser {
        id: row.id,
        email: row.email,
        is_admin: row.is_admin,
        session_id,
    };
    Ok((user, token))
}

/// Ends the session with this token. Unknown tokens are fine: the caller is
/// signed out either way.
pub async fn logout(state: &AppState, token: &str) -> AppResult<()> {
    if let Some(hash) = secret::token_hash(token) {
        repo::delete_session(&state.db, &hash).await?;
    }
    Ok(())
}

/// The user a session token belongs to, or `None` if it's not a live
/// session. Using a session moves its expiry forward (at most hourly), so
/// it only expires after [`SESSION_TTL`] without use.
pub async fn authenticate(state: &AppState, token: &str) -> AppResult<Option<SessionUser>> {
    let Some(hash) = secret::token_hash(token) else {
        return Ok(None);
    };
    let Some(session) = repo::find_session(&state.db, &hash).await? else {
        return Ok(None);
    };
    let now = Utc::now();
    if now - session.last_seen_at > SESSION_TOUCH_INTERVAL {
        repo::touch_session(&state.db, session.user.session_id, now + SESSION_TTL).await?;
    }
    Ok(Some(session.user))
}

/// Creates a session and returns its id and the token for the cookie.
async fn new_session(
    db: impl sqlx::PgExecutor<'_>,
    user_id: uuid::Uuid,
    client: &ClientInfo,
) -> AppResult<(uuid::Uuid, String)> {
    let NewToken { value, hash } = secret::new_token();
    let id = new_id();
    repo::insert_session(
        db,
        id,
        user_id,
        &hash,
        Utc::now() + SESSION_TTL,
        client.user_agent.as_deref(),
        client.ip.as_deref(),
    )
    .await?;
    Ok((id, value))
}

/// Replaces any earlier verification link with a new one and returns its token.
async fn new_verify_token(tx: &mut sqlx::PgConnection, user_id: uuid::Uuid) -> AppResult<String> {
    repo::revoke_email_tokens(tx, user_id, EmailTokenPurpose::Verify).await?;
    let NewToken { value, hash } = secret::new_token();
    repo::insert_email_token(
        tx,
        new_id(),
        user_id,
        EmailTokenPurpose::Verify,
        &hash,
        Utc::now() + VERIFY_TOKEN_TTL,
    )
    .await?;
    Ok(value)
}

/// A page of the web app, e.g. `/login`.
fn frontend_link(state: &AppState, path: &str) -> String {
    let origin = state.config.frontend_origin.to_str().unwrap_or_default();
    format!("{origin}{path}")
}

/// The link in a verification email. `/verify-email` is a page of the web
/// app, which posts the token to [`verify_email`].
fn verify_link(state: &AppState, token: &str) -> String {
    frontend_link(state, &format!("/verify-email?token={token}"))
}
