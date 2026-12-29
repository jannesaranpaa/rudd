//! # Keyset pagination
//!
//! Lists are paginated with **keyset** ("cursor") pagination, never with
//! `OFFSET` (`docs/architecture.md` §3.4):
//!
//! - **Stable**: rows inserted or deleted while a user scrolls don't shift
//!   pages, so items are never skipped or shown twice. This matters for a
//!   local-first client that syncs lists into its cache.
//! - **Fast**: `WHERE (key) < (cursor)` uses an index. `OFFSET 10000` makes
//!   Postgres read and discard 10 000 rows.
//!
//! ## The contract
//!
//! Requests carry `?limit=&cursor=`. Responses are a [`Page`]:
//!
//! ```json
//! { "items": [ … ], "nextCursor": "eyJ…" }   // nextCursor is null on the last page
//! ```
//!
//! The cursor is **opaque** to clients: base64url-encoded JSON of the sort
//! key of the last item returned. Clients only ever echo it back. The server
//! may change what's inside without breaking them. A cursor that doesn't
//! decode gives `400 invalid_cursor`. Cursors aren't signed: they only
//! position a query, and every query still applies its own ownership and
//! visibility filters, so a forged cursor can't reveal anything.
//!
//! ## Using it in a repo
//!
//! ```ignore
//! // Newest first, with the v7 id breaking ties between equal timestamps.
//! type Key = (DateTime<Utc>, Uuid);
//!
//! let req: PageRequest<Key> = params.resolve()?;
//! let (after_ts, after_id) = req.after.unzip();
//! let rows = sqlx::query_as!(Row,
//!     "SELECT … FROM units
//!      WHERE user_id = $1
//!        AND ($2::timestamptz IS NULL OR (created_at, id) < ($2, $3))
//!      ORDER BY created_at DESC, id DESC
//!      LIMIT $4",
//!     user_id, after_ts, after_id, req.fetch_limit())
//!     .fetch_all(db).await?;
//! Ok(Page::from_overfetch(rows, req.limit, |r| (r.created_at, r.id)))
//! ```
//!
//! The query fetches **one row more** than the limit
//! ([`PageRequest::fetch_limit`]). That extra row tells us whether another
//! page exists without a separate `COUNT`, and [`Page::from_overfetch`]
//! drops it before responding.

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde::{Deserialize, Serialize, de::DeserializeOwned};

use crate::core::error::{AppError, AppResult, FieldError};

/// Page size used when the client doesn't ask for one.
pub const DEFAULT_LIMIT: u32 = 25;
/// Largest page a client may request. It bounds the cost of a single request.
pub const MAX_LIMIT: u32 = 100;

/// Raw pagination query parameters, as sent by the client.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageParams {
    /// Opaque cursor from a previous page's `nextCursor`. Absent for the
    /// first page.
    pub cursor: Option<String>,
    /// Requested page size, 1…[`MAX_LIMIT`]. Defaults to [`DEFAULT_LIMIT`].
    pub limit: Option<u32>,
}

/// Validated pagination input, with the cursor decoded into the sort key `K`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PageRequest<K> {
    /// Number of items to return.
    pub limit: u32,
    /// Sort key of the last item on the previous page. `None` means start
    /// from the beginning.
    pub after: Option<K>,
}

/// One page of results.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page<T> {
    /// The items on this page, in order.
    pub items: Vec<T>,
    /// Cursor for the next page, or `null` if this is the last one.
    pub next_cursor: Option<String>,
}

impl PageParams {
    /// Validates the limit and decodes the cursor into the sort key type `K`.
    ///
    /// # Errors
    ///
    /// - `422 validation_failed` (path `limit`, code `range`) for a limit
    ///   outside 1…[`MAX_LIMIT`]
    /// - `400 invalid_cursor` for a cursor that doesn't decode into `K`
    pub fn resolve<K: DeserializeOwned>(&self) -> AppResult<PageRequest<K>> {
        let limit = self.limit.unwrap_or(DEFAULT_LIMIT);
        if !(1..=MAX_LIMIT).contains(&limit) {
            return Err(AppError::validation(vec![FieldError {
                path: "limit".into(),
                code: "range".into(),
                params: [("min".into(), 1.into()), ("max".into(), MAX_LIMIT.into())].into(),
            }]));
        }
        let after = self.cursor.as_deref().map(decode_cursor).transpose()?;
        Ok(PageRequest { limit, after })
    }
}

impl<K> PageRequest<K> {
    /// The SQL `LIMIT` to use: one more than the page size, to detect
    /// whether there's a next page.
    pub fn fetch_limit(&self) -> i64 {
        i64::from(self.limit) + 1
    }
}

impl<T> Page<T> {
    /// Builds a page from rows fetched with [`PageRequest::fetch_limit`].
    /// If the extra row came back, it's dropped and the cursor is taken
    /// from the last row that is kept.
    pub fn from_overfetch<K: Serialize>(
        mut rows: Vec<T>,
        limit: u32,
        key: impl Fn(&T) -> K,
    ) -> Self {
        let limit = limit as usize;
        let next_cursor = if rows.len() > limit {
            rows.truncate(limit);
            rows.last().map(|last| encode_cursor(&key(last)))
        } else {
            None
        };
        Self {
            items: rows,
            next_cursor,
        }
    }

    /// Converts the items (e.g. database rows into response DTOs) and keeps
    /// the cursor.
    pub fn map<U>(self, f: impl FnMut(T) -> U) -> Page<U> {
        Page {
            items: self.items.into_iter().map(f).collect(),
            next_cursor: self.next_cursor,
        }
    }
}

/// Encodes a sort key as an opaque cursor.
pub fn encode_cursor<K: Serialize>(key: &K) -> String {
    // Serializing plain sort keys (timestamps, ids, strings, numbers) can't fail.
    let json = serde_json::to_vec(key).expect("cursor keys are serializable");
    URL_SAFE_NO_PAD.encode(json)
}

/// Decodes an opaque cursor back into a sort key.
///
/// # Errors
///
/// `400 invalid_cursor` if it isn't valid base64url JSON of the expected shape.
pub fn decode_cursor<K: DeserializeOwned>(cursor: &str) -> AppResult<K> {
    URL_SAFE_NO_PAD
        .decode(cursor)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .ok_or_else(|| AppError::bad_request("invalid_cursor"))
}

#[cfg(test)]
mod tests {
    use axum::http::StatusCode;
    use chrono::{DateTime, Utc};
    use uuid::Uuid;

    use super::*;

    type Key = (DateTime<Utc>, Uuid);

    fn params(cursor: Option<&str>, limit: Option<u32>) -> PageParams {
        PageParams {
            cursor: cursor.map(str::to_owned),
            limit,
        }
    }

    #[test]
    fn defaults_to_first_page_of_default_size() {
        let req: PageRequest<Key> = params(None, None).resolve().unwrap();
        assert_eq!(req.limit, DEFAULT_LIMIT);
        assert_eq!(req.after, None);
        assert_eq!(req.fetch_limit(), i64::from(DEFAULT_LIMIT) + 1);
    }

    #[test]
    fn rejects_limits_out_of_range() {
        for limit in [0, MAX_LIMIT + 1] {
            let err = params(None, Some(limit)).resolve::<Key>().unwrap_err();
            assert_eq!(err.status(), StatusCode::UNPROCESSABLE_ENTITY);
            assert_eq!(err.details().unwrap()["fields"][0]["path"], "limit");
        }
        assert!(params(None, Some(MAX_LIMIT)).resolve::<Key>().is_ok());
    }

    #[test]
    fn cursors_round_trip() {
        let key: Key = (Utc::now(), Uuid::now_v7());
        let cursor = encode_cursor(&key);
        let req: PageRequest<Key> = params(Some(&cursor), None).resolve().unwrap();
        assert_eq!(req.after, Some(key));
    }

    #[test]
    fn garbage_cursors_are_rejected() {
        let wrong_shape = encode_cursor(&"just a string");
        for cursor in ["!!!", "bm90IGpzb24", wrong_shape.as_str()] {
            let err = params(Some(cursor), None).resolve::<Key>().unwrap_err();
            assert_eq!(err.code(), "invalid_cursor", "{cursor}");
        }
    }

    #[test]
    fn overfetch_sets_cursor_only_when_more_rows_exist() {
        let full = Page::from_overfetch(vec![1, 2, 3], 2, |n| *n);
        assert_eq!(full.items, [1, 2]);
        assert_eq!(
            decode_cursor::<i32>(full.next_cursor.as_deref().unwrap()).unwrap(),
            2
        );

        let last = Page::from_overfetch(vec![1, 2], 2, |n| *n);
        assert_eq!(last.items, [1, 2]);
        assert_eq!(last.next_cursor, None);
    }

    #[test]
    fn serializes_in_camel_case() {
        let page = Page::from_overfetch(vec![1], 5, |n| *n);
        assert_eq!(
            serde_json::to_value(page).unwrap(),
            serde_json::json!({ "items": [1], "nextCursor": null })
        );
    }
}
