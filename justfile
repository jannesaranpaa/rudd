# Rudd task runner. Every development command goes through `just`, so the
# same steps work locally and in CI. Run `just` to list the recipes.
#
# Recipes for tools that don't exist yet (frontend dev server, OpenAPI export,
# e2e, storybook…) are added by the issues that introduce those tools.

set dotenv-load := true
set shell := ["bash", "-euo", "pipefail", "-c"]

backend := "backend"
frontend := "frontend"

# List all recipes.
default:
    @just --list --unsorted

# ── Setup ─────────────────────────────────────────────────────────────────

# First-time setup: create `.env`, install frontend dependencies, fetch Rust crates.
setup:
    @[ -f .env ] || { cp .env.example .env && echo "created .env from .env.example"; }
    cd {{ frontend }} && pnpm install
    cd {{ backend }} && cargo fetch

# ── Dev services (compose.yaml) ───────────────────────────────────────────

# Start postgres, S3 and mail, and wait until they are healthy.
up:
    docker compose up -d --wait postgres s3 mail
    docker compose run --rm s3-init

# Stop the dev services (data is kept).
down:
    docker compose down

# Stop the dev services and DELETE their data (database, stored files).
nuke:
    docker compose down --volumes

# Follow logs of the dev services, optionally a single one (e.g. `just logs postgres`).
logs *service:
    docker compose logs -f {{ service }}

# Open a psql shell in the dev database.
psql:
    docker compose exec postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"

# ── Development ───────────────────────────────────────────────────────────

# Run the app in development mode (backend for now; frontend joins in #8).
dev:
    cd {{ backend }} && cargo run

# ── Quality ───────────────────────────────────────────────────────────────

# Everything CI runs. Run this before saying work is done.
check: fmt-check lint test

# Format all code.
fmt:
    cd {{ backend }} && cargo fmt

# Verify formatting without changing files.
fmt-check:
    cd {{ backend }} && cargo fmt --check

# Lint all code (warnings are errors).
lint:
    cd {{ backend }} && cargo clippy --all-targets --locked -- -D warnings

# Run all tests.
test: test-backend

# Run backend tests (needs `just up` once database tests exist).
test-backend:
    cd {{ backend }} && cargo test --locked
