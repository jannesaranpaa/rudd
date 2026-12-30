//! Types of the auth domain.

use uuid::Uuid;

/// The signed-in user behind a request, as the [`super::CurrentUser`]
/// extractor provides it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SessionUser {
    /// The user's id.
    pub id: Uuid,
    /// The user's email address.
    pub email: String,
    /// Whether the user may moderate the catalog.
    pub is_admin: bool,
    /// The session this request was made with.
    pub session_id: Uuid,
}

/// What an emailed one-time token lets you do (`email_token_purpose`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type)]
#[sqlx(type_name = "email_token_purpose", rename_all = "lowercase")]
pub enum EmailTokenPurpose {
    /// Prove you receive mail at the address, which activates the account.
    Verify,
    /// Set a new password (#20).
    Reset,
}

/// Where a request came from, kept with a session so the session list can
/// show "Firefox on Android, signed in from …" (#21).
#[derive(Debug, Clone, Default)]
pub struct ClientInfo {
    /// The browser's `User-Agent`, shortened.
    pub user_agent: Option<String>,
    /// The client's IP address.
    pub ip: Option<String>,
}
