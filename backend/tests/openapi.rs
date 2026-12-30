//! Tests for the API documentation: the spec and Swagger UI are served, and
//! every route meets the documentation bar from CLAUDE.md. That bar is
//! enforced here, so an undocumented route fails CI instead of slipping
//! through review.

mod common;

use axum::http::StatusCode;
use common::TestApp;
use serde_json::Value;

/// The merged spec as JSON, the same value `rudd openapi` prints.
fn spec() -> Value {
    serde_json::to_value(rudd::api_spec()).unwrap()
}

/// Every `(method, path, operation)` in the spec.
fn operations(spec: &Value) -> Vec<(String, String, Value)> {
    let mut ops = Vec::new();
    for (path, item) in spec["paths"].as_object().unwrap() {
        for (method, op) in item.as_object().unwrap() {
            ops.push((method.clone(), path.clone(), op.clone()));
        }
    }
    ops
}

#[tokio::test]
async fn serves_the_spec_at_openapi_json() {
    let res = TestApp::without_db().get("/openapi.json").await;
    assert_eq!(res.status, StatusCode::OK);
    assert_eq!(res.json(), spec());
}

#[tokio::test]
async fn serves_swagger_ui_at_docs() {
    let res = TestApp::without_db().get("/docs/").await;
    assert_eq!(res.status, StatusCode::OK);
    let html = String::from_utf8_lossy(&res.body);
    assert!(html.contains("swagger"), "{html}");
}

#[test]
fn describes_the_api_and_shared_error_components() {
    let spec = spec();
    assert_eq!(spec["info"]["title"], "Rudd API");
    for schema in ["ErrorBody", "FieldError"] {
        assert!(
            spec["components"]["schemas"][schema].is_object(),
            "missing schema {schema}"
        );
    }
    for response in [
        "BadRequest",
        "Unauthorized",
        "Forbidden",
        "NotFound",
        "Conflict",
        "ValidationFailed",
        "Internal",
    ] {
        assert_eq!(
            spec["components"]["responses"][response]["content"]["application/json"]["schema"]["$ref"],
            "#/components/schemas/ErrorBody",
            "shared response {response} must use the ErrorBody schema"
        );
    }
}

/// The documentation bar: every operation has a summary, a description, a
/// tag that's declared with a description, and documented responses that
/// each have a description.
#[test]
fn every_operation_is_fully_documented() {
    let spec = spec();
    let declared_tags: Vec<&str> = spec["tags"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|t| t["description"].as_str().is_some_and(|d| !d.is_empty()))
        .map(|t| t["name"].as_str().unwrap())
        .collect();

    let ops = operations(&spec);
    assert!(!ops.is_empty());
    for (method, path, op) in ops {
        let at = format!("{} {path}", method.to_uppercase());
        for field in ["summary", "description"] {
            assert!(
                op[field].as_str().is_some_and(|s| !s.trim().is_empty()),
                "{at} is missing a {field}"
            );
        }
        let tags = op["tags"]
            .as_array()
            .unwrap_or_else(|| panic!("{at} has no tags"));
        assert!(!tags.is_empty(), "{at} has no tags");
        for tag in tags {
            assert!(
                declared_tags.contains(&tag.as_str().unwrap()),
                "{at} uses tag {tag}, which isn't declared with a description in core::openapi"
            );
        }
        let responses = op["responses"].as_object().unwrap();
        assert!(!responses.is_empty(), "{at} documents no responses");
        for (status, response) in responses {
            let described = response["description"]
                .as_str()
                .is_some_and(|d| !d.is_empty())
                || response["$ref"].is_string();
            assert!(described, "{at} response {status} has no description");
        }
    }
}

/// Every documented GET route is actually routed, so the spec can't
/// advertise paths that 404.
#[tokio::test]
async fn documented_get_routes_exist() {
    let app = TestApp::without_db();
    for (method, path, _) in operations(&spec()) {
        if method != "get" || path.contains('{') {
            continue;
        }
        let res = app.get(&path).await;
        assert_ne!(
            res.status,
            StatusCode::NOT_FOUND,
            "GET {path} is documented but not routed"
        );
    }
}
