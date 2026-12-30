//! Integration tests for the core building blocks domains rely on:
//! migrations, the error-mapping extractors and keyset pagination against a
//! real database.
//!
//! The routes here are stand-ins that exist only in tests. They're wrapped
//! in the production middleware, and they use the core modules exactly as a
//! domain would.

mod common;

use axum::{
    Router,
    body::Body,
    extract::State,
    http::{Request, StatusCode, header},
    routing::{get, post},
};
use chrono::{DateTime, Duration, Utc};
use common::{TestApp, test_config};
use rudd::core::{
    error::AppResult,
    extract::{Json, Path, Query, ValidatedJson},
    id::new_id,
    pagination::{Page, PageParams, PageRequest},
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;
use validator::Validate;

// ── Migrations ──────────────────────────────────────────────────────────────

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn foundation_migration_enables_extensions(db: PgPool) {
    let extensions: Vec<String> =
        sqlx::query_scalar("SELECT extname::text FROM pg_extension ORDER BY 1")
            .fetch_all(&db)
            .await
            .unwrap();
    assert!(extensions.contains(&"citext".to_owned()), "{extensions:?}");
    assert!(extensions.contains(&"pg_trgm".to_owned()), "{extensions:?}");
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn set_updated_at_trigger_bumps_the_timestamp(db: PgPool) {
    sqlx::raw_sql(
        "CREATE TABLE notes (id int PRIMARY KEY, body text, updated_at timestamptz NOT NULL);
         CREATE TRIGGER set_updated_at BEFORE UPDATE ON notes
           FOR EACH ROW EXECUTE FUNCTION set_updated_at();
         INSERT INTO notes VALUES (1, 'first', '2000-01-01T00:00:00Z');
         UPDATE notes SET body = 'second' WHERE id = 1;",
    )
    .execute(&db)
    .await
    .unwrap();
    let updated: DateTime<Utc> = sqlx::query_scalar("SELECT updated_at FROM notes")
        .fetch_one(&db)
        .await
        .unwrap();
    assert!(updated > Utc::now() - Duration::minutes(1), "{updated}");
}

// ── Extractors ──────────────────────────────────────────────────────────────

#[derive(Debug, Serialize, Deserialize, Validate)]
#[serde(rename_all = "camelCase")]
struct NewNote {
    #[validate(length(min = 1, max = 10))]
    display_name: String,
}

/// A stand-in API that uses every extractor.
fn extractor_app() -> TestApp {
    let router = Router::new()
        .route(
            "/notes",
            post(|ValidatedJson(note): ValidatedJson<NewNote>| async move { Json(note) }),
        )
        .route(
            "/notes/{id}",
            get(|Path(id): Path<Uuid>| async move { Json(json!({ "id": id })) }),
        )
        .route(
            "/search",
            get(|Query(p): Query<PageParams>| async move { Json(json!({ "limit": p.limit })) }),
        );
    let config = test_config(common::UNREACHABLE_DB);
    TestApp::from_router(
        rudd::core::http::with_middleware(router, &config),
        TestApp::without_db().state,
    )
}

#[tokio::test]
async fn valid_json_reaches_the_handler() {
    let res = extractor_app()
        .post_json("/notes", &json!({ "displayName": "lip tint" }))
        .await;
    assert_eq!(res.status, StatusCode::OK);
    assert_eq!(res.json(), json!({ "displayName": "lip tint" }));
}

#[tokio::test]
async fn invalid_fields_are_422_with_camel_case_paths() {
    let body = extractor_app()
        .post_json("/notes", &json!({ "displayName": "far too long a name" }))
        .await
        .assert_error(StatusCode::UNPROCESSABLE_ENTITY, "validation_failed");
    assert_eq!(
        body["details"],
        json!({ "fields": [{ "path": "displayName", "code": "length", "params": { "min": 1, "max": 10 } }] })
    );
}

#[tokio::test]
async fn malformed_bodies_map_to_error_codes() {
    let app = extractor_app();

    let syntax = Request::post("/notes")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from("{ not json"))
        .unwrap();
    app.send(syntax)
        .await
        .assert_error(StatusCode::BAD_REQUEST, "invalid_json");

    app.post_json("/notes", &json!({ "wrong": 1 }))
        .await
        .assert_error(StatusCode::BAD_REQUEST, "invalid_body");

    let no_content_type = Request::post("/notes")
        .body(Body::from(r#"{"displayName":"x"}"#))
        .unwrap();
    app.send(no_content_type)
        .await
        .assert_error(StatusCode::UNSUPPORTED_MEDIA_TYPE, "unsupported_media_type");
}

#[tokio::test]
async fn malformed_path_and_query_map_to_error_codes() {
    let app = extractor_app();
    app.get("/notes/not-a-uuid")
        .await
        .assert_error(StatusCode::BAD_REQUEST, "invalid_path");
    app.get("/search?limit=lots")
        .await
        .assert_error(StatusCode::BAD_REQUEST, "invalid_query");
}

// ── Keyset pagination ───────────────────────────────────────────────────────

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
struct Note {
    id: Uuid,
    created_at: DateTime<Utc>,
}

/// The pattern from the pagination module docs: newest first, `(created_at,
/// id)` as the key, one extra row fetched.
async fn list_notes(
    State(db): State<PgPool>,
    Query(params): Query<PageParams>,
) -> AppResult<Json<Page<Note>>> {
    let req: PageRequest<(DateTime<Utc>, Uuid)> = params.resolve()?;
    let (after_ts, after_id) = req.after.unzip();
    let rows: Vec<Note> = sqlx::query_as(
        "SELECT id, created_at FROM notes
         WHERE ($1::timestamptz IS NULL OR (created_at, id) < ($1, $2))
         ORDER BY created_at DESC, id DESC
         LIMIT $3",
    )
    .bind(after_ts)
    .bind(after_id)
    .bind(req.fetch_limit())
    .fetch_all(&db)
    .await?;
    Ok(Json(Page::from_overfetch(rows, req.limit, |n| {
        (n.created_at, n.id)
    })))
}

/// Creates a `notes` table with 7 rows. Two rows share a timestamp, to
/// prove the id tie-breaker keeps pages exact.
async fn seed_notes(db: &PgPool) -> Vec<Uuid> {
    sqlx::raw_sql("CREATE TABLE notes (id uuid PRIMARY KEY, created_at timestamptz NOT NULL)")
        .execute(db)
        .await
        .unwrap();
    let base = Utc::now();
    let mut ids = Vec::new();
    for minutes in [0, 1, 2, 3, 3, 4, 5] {
        let id = new_id();
        sqlx::query("INSERT INTO notes VALUES ($1, $2)")
            .bind(id)
            .bind(base + Duration::minutes(minutes))
            .execute(db)
            .await
            .unwrap();
        ids.push(id);
    }
    ids
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn pages_through_every_row_exactly_once_in_order(db: PgPool) {
    let mut expected = seed_notes(&db).await;
    // Newest first. v7 ids increase with insertion order, which also
    // breaks the tie between the two equal timestamps.
    expected.reverse();

    let app = TestApp::from_router(
        Router::new()
            .route("/notes", get(list_notes))
            .with_state(db.clone()),
        TestApp::new(db).state,
    );

    let mut seen = Vec::new();
    let mut sizes = Vec::new();
    let mut url = "/notes?limit=3".to_owned();
    loop {
        let page = app.get(&url).await.json();
        let items = page["items"].as_array().unwrap();
        sizes.push(items.len());
        seen.extend(
            items
                .iter()
                .map(|n| n["id"].as_str().unwrap().parse::<Uuid>().unwrap()),
        );
        match page["nextCursor"].as_str() {
            Some(cursor) => url = format!("/notes?limit=3&cursor={cursor}"),
            None => break,
        }
    }
    assert_eq!(sizes, [3, 3, 1]);
    assert_eq!(seen, expected);
}

#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]
async fn tampered_cursors_are_rejected(db: PgPool) {
    seed_notes(&db).await;
    let app = TestApp::from_router(
        Router::new()
            .route("/notes", get(list_notes))
            .with_state(db.clone()),
        TestApp::new(db).state,
    );
    app.get("/notes?cursor=bogus")
        .await
        .assert_error(StatusCode::BAD_REQUEST, "invalid_cursor");
    app.get("/notes?limit=500")
        .await
        .assert_error(StatusCode::UNPROCESSABLE_ENTITY, "validation_failed");
}
