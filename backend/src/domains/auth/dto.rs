//! Request and response bodies of the auth endpoints.

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;
use validator::Validate;

/// Shortest allowed password, in characters. Length is what makes a
/// password strong. Composition rules ("one digit, one symbol") mostly make
/// passwords harder to remember (NIST SP 800-63B).
pub const PASSWORD_MIN: u64 = 10;
/// Longest allowed password, in characters, so hashing stays bounded.
pub const PASSWORD_MAX: u64 = 256;

/// A language the app writes emails in.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize, Serialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum Locale {
    /// English.
    #[default]
    En,
    /// Finnish.
    Fi,
}

/// `POST /auth/register`.
#[derive(Debug, Deserialize, Validate, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RegisterRequest {
    /// The address to sign in with. A verification link is sent to it.
    #[validate(email, length(max = 254))]
    #[schema(example = "jane@example.com")]
    pub email: String,
    /// At least 10 characters.
    #[validate(length(min = PASSWORD_MIN, max = PASSWORD_MAX))]
    #[schema(min_length = 10, max_length = 256)]
    pub password: String,
    /// The language of the email. Defaults to English.
    #[serde(default)]
    pub locale: Locale,
}

/// `POST /auth/login`.
#[derive(Debug, Deserialize, Validate, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct LoginRequest {
    /// Email address.
    #[validate(length(min = 1, max = 254))]
    pub email: String,
    /// Password.
    #[validate(length(min = 1, max = PASSWORD_MAX))]
    pub password: String,
}

/// `POST /auth/verify-email`.
#[derive(Debug, Deserialize, Validate, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct VerifyEmailRequest {
    /// The `token` from the link in the verification email.
    #[validate(length(min = 1, max = 128))]
    pub token: String,
}

/// `POST /auth/resend-verification`.
#[derive(Debug, Deserialize, Validate, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ResendVerificationRequest {
    /// The address the account was registered with.
    #[validate(email, length(max = 254))]
    pub email: String,
    /// The language of the email. Defaults to English.
    #[serde(default)]
    pub locale: Locale,
}

/// The signed-in user.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct MeDto {
    /// The user's id.
    pub id: Uuid,
    /// The address the user signs in with.
    #[schema(example = "jane@example.com")]
    pub email: String,
}
