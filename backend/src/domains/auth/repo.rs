//! All SQL of the auth domain: `users`, `credentials`, `sessions` and
//! `email_tokens`. Only [`super::service`] calls these.

use chrono::{DateTime, Utc};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use super::model::{EmailTokenPurpose, SessionUser};
use crate::core::error::AppResult;

/// A user with what's needed to check a password login.
pub struct LoginRow {
    pub id: Uuid,
    pub email: String,
    pub verified: bool,
    pub is_admin: bool,
    pub password_hash: Option<String>,
}

/// Finds a user by email (case-insensitively), with their password hash.
pub async fn find_login(db: &PgPool, email: &str) -> AppResult<Option<LoginRow>> {
    let row = sqlx::query_as!(
        LoginRow,
        r#"SELECT u.id, u.email::text AS "email!", u.email_verified_at IS NOT NULL AS "verified!",
                  u.is_admin, c.secret_hash AS "password_hash?"
           FROM users u
           LEFT JOIN credentials c ON c.user_id = u.id AND c.kind = 'password'
           WHERE u.email = $1::citext AND u.deleted_at IS NULL"#,
        email,
    )
    .fetch_optional(db)
    .await?;
    Ok(row)
}

/// The user with this email, created unverified if it doesn't exist yet,
/// and locked until the transaction ends. Two registrations of the same
/// address at once can't both create it: the second waits, then sees it.
/// Returns the id and whether the address is verified.
pub async fn lock_or_create_user(
    tx: &mut PgConnection,
    new_id: Uuid,
    email: &str,
) -> AppResult<(Uuid, bool)> {
    sqlx::query!(
        "INSERT INTO users (id, email) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING",
        new_id,
        email,
    )
    .execute(&mut *tx)
    .await?;
    let row = sqlx::query!(
        r#"SELECT id, email_verified_at IS NOT NULL AS "verified!"
           FROM users WHERE email = $1::citext FOR UPDATE"#,
        email,
    )
    .fetch_one(&mut *tx)
    .await?;
    Ok((row.id, row.verified))
}

/// The id and verification state of a user, by email.
pub async fn find_user_id(db: &PgPool, email: &str) -> AppResult<Option<(Uuid, bool)>> {
    let row = sqlx::query!(
        r#"SELECT id, email_verified_at IS NOT NULL AS "verified!"
           FROM users WHERE email = $1::citext AND deleted_at IS NULL"#,
        email,
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|r| (r.id, r.verified)))
}

/// Sets the user's password, replacing any earlier one.
pub async fn set_password(
    tx: &mut PgConnection,
    id: Uuid,
    user_id: Uuid,
    hash: &str,
) -> AppResult<()> {
    sqlx::query!(
        "INSERT INTO credentials (id, user_id, kind, secret_hash)
         VALUES ($1, $2, 'password', $3)
         ON CONFLICT (user_id) WHERE kind = 'password'
         DO UPDATE SET secret_hash = EXCLUDED.secret_hash, created_at = now()",
        id,
        user_id,
        hash,
    )
    .execute(&mut *tx)
    .await?;
    Ok(())
}

/// Records a successful password sign-in.
pub async fn touch_password(db: &PgPool, user_id: Uuid) -> AppResult<()> {
    sqlx::query!(
        "UPDATE credentials SET last_used_at = now() WHERE user_id = $1 AND kind = 'password'",
        user_id,
    )
    .execute(db)
    .await?;
    Ok(())
}

/// Marks every unused token of this purpose as used, so only the next one
/// works.
pub async fn revoke_email_tokens(
    tx: &mut PgConnection,
    user_id: Uuid,
    purpose: EmailTokenPurpose,
) -> AppResult<()> {
    sqlx::query!(
        "UPDATE email_tokens SET used_at = now()
         WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL",
        user_id,
        purpose as EmailTokenPurpose,
    )
    .execute(&mut *tx)
    .await?;
    Ok(())
}

/// Stores a new emailed token.
pub async fn insert_email_token(
    tx: &mut PgConnection,
    id: Uuid,
    user_id: Uuid,
    purpose: EmailTokenPurpose,
    hash: &[u8],
    expires_at: DateTime<Utc>,
) -> AppResult<()> {
    sqlx::query!(
        "INSERT INTO email_tokens (id, user_id, purpose, token_hash, expires_at)
         VALUES ($1, $2, $3, $4, $5)",
        id,
        user_id,
        purpose as EmailTokenPurpose,
        hash,
        expires_at,
    )
    .execute(&mut *tx)
    .await?;
    Ok(())
}

/// Uses up a valid (unused, unexpired) token and returns its user. A token
/// can be consumed only once, even by two requests at the same time.
pub async fn consume_email_token(
    tx: &mut PgConnection,
    hash: &[u8],
    purpose: EmailTokenPurpose,
) -> AppResult<Option<Uuid>> {
    let user_id = sqlx::query_scalar!(
        "UPDATE email_tokens SET used_at = now()
         WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now()
         RETURNING user_id",
        hash,
        purpose as EmailTokenPurpose,
    )
    .fetch_optional(&mut *tx)
    .await?;
    Ok(user_id)
}

/// Marks the user's email as verified (keeping the first verification time)
/// and returns the address.
pub async fn mark_verified(tx: &mut PgConnection, user_id: Uuid) -> AppResult<String> {
    let email = sqlx::query_scalar!(
        r#"UPDATE users SET email_verified_at = COALESCE(email_verified_at, now())
           WHERE id = $1 RETURNING email::text AS "email!""#,
        user_id,
    )
    .fetch_one(&mut *tx)
    .await?;
    Ok(email)
}

/// Stores a new session.
#[allow(clippy::too_many_arguments)]
pub async fn insert_session(
    db: impl sqlx::PgExecutor<'_>,
    id: Uuid,
    user_id: Uuid,
    hash: &[u8],
    expires_at: DateTime<Utc>,
    user_agent: Option<&str>,
    ip: Option<&str>,
) -> AppResult<()> {
    sqlx::query!(
        "INSERT INTO sessions (id, user_id, token_hash, expires_at, user_agent, ip)
         VALUES ($1, $2, $3, $4, $5, $6)",
        id,
        user_id,
        hash,
        expires_at,
        user_agent,
        ip,
    )
    .execute(db)
    .await?;
    Ok(())
}

/// A live session, with when it was last seen (for sliding its expiry).
pub struct SessionRow {
    pub user: SessionUser,
    pub last_seen_at: DateTime<Utc>,
}

/// The unexpired session with this token hash, if its user may still sign in.
pub async fn find_session(db: &PgPool, hash: &[u8]) -> AppResult<Option<SessionRow>> {
    let row = sqlx::query!(
        r#"SELECT s.id AS session_id, s.last_seen_at, u.id AS user_id,
                  u.email::text AS "email!", u.is_admin
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = $1 AND s.expires_at > now()
             AND u.deleted_at IS NULL AND u.email_verified_at IS NOT NULL"#,
        hash,
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|r| SessionRow {
        user: SessionUser {
            id: r.user_id,
            email: r.email,
            is_admin: r.is_admin,
            session_id: r.session_id,
        },
        last_seen_at: r.last_seen_at,
    }))
}

/// Marks a session as just used and moves its expiry.
pub async fn touch_session(db: &PgPool, id: Uuid, expires_at: DateTime<Utc>) -> AppResult<()> {
    sqlx::query!(
        "UPDATE sessions SET last_seen_at = now(), expires_at = $2 WHERE id = $1",
        id,
        expires_at,
    )
    .execute(db)
    .await?;
    Ok(())
}

/// Ends the session with this token hash, if there is one.
pub async fn delete_session(db: &PgPool, hash: &[u8]) -> AppResult<()> {
    sqlx::query!("DELETE FROM sessions WHERE token_hash = $1", hash)
        .execute(db)
        .await?;
    Ok(())
}
