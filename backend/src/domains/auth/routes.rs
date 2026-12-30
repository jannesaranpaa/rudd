//! HTTP routes of the auth domain, mounted at `/api/v1/auth`.

use axum::http::StatusCode;
use axum_extra::extract::cookie::CookieJar;
use utoipa_axum::{router::OpenApiRouter, routes};

use super::{
    dto::{LoginRequest, MeDto, RegisterRequest, ResendVerificationRequest, VerifyEmailRequest},
    model::{ClientInfo, SessionUser},
    rate_limit, service,
    session::{self, CurrentUser},
};
use crate::{
    AppState,
    core::{
        error::AppResult,
        extract::{Json, ValidatedJson},
    },
};

/// The auth routes. The ones that check secrets or send email are rate
/// limited (see [`rate_limit`]), with bursts of `rate_burst` requests.
pub fn router(rate_burst: u32) -> OpenApiRouter<AppState> {
    let limited = OpenApiRouter::new()
        .routes(routes!(register))
        .routes(routes!(resend_verification))
        .routes(routes!(verify_email))
        .routes(routes!(login));
    rate_limit::limit(limited, rate_burst)
        .routes(routes!(logout))
        .routes(routes!(me))
}

fn me_dto(user: SessionUser) -> MeDto {
    MeDto {
        id: user.id,
        email: user.email,
    }
}

/// Register with email and password.
#[utoipa::path(
    post,
    path = "/register",
    tag = "auth",
    summary = "Register",
    description = "Creates an account and emails a link that verifies the address and signs \
                   the user in. The account can't sign in before that.\n\n\
                   The answer is the same for an address that already has an account, so this \
                   can't be used to find out who has one. The owner of such an address gets an \
                   email saying so instead. Registering an address that was never verified \
                   replaces its password, and only the newest link works.",
    request_body = RegisterRequest,
    responses(
        (status = 202, description = "Done. Check your email."),
        (status = 422, response = crate::core::openapi::ValidationFailed),
        (status = 429, response = crate::core::openapi::TooManyRequests),
        (status = 403, response = crate::core::openapi::Forbidden),
        (status = 500, response = crate::core::openapi::Internal),
    ),
)]
async fn register(
    state: axum::extract::State<AppState>,
    ValidatedJson(body): ValidatedJson<RegisterRequest>,
) -> AppResult<StatusCode> {
    service::register(&state, &body.email, body.password, body.locale).await?;
    Ok(StatusCode::ACCEPTED)
}

/// Send the verification link again.
#[utoipa::path(
    post,
    path = "/resend-verification",
    tag = "auth",
    summary = "Resend the verification email",
    description = "Emails a new verification link if the address has an account that isn't \
                   verified yet. Earlier links stop working. Answers the same in every case.",
    request_body = ResendVerificationRequest,
    responses(
        (status = 202, description = "Done. Check your email."),
        (status = 422, response = crate::core::openapi::ValidationFailed),
        (status = 429, response = crate::core::openapi::TooManyRequests),
        (status = 403, response = crate::core::openapi::Forbidden),
        (status = 500, response = crate::core::openapi::Internal),
    ),
)]
async fn resend_verification(
    state: axum::extract::State<AppState>,
    ValidatedJson(body): ValidatedJson<ResendVerificationRequest>,
) -> AppResult<StatusCode> {
    service::resend_verification(&state, &body.email, body.locale).await?;
    Ok(StatusCode::ACCEPTED)
}

/// Verify the address with the emailed token, and sign in.
#[utoipa::path(
    post,
    path = "/verify-email",
    tag = "auth",
    summary = "Verify the email address",
    description = "Uses the token from the verification link. Marks the address verified, \
                   signs the user in (sets the `rudd_session` cookie) and returns them. \
                   A token works once, for 24 hours.\n\n\
                   Error code: `auth.invalid_token` (400) for an unknown, used or expired token.",
    request_body = VerifyEmailRequest,
    responses(
        (status = 200, description = "Verified and signed in.", body = MeDto,
            headers(("Set-Cookie" = String, description = "The `rudd_session` cookie."))),
        (status = 400, response = crate::core::openapi::BadRequest),
        (status = 422, response = crate::core::openapi::ValidationFailed),
        (status = 429, response = crate::core::openapi::TooManyRequests),
        (status = 403, response = crate::core::openapi::Forbidden),
        (status = 500, response = crate::core::openapi::Internal),
    ),
)]
async fn verify_email(
    state: axum::extract::State<AppState>,
    client: ClientInfo,
    jar: CookieJar,
    ValidatedJson(body): ValidatedJson<VerifyEmailRequest>,
) -> AppResult<(CookieJar, Json<MeDto>)> {
    let (user, token) = service::verify_email(&state, &body.token, &client).await?;
    Ok((jar.add(session::session_cookie(token)), Json(me_dto(user))))
}

/// Sign in with email and password.
#[utoipa::path(
    post,
    path = "/login",
    tag = "auth",
    summary = "Sign in",
    description = "Checks the email and password, signs the user in (sets the `rudd_session` \
                   cookie) and returns them.\n\n\
                   Error codes:\n\
                   - `auth.invalid_credentials` (401): wrong email or password. Deliberately \
                   the same for an unknown address.\n\
                   - `auth.email_not_verified` (403): the password is right, but the address \
                   was never verified. Resend the link with `POST /auth/resend-verification`.",
    request_body = LoginRequest,
    responses(
        (status = 200, description = "Signed in.", body = MeDto,
            headers(("Set-Cookie" = String, description = "The `rudd_session` cookie."))),
        (status = 401, response = crate::core::openapi::Unauthorized),
        (status = 403, response = crate::core::openapi::Forbidden),
        (status = 422, response = crate::core::openapi::ValidationFailed),
        (status = 429, response = crate::core::openapi::TooManyRequests),
        (status = 500, response = crate::core::openapi::Internal),
    ),
)]
async fn login(
    state: axum::extract::State<AppState>,
    client: ClientInfo,
    jar: CookieJar,
    ValidatedJson(body): ValidatedJson<LoginRequest>,
) -> AppResult<(CookieJar, Json<MeDto>)> {
    let (user, token) = service::login(&state, &body.email, body.password, &client).await?;
    Ok((jar.add(session::session_cookie(token)), Json(me_dto(user))))
}

/// Sign out.
#[utoipa::path(
    post,
    path = "/logout",
    tag = "auth",
    summary = "Sign out",
    description = "Ends the current session and clears the cookie. Succeeds even without a \
                   session, since the result is the same: signed out.",
    responses(
        (status = 204, description = "Signed out.",
            headers(("Set-Cookie" = String, description = "Clears the `rudd_session` cookie."))),
        (status = 403, response = crate::core::openapi::Forbidden),
        (status = 500, response = crate::core::openapi::Internal),
    ),
)]
async fn logout(
    state: axum::extract::State<AppState>,
    jar: CookieJar,
) -> AppResult<(CookieJar, StatusCode)> {
    if let Some(token) = session::token(&jar) {
        service::logout(&state, &token).await?;
    }
    Ok((jar.add(session::removal_cookie()), StatusCode::NO_CONTENT))
}

/// The signed-in user.
#[utoipa::path(
    get,
    path = "/me",
    tag = "auth",
    summary = "Current user",
    description = "Who the session cookie belongs to. `401 unauthorized` when signed out, \
                   which is how the app finds out.",
    security(("session" = [])),
    responses(
        (status = 200, description = "Signed in.", body = MeDto),
        (status = 401, response = crate::core::openapi::Unauthorized),
        (status = 500, response = crate::core::openapi::Internal),
    ),
)]
async fn me(CurrentUser(user): CurrentUser) -> Json<MeDto> {
    Json(me_dto(user))
}
