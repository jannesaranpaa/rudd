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

# Run the whole app in development mode: API on :8080, web app on :5173.
# Applies pending migrations first, so the schema always matches the code.
# Ctrl-C stops both.
dev: migrate
    #!/usr/bin/env bash
    set -euo pipefail
    trap 'kill 0' EXIT
    (cd {{ backend }} && cargo run -- serve) &
    (cd {{ frontend }} && pnpm dev) &
    wait

# Run only the API server.
dev-backend: migrate
    cd {{ backend }} && cargo run -- serve

# Run only the web app (expects the API on :8080).
dev-frontend:
    cd {{ frontend }} && pnpm dev

# Apply pending database migrations to the dev database.
#
# This uses sqlx-cli rather than `rudd migrate`, because compiling the server
# needs the migrated schema: `sqlx::query!` checks every query against the
# database at compile time. Production runs `rudd migrate`, with the
# migrations embedded in the release binary.
migrate:
    cd {{ backend }} && sqlx migrate run

# Refresh backend/.sqlx (offline query metadata) after changing a query or
# migration, then commit it. It lets the release build compile without a
# database (SQLX_OFFLINE=true).
sqlx-prepare: migrate
    cd {{ backend }} && cargo sqlx prepare -- --all-targets

# Fail if backend/.sqlx is out of date with the queries (CI runs this).
sqlx-check:
    cd {{ backend }} && cargo sqlx prepare --check -- --all-targets

# Regenerate the committed OpenAPI spec (api/openapi.json) from the code,
# then the frontend's API types from the spec. Run after changing any route
# or DTO, and commit both files.
openapi:
    mkdir -p api
    cd {{ backend }} && cargo run --quiet -- openapi > ../api/openapi.json
    @echo "wrote api/openapi.json"
    @just api-types

# Regenerate frontend/src/lib/api/schema.d.ts from api/openapi.json.
api-types:
    cd {{ frontend }} && pnpm -s api-types

# Fail if api/openapi.json is out of date with the code (CI runs this).
openapi-check:
    #!/usr/bin/env bash
    set -euo pipefail
    fresh="$(mktemp)"
    trap 'rm -f "$fresh"' EXIT
    (cd {{ backend }} && cargo run --quiet -- openapi) > "$fresh"
    if ! diff -u api/openapi.json "$fresh"; then
        echo "api/openapi.json is out of date: run \`just openapi\` and commit the result" >&2
        exit 1
    fi

# Create a new empty migration, e.g. `just new-migration create_products`.
new-migration name:
    #!/usr/bin/env bash
    set -euo pipefail
    file="{{ backend }}/migrations/$(date -u +%Y%m%d%H%M%S)_{{ name }}.sql"
    printf -- '-- %s\n' "{{ name }}" > "$file"
    echo "created $file"

# ── Quality ───────────────────────────────────────────────────────────────

# Everything CI runs. Run this before saying work is done.
#
# CI's backend and frontend jobs each install only their own toolchain, so
# they call the per-half recipes (`*-backend`, `*-frontend`), never the
# combined ones. A combined recipe in a CI job fails with "command not found".
check: fmt-check lint lint-workflows openapi-check sqlx-check test

# Format all code.
fmt:
    cd {{ backend }} && cargo fmt
    cd {{ frontend }} && pnpm -s format

# Verify formatting without changing files.
fmt-check: fmt-check-backend fmt-check-frontend

# Verify Rust formatting.
fmt-check-backend:
    cd {{ backend }} && cargo fmt --check

# Verify frontend formatting (Prettier).
fmt-check-frontend:
    cd {{ frontend }} && pnpm -s format:check

# Lint and type-check all code (warnings are errors).
lint: lint-backend lint-frontend

# Clippy with warnings as errors.
lint-backend:
    cd {{ backend }} && cargo clippy --all-targets --locked -- -D warnings

# Message parity (en/fi), ESLint (incl. a11y and no-hardcoded-text rules),
# and the TypeScript check.
lint-frontend:
    cd {{ frontend }} && pnpm -s i18n:check && pnpm -s lint && pnpm -s typecheck

# Lint GitHub Actions workflows (same check as the `workflows` CI job).
lint-workflows:
    docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:1.7.12 -color

# Run all tests except e2e (which needs the full stack; run `just e2e`).
test: test-backend test-frontend test-stories

# Run frontend unit and component tests (Vitest).
test-frontend:
    cd {{ frontend }} && pnpm -s test

# Run component stories as tests in Chromium (both themes and languages,
# with accessibility checks).
test-stories:
    cd {{ frontend }} && pnpm -s test:stories

# Open Storybook at http://localhost:6006.
storybook:
    cd {{ frontend }} && pnpm -s storybook

# End-to-end tests against the full stack (needs `just up`). Playwright
# starts the API on :8081 against its own `rudd_e2e` database and a
# production build of the app on :4173, so it can run alongside `just dev`.
# Extra arguments go to Playwright, e.g. `just e2e --project mobile --ui`.
e2e *args:
    docker compose exec -T postgres psql -U "$POSTGRES_USER" -d postgres -tc \
        "SELECT 1 FROM pg_database WHERE datname = 'rudd_e2e'" | grep -q 1 \
        || docker compose exec -T postgres createdb -U "$POSTGRES_USER" rudd_e2e
    cd {{ frontend }} && pnpm exec playwright test {{ args }}

# Production build of the web app into frontend/dist.
build-frontend:
    cd {{ frontend }} && pnpm -s build

# Run backend tests (needs `just up` once database tests exist).
test-backend:
    cd {{ backend }} && cargo test --locked

# Run backend tests with coverage: lcov in backend/target/coverage/, Markdown
# summary on stdout. Needs `cargo install cargo-llvm-cov`. CI runs this in place
# of `test-backend`. There is no threshold; coverage is reported, not enforced.
coverage:
    #!/usr/bin/env bash
    set -euo pipefail
    cd {{ backend }}
    mkdir -p target/coverage
    cargo llvm-cov --locked --lcov --output-path target/coverage/lcov.info >&2
    echo "## Backend coverage"
    echo
    echo '```'
    cargo llvm-cov report --summary-only
    echo '```'

# ── Infrastructure (Terraform, docs/deployment.md) ────────────────────────

# Run Terraform on the production stack with credentials from the
# git-ignored .env.prod, e.g. `just infra plan`, `just infra apply`,
# `just infra output dns_records`.
infra *args:
    #!/usr/bin/env bash
    set -euo pipefail
    set -a; . ./.env.prod; set +a
    # The state backend speaks S3, and the bucket policies need the operator's key.
    export AWS_ACCESS_KEY_ID="$SCW_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$SCW_SECRET_KEY"
    export TF_VAR_operator_access_key="$SCW_ACCESS_KEY"
    terraform -chdir=infra/main {{ args }}

# Run Terraform on the bootstrap stack (the state bucket). Needed once.
infra-bootstrap *args:
    #!/usr/bin/env bash
    set -euo pipefail
    set -a; . ./.env.prod; set +a
    terraform -chdir=infra/bootstrap {{ args }}

# The release workflow reads its key and settings from the GitHub
# `production` environment. Run this once after `just infra apply`, and
# again after rotating the CI key. Secret values are piped straight from
# Terraform to GitHub and never printed.
#
# Copy the release key and settings from Terraform to GitHub.
release-setup:
    #!/usr/bin/env bash
    set -euo pipefail
    repo=$(gh repo view --json nameWithOwner -q .nameWithOwner)
    gh api --silent -X PUT "repos/$repo/environments/production"
    creds=$(just infra output -json ci_credentials)
    jq -r .access_key <<<"$creds" | gh secret set SCW_ACCESS_KEY --env production
    jq -r .secret_key <<<"$creds" | gh secret set SCW_SECRET_KEY --env production
    jq -r .database_url <<<"$creds" | gh secret set RUDD_DATABASE_URL --env production
    just infra output -json release_settings \
        | jq -r 'to_entries[] | "\(.key)=\(.value)"' \
        | gh variable set --env production -f /dev/stdin
    gh variable list --env production

# Format and validate the Terraform code without credentials (CI runs this).
infra-check:
    #!/usr/bin/env bash
    set -euo pipefail
    # A separate data dir, so a real `just infra init` (S3 backend,
    # credentials) on this machine doesn't get in the way of this
    # credential-free check.
    export TF_DATA_DIR=.terraform-check
    terraform -chdir=infra fmt -check -recursive
    terraform -chdir=infra/bootstrap init -backend=false -input=false >/dev/null
    terraform -chdir=infra/bootstrap validate
    terraform -chdir=infra/main init -backend=false -input=false >/dev/null
    terraform -chdir=infra/main validate

