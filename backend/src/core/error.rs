//! # Errors
//!
//! Every failure a handler can produce becomes an [`AppError`], and every
//! [`AppError`] becomes the same JSON shape on the wire:
//!
//! ```json
//! { "code": "products.version_conflict", "status": 409, "details": { … } }
//! ```
//!
//! The rules (see `docs/architecture.md` §3.4):
//!
//! - **`code` is the contract.** It's a stable, machine-readable identifier.
//!   The frontend maps it to the translation key `error_<code>`, so error
//!   text exists in every language and lives in one place. **The backend never
//!   returns user-facing text.** Codes are `snake_case`, prefixed with the
//!   domain when they're domain-specific (`products.not_found`). Generic codes
//!   have no prefix (`not_found`, `validation_failed`).
//! - **`status`** repeats the HTTP status, so a logged body is self-contained.
//! - **`details`** is optional, structured data the client can act on: the
//!   invalid fields of a validation error, or the current state of a resource
//!   in a version conflict. It never holds internals.
//! - **Internal errors** (bugs, database outages) are logged with their full
//!   cause chain, and the client only gets `{ "code": "internal", "status": 500 }`.
//!   Error messages from the database or libraries can reveal schema,
//!   hostnames or data, so they never leave the server.

use std::{borrow::Cow, collections::BTreeMap};

use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Serialize;
use serde_json::Value;

/// Result type for handlers and services.
pub type AppResult<T> = Result<T, AppError>;

/// An error that knows how to present itself to the client.
///
/// Build it with the constructors (`AppError::not_found("products.not_found")`),
/// with `?` on [`sqlx::Error`], [`anyhow::Error`] or
/// [`validator::ValidationErrors`], or by returning a rejection from one of
/// the extractors in [`crate::core::extract`].
#[derive(Debug)]
pub struct AppError {
    status: StatusCode,
    code: Cow<'static, str>,
    details: Option<Value>,
    /// The underlying cause of an internal error. Logged, never sent.
    source: Option<anyhow::Error>,
}

/// The JSON body of every error response.
#[derive(Debug, Serialize, utoipa::ToSchema)]
#[schema(example = json!({ "code": "products.not_found", "status": 404 }))]
pub struct ErrorBody {
    /// Stable machine-readable error code. The client translates it as
    /// `error_<code>`.
    #[schema(value_type = String, example = "products.not_found")]
    pub code: Cow<'static, str>,
    /// HTTP status code, repeated for self-contained logs.
    #[schema(example = 404)]
    pub status: u16,
    /// Optional structured information the client can act on. For
    /// `validation_failed` it is `{ "fields": [FieldError] }`.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(value_type = Option<Object>)]
    pub details: Option<Value>,
}

/// One invalid field in a validation error's `details.fields`.
#[derive(Debug, Clone, PartialEq, Serialize, utoipa::ToSchema)]
pub struct FieldError {
    /// Path to the field in the request JSON, in camelCase, with array
    /// indexes: `variants[2].shadeName`.
    pub path: String,
    /// What's wrong, e.g. `length`, `range`, `email`, or a custom code.
    /// Translated on the client as `validation_<code>`.
    #[schema(value_type = String, example = "length")]
    pub code: Cow<'static, str>,
    /// Parameters for the message, e.g. `{ "max": 200 }`.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    #[schema(value_type = Object)]
    pub params: BTreeMap<String, Value>,
}

impl AppError {
    /// An error with any status, code and no details.
    pub fn new(status: StatusCode, code: impl Into<Cow<'static, str>>) -> Self {
        Self {
            status,
            code: code.into(),
            details: None,
            source: None,
        }
    }

    /// Adds structured details for the client.
    #[must_use]
    pub fn with_details(mut self, details: impl Serialize) -> Self {
        self.details = serde_json::to_value(details).ok();
        self
    }

    /// `400`: the request is malformed in a way field validation doesn't cover.
    pub fn bad_request(code: impl Into<Cow<'static, str>>) -> Self {
        Self::new(StatusCode::BAD_REQUEST, code)
    }

    /// `401`: not signed in, or the session expired.
    pub fn unauthorized() -> Self {
        Self::new(StatusCode::UNAUTHORIZED, "unauthorized")
    }

    /// `403`: signed in, but not allowed to do this.
    pub fn forbidden(code: impl Into<Cow<'static, str>>) -> Self {
        Self::new(StatusCode::FORBIDDEN, code)
    }

    /// `404`: the resource doesn't exist, **or the caller may not see it**.
    /// Hiding existence is deliberate for private content.
    pub fn not_found(code: impl Into<Cow<'static, str>>) -> Self {
        Self::new(StatusCode::NOT_FOUND, code)
    }

    /// `409`: the request conflicts with the current state, e.g. a stale
    /// `expectedVersion`. Attach the current state with
    /// [`with_details`](Self::with_details).
    pub fn conflict(code: impl Into<Cow<'static, str>>) -> Self {
        Self::new(StatusCode::CONFLICT, code)
    }

    /// `429`: too many requests in a short time. Rate-limited endpoints add
    /// `Retry-After`.
    pub fn too_many_requests() -> Self {
        Self::new(StatusCode::TOO_MANY_REQUESTS, "too_many_requests")
    }

    /// `422`: the body parsed, but some fields are invalid.
    pub fn validation(fields: Vec<FieldError>) -> Self {
        Self::new(StatusCode::UNPROCESSABLE_ENTITY, "validation_failed")
            .with_details(serde_json::json!({ "fields": fields }))
    }

    /// `500`: something went wrong on our side. The cause is logged when the
    /// response is built, and the client sees only `internal`.
    pub fn internal(source: impl Into<anyhow::Error>) -> Self {
        Self {
            source: Some(source.into()),
            ..Self::new(StatusCode::INTERNAL_SERVER_ERROR, "internal")
        }
    }

    /// The HTTP status of this error.
    pub fn status(&self) -> StatusCode {
        self.status
    }

    /// The machine-readable code of this error.
    pub fn code(&self) -> &str {
        &self.code
    }

    /// The structured details, if any.
    pub fn details(&self) -> Option<&Value> {
        self.details.as_ref()
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} ({})", self.code, self.status)?;
        if let Some(source) = &self.source {
            write!(f, ": {source:#}")?;
        }
        Ok(())
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        if self.status.is_server_error() {
            // `{:#}` prints the whole anyhow cause chain on one line.
            match &self.source {
                Some(source) => {
                    tracing::error!(code = %self.code, error = format!("{source:#}"), "request failed")
                }
                None => tracing::error!(code = %self.code, "request failed"),
            }
        } else {
            tracing::debug!(code = %self.code, status = self.status.as_u16(), "request rejected");
        }
        let body = ErrorBody {
            code: self.code,
            status: self.status.as_u16(),
            details: self.details,
        };
        (self.status, Json(body)).into_response()
    }
}

/// `RowNotFound` means a `fetch_one` found nothing, which is a plain 404.
/// Anything else from the database is unexpected at this level and becomes
/// an internal error. Repos that expect specific failures (e.g. a unique
/// violation meaning "already exists") map those themselves, before they
/// reach this conversion.
impl From<sqlx::Error> for AppError {
    fn from(error: sqlx::Error) -> Self {
        match error {
            sqlx::Error::RowNotFound => Self::not_found("not_found"),
            other => Self::internal(other),
        }
    }
}

impl From<anyhow::Error> for AppError {
    fn from(error: anyhow::Error) -> Self {
        Self::internal(error)
    }
}

impl From<validator::ValidationErrors> for AppError {
    fn from(errors: validator::ValidationErrors) -> Self {
        Self::validation(field_errors(&errors))
    }
}

/// Flattens `validator`'s nested error tree into a sorted list of
/// [`FieldError`]s with JSON paths.
///
/// Two adjustments make the output safe and match the wire format:
/// - Paths are converted from Rust's `snake_case` to the API's `camelCase`.
/// - The automatic `value` parameter is dropped. It echoes the rejected
///   input, which could be a password.
pub fn field_errors(errors: &validator::ValidationErrors) -> Vec<FieldError> {
    let mut out = Vec::new();
    collect(errors, "", &mut out);
    out.sort_by(|a, b| a.path.cmp(&b.path).then_with(|| a.code.cmp(&b.code)));
    out
}

fn collect(errors: &validator::ValidationErrors, prefix: &str, out: &mut Vec<FieldError>) {
    use validator::ValidationErrorsKind as Kind;
    for (field, kind) in errors.errors() {
        let path = join(prefix, &camel_case(field));
        match kind {
            Kind::Field(list) => out.extend(list.iter().map(|e| {
                FieldError {
                    path: path.clone(),
                    code: e.code.clone(),
                    params: e
                        .params
                        .iter()
                        .filter(|(k, _)| *k != "value")
                        .map(|(k, v)| (k.to_string(), v.clone()))
                        .collect(),
                }
            })),
            Kind::Struct(inner) => collect(inner, &path, out),
            Kind::List(items) => {
                for (index, inner) in items {
                    collect(inner, &format!("{path}[{index}]"), out);
                }
            }
        }
    }
}

fn join(prefix: &str, field: &str) -> String {
    match (prefix.is_empty(), field.is_empty()) {
        (true, _) => field.to_owned(),
        (_, true) => prefix.to_owned(),
        _ => format!("{prefix}.{field}"),
    }
}

/// `shade_name` → `shadeName`. `__all__` (struct-level errors) stays as is.
fn camel_case(field: &str) -> String {
    if field.starts_with("__") {
        return field.to_owned();
    }
    let mut out = String::with_capacity(field.len());
    let mut upper = false;
    for c in field.chars() {
        if c == '_' {
            upper = true;
        } else if upper {
            out.extend(c.to_uppercase());
            upper = false;
        } else {
            out.push(c);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use http_body_util::BodyExt;
    use serde_json::json;
    use validator::Validate;

    use super::*;

    async fn body_of(error: AppError) -> (StatusCode, Value) {
        let response = error.into_response();
        let status = response.status();
        let bytes = response.into_body().collect().await.unwrap().to_bytes();
        (status, serde_json::from_slice(&bytes).unwrap())
    }

    #[tokio::test]
    async fn renders_code_status_and_details() {
        let (status, body) = body_of(
            AppError::conflict("products.version_conflict").with_details(json!({ "version": 4 })),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(
            body,
            json!({ "code": "products.version_conflict", "status": 409, "details": { "version": 4 } })
        );
    }

    #[tokio::test]
    async fn omits_absent_details() {
        let (_, body) = body_of(AppError::not_found("products.not_found")).await;
        assert_eq!(body, json!({ "code": "products.not_found", "status": 404 }));
    }

    #[tokio::test]
    async fn internal_errors_hide_their_cause() {
        let (status, body) = body_of(AppError::internal(anyhow::anyhow!(
            "password authentication failed for user rudd at db.internal"
        )))
        .await;
        assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
        assert_eq!(body, json!({ "code": "internal", "status": 500 }));
    }

    #[test]
    fn sqlx_row_not_found_is_404_and_other_errors_are_internal() {
        assert_eq!(
            AppError::from(sqlx::Error::RowNotFound).status(),
            StatusCode::NOT_FOUND
        );
        assert_eq!(
            AppError::from(sqlx::Error::PoolTimedOut).status(),
            StatusCode::INTERNAL_SERVER_ERROR
        );
    }

    #[derive(Validate)]
    struct Variant {
        #[validate(length(min = 1, max = 5))]
        shade_name: String,
    }

    #[derive(Validate)]
    struct NewProduct {
        #[validate(length(max = 3))]
        display_name: String,
        #[validate(length(min = 8))]
        password: String,
        #[validate(nested)]
        variants: Vec<Variant>,
    }

    #[test]
    fn validation_errors_flatten_to_camel_case_paths_without_values() {
        let input = NewProduct {
            display_name: "far too long".into(),
            password: "hunter2".into(),
            variants: vec![
                Variant {
                    shade_name: "ok".into(),
                },
                Variant {
                    shade_name: String::new(),
                },
            ],
        };
        let fields = field_errors(&input.validate().unwrap_err());
        let paths: Vec<_> = fields.iter().map(|f| f.path.as_str()).collect();
        assert_eq!(paths, ["displayName", "password", "variants[1].shadeName"]);

        let display = &fields[0];
        assert_eq!(display.code, "length");
        assert_eq!(display.params.get("max"), Some(&json!(3)));
        assert!(
            fields.iter().all(|f| !f.params.contains_key("value")),
            "rejected values must never be echoed: {fields:?}"
        );
    }

    #[tokio::test]
    async fn validation_errors_render_as_422_with_fields() {
        let input = NewProduct {
            display_name: "ok".into(),
            password: "short".into(),
            variants: vec![],
        };
        let (status, body) = body_of(input.validate().unwrap_err().into()).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(
            body,
            json!({
                "code": "validation_failed",
                "status": 422,
                "details": { "fields": [
                    { "path": "password", "code": "length", "params": { "min": 8 } }
                ] }
            })
        );
    }

    #[test]
    fn camel_case_conversion() {
        assert_eq!(camel_case("shade_name"), "shadeName");
        assert_eq!(camel_case("ean"), "ean");
        assert_eq!(camel_case("expected_version_2"), "expectedVersion2");
        assert_eq!(camel_case("__all__"), "__all__");
    }
}
