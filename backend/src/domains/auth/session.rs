//! Who is calling: the session cookie and the extractors built on it.
//!
//! Handlers learn who's calling **only** through [`CurrentUser`] (signed in
//! required, `401 unauthorized` otherwise) or [`MaybeUser`] (optional), as
//! the project rules require. Other domains import them from here.
//!
//! The cookie (`docs/architecture.md` §3.6):
//!
//! - `rudd_session`, set by the API host, holding the session token.
//! - `HttpOnly`, so page scripts can't read it. `Secure`, so it only travels
//!   over HTTPS (browsers make an exception for `localhost`).
//!   `SameSite=Lax`, so other sites' requests don't carry it; the app at
//!   `rudd.jssa.fi` and the API at `api.rudd.jssa.fi` are the same site.
//! - It's kept by the browser for 400 days (the longest browsers allow).
//!   The server decides when a session ends: after 30 days without use
//!   (see [`super::service::SESSION_TTL`]). That keeps the expiry sliding
//!   without resending the cookie on every request.

use std::net::{IpAddr, SocketAddr};

use axum::{
    extract::{ConnectInfo, FromRequestParts},
    http::{header, request::Parts},
};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};

use super::{
    model::{ClientInfo, SessionUser},
    service,
};
use crate::{
    AppState,
    core::error::{AppError, AppResult},
};

/// Name of the session cookie.
pub const COOKIE: &str = "rudd_session";

/// How long the browser keeps the cookie, in days. See the module docs.
const COOKIE_DAYS: i64 = 400;

/// Longest `User-Agent` kept with a session.
const USER_AGENT_MAX: usize = 300;

/// The cookie that signs the browser in with `token`.
pub fn session_cookie(token: String) -> Cookie<'static> {
    Cookie::build((COOKIE, token))
        .http_only(true)
        .secure(true)
        .same_site(SameSite::Lax)
        .path("/")
        .max_age(cookie::time::Duration::days(COOKIE_DAYS))
        .build()
}

/// The cookie that signs the browser out: same name and path, expired.
pub fn removal_cookie() -> Cookie<'static> {
    let mut cookie = session_cookie(String::new());
    cookie.make_removal();
    cookie
}

/// The session token the browser sent, if any.
pub fn token(jar: &CookieJar) -> Option<String> {
    jar.get(COOKIE).map(|cookie| cookie.value().to_owned())
}

/// The signed-in user. Rejects with `401 unauthorized` when there's no live
/// session.
#[derive(Debug, Clone)]
pub struct CurrentUser(pub SessionUser);

/// The signed-in user, if there is one.
#[derive(Debug, Clone)]
pub struct MaybeUser(pub Option<SessionUser>);

impl FromRequestParts<AppState> for MaybeUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> AppResult<Self> {
        let jar = CookieJar::from_headers(&parts.headers);
        let user = match token(&jar) {
            Some(token) => service::authenticate(state, &token).await?,
            None => None,
        };
        Ok(Self(user))
    }
}

impl FromRequestParts<AppState> for CurrentUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> AppResult<Self> {
        let MaybeUser(user) = MaybeUser::from_request_parts(parts, state).await?;
        user.map(Self).ok_or_else(AppError::unauthorized)
    }
}

/// Where the request came from, to keep with a new session.
impl<S: Send + Sync> FromRequestParts<S> for ClientInfo {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(parts: &mut Parts, _: &S) -> Result<Self, Self::Rejection> {
        let user_agent = parts
            .headers
            .get(header::USER_AGENT)
            .and_then(|value| value.to_str().ok())
            .map(|value| value.chars().take(USER_AGENT_MAX).collect());
        Ok(Self {
            user_agent,
            ip: client_ip(&parts.headers, parts.extensions.get()).map(|ip| ip.to_string()),
        })
    }
}

/// The client's IP address.
///
/// In production the API runs behind Scaleway's proxy, which **appends** the
/// address it saw to `X-Forwarded-For`. Anything earlier in that header came
/// from the client and could be made up, so only the last entry is
/// trusted. Without the header (locally), it's the peer of the connection.
pub fn client_ip(
    headers: &axum::http::HeaderMap,
    peer: Option<&ConnectInfo<SocketAddr>>,
) -> Option<IpAddr> {
    // Strictly the last entry: if it doesn't parse, fall back to the peer
    // rather than to an earlier, client-supplied entry.
    let forwarded = headers
        .get_all("x-forwarded-for")
        .iter()
        .next_back()
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.rsplit(',').next())
        .and_then(|entry| entry.trim().parse().ok());
    forwarded.or_else(|| peer.map(|ConnectInfo(addr)| addr.ip()))
}

#[cfg(test)]
mod tests {
    use axum::http::HeaderMap;

    use super::*;

    #[test]
    fn the_proxy_added_address_wins_over_client_supplied_ones() {
        let mut headers = HeaderMap::new();
        headers.insert("x-forwarded-for", "6.6.6.6, 203.0.113.7".parse().unwrap());
        let peer = ConnectInfo(SocketAddr::from(([10, 0, 0, 1], 443)));
        assert_eq!(
            client_ip(&headers, Some(&peer)),
            Some("203.0.113.7".parse().unwrap())
        );
        assert_eq!(
            client_ip(&HeaderMap::new(), Some(&peer)),
            Some("10.0.0.1".parse().unwrap())
        );
        assert_eq!(client_ip(&HeaderMap::new(), None), None);
    }

    #[test]
    fn the_cookie_is_locked_down() {
        let cookie = session_cookie("t".to_owned()).to_string();
        for part in [
            "rudd_session=t",
            "HttpOnly",
            "Secure",
            "SameSite=Lax",
            "Path=/",
        ] {
            assert!(cookie.contains(part), "{cookie} lacks {part}");
        }
        assert!(removal_cookie().to_string().contains("Max-Age=0"));
    }
}
