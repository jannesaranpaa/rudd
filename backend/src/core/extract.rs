//! # Extractors
//!
//! Drop-in replacements for axum's `Json`, `Path` and `Query` whose
//! rejections are [`AppError`]s. axum's own rejections answer with plain-text
//! bodies, which would break the rule that **every** error is the standard
//! JSON shape with a translatable `code` (see [`crate::core::error`]).
//!
//! Handlers import these instead of axum's:
//!
//! ```ignore
//! use crate::core::extract::{Json, Path, Query, ValidatedJson};
//! ```
//!
//! [`ValidatedJson`] also runs the `validator` rules declared on the body
//! type, so a handler only ever sees a well-formed, valid request.
//!
//! Serde's messages for malformed input aren't forwarded. They're written
//! for developers, not users, and can quote parts of the input.

use axum::{
    extract::{
        FromRequest, FromRequestParts, Request,
        rejection::{JsonRejection, PathRejection, QueryRejection},
    },
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::de::DeserializeOwned;
use validator::Validate;

use crate::core::error::AppError;

/// JSON request body or response. A body that can't be parsed is answered
/// with an [`AppError`]:
/// - `415 unsupported_media_type` when `Content-Type` isn't JSON
/// - `400 invalid_json` for a syntax error
/// - `400 invalid_body` for the wrong shape (missing fields, wrong types)
#[derive(Debug, Clone, Copy, Default, FromRequest)]
#[from_request(via(axum::Json), rejection(AppError))]
pub struct Json<T>(pub T);

impl<T: serde::Serialize> IntoResponse for Json<T> {
    fn into_response(self) -> Response {
        axum::Json(self.0).into_response()
    }
}

/// Path parameters. Unparseable ones (e.g. a malformed UUID) give
/// `400 invalid_path`.
#[derive(Debug, Clone, Copy, Default, FromRequestParts)]
#[from_request(via(axum::extract::Path), rejection(AppError))]
pub struct Path<T>(pub T);

/// Query string parameters. An unparseable query gives `400 invalid_query`.
#[derive(Debug, Clone, Copy, Default, FromRequestParts)]
#[from_request(via(axum::extract::Query), rejection(AppError))]
pub struct Query<T>(pub T);

/// A JSON body that is parsed **and** validated with its `validator` rules.
/// Invalid fields give `422 validation_failed` with `details.fields` (see
/// [`crate::core::error::FieldError`]).
#[derive(Debug, Clone, Copy, Default)]
pub struct ValidatedJson<T>(pub T);

impl<T, S> FromRequest<S> for ValidatedJson<T>
where
    T: DeserializeOwned + Validate,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request(req: Request, state: &S) -> Result<Self, Self::Rejection> {
        let Json(value) = Json::<T>::from_request(req, state).await?;
        value.validate()?;
        Ok(Self(value))
    }
}

impl From<JsonRejection> for AppError {
    fn from(rejection: JsonRejection) -> Self {
        match rejection {
            JsonRejection::MissingJsonContentType(_) => {
                Self::new(StatusCode::UNSUPPORTED_MEDIA_TYPE, "unsupported_media_type")
            }
            JsonRejection::JsonSyntaxError(_) => Self::bad_request("invalid_json"),
            _ => Self::bad_request("invalid_body"),
        }
    }
}

impl From<PathRejection> for AppError {
    fn from(_: PathRejection) -> Self {
        Self::bad_request("invalid_path")
    }
}

impl From<QueryRejection> for AppError {
    fn from(_: QueryRejection) -> Self {
        Self::bad_request("invalid_query")
    }
}
