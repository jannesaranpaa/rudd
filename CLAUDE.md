# CLAUDE.md

Rudd is a "Goodreads for makeup": users catalog the products they own, track
their units, usage, looks and routines, and share them with friends.

- Vision: [`plan.md`](plan.md)
- How it's built: [`docs/architecture.md`](docs/architecture.md). **Read it
  before you change structure.**
- What to build next: [`docs/development-plan.md`](docs/development-plan.md)
  and the GitHub milestones and issues.

## Repo map

- `backend/`: Rust, axum, sqlx (Postgres), utoipa. Domains live in
  `backend/src/domains/<name>/{mod,model,dto,repo,service,routes}.rs`, and
  cross-cutting code lives in `backend/src/core/`.
- `frontend/`: React, Vite, TanStack (Router, Query, DB, Form, Table), Radix
  Primitives, Tailwind v4, Paraglide. Design-system components are in
  `src/components/ui/`, domain code in `src/features/<domain>/`, routes in
  `src/routes/`.
- `api/openapi.json`: the generated API spec. **Never edit it by hand.**
- `infra/`: Terraform for all Scaleway resources. Never create resources by
  hand.
- **Secrets**: `.env.prod` holds the Scaleway credentials. You may read it to
  manage production, but it is git-ignored and **must never be committed,
  pushed, printed or pasted anywhere**. Load it with
  `set -a; . ./.env.prod; set +a` in the same command that needs it. Add new
  variables to `.env.prod.example` without their values.
- `backend/.sqlx/`: generated offline query metadata. Commit it, never edit it.
- `backend/migrations/`: sqlx migrations. They are forward-only. Never edit a
  migration that has been merged.

## Commands

Every command goes through `just`. Run `just --list` to see them. The
commands you'll use most:

```
just up            # start dev services (postgres, S3, mailpit)
just dev           # apply migrations, then run API (:8080) and web app (:5173)
just migrate       # apply pending migrations to the dev database (sqlx-cli)
just new-migration <name>  # create backend/migrations/<timestamp>_<name>.sql
just check         # everything CI runs: fmt, clippy, lint, typecheck, tests
just test-backend  # cargo test (needs `just up`)
just test-frontend # vitest + storybook tests
just test-stories  # stories as tests in Chromium (both themes/languages, a11y)
just e2e           # playwright against the full stack (alongside just dev)
just openapi       # regenerate api/openapi.json AND frontend API types
just sqlx-prepare  # refresh backend/.sqlx after changing queries (CI checks it)
just storybook
```

Run `just check` before you say work is done.

## Backend rules

- **Domain boundaries**: SQL lives only in a domain's own `repo.rs`. Other
  domains call its `service.rs`, never its repo.
- Use the compile-time checked `sqlx::query!` / `query_as!` macros. After
  changing a query, run `just sqlx-prepare` and commit `.sqlx/`.
- Every route has a `#[utoipa::path]` with a summary, a description, all
  response codes and a tag, and is registered with `routes!` on an
  `OpenApiRouter`. Declare new tags (with a description) in `core::openapi`,
  and use its shared error responses (`NotFound`, `ValidationFailed`,
  `Internal`…) instead of repeating `ErrorBody`. `tests/openapi.rs` fails
  for any route below this bar. After changing the API, run `just openapi`
  and commit `api/openapi.json`. CI fails if it's stale.
- Errors are `AppError` (`core::error`) with a stable `code` such as
  `products.version_conflict`. **The backend never returns user-facing
  text.** Emails are the one exception: write them in every language, like
  `domains/auth/email.rs`. Return `AppResult<T>` and use `?`. `sqlx::Error::RowNotFound`
  becomes a 404 automatically, so map any other expected database error
  explicitly.
- Use the extractors from `core::extract` (`Json`, `ValidatedJson`, `Path`,
  `Query`), **not** axum's. Their rejections are standard error JSON, and
  `ValidatedJson` runs the `validator` rules on the body.
- List endpoints use keyset pagination (`core::pagination`): `PageParams` in,
  `Page<T>` out, with `(created_at, id)`-style keys. Never use `OFFSET`.
- Integration tests use `#[sqlx::test(migrator = "rudd::core::db::MIGRATOR")]`
  and `TestApp` from `backend/tests/common/`.
- Public and owner DTOs are separate types. Prices and other private fields
  only ever appear in owner DTOs.
- Handlers learn who's calling only through `CurrentUser` / `MaybeUser`
  (`domains::auth`).
  Anything read by non-owners goes through `core::visibility`.
- Wiki entities (brands, products) are written through their service, which
  bumps `version` and writes a revision in the same transaction.
- IDs are UUIDv7 from `core::id::new_id()`, generated in Rust rather than
  by the database. Instants are `timestamptz`. User calendar days are `date`
  values supplied by the client.

## Frontend rules

- **No hardcoded user-visible strings.** Use Paraglide messages, and add every
  key to **both** `messages/en.json` and `messages/fi.json`. This covers
  `aria-label`, `title`, `alt` and placeholders too. Write the Finnish
  yourself; the owner reviews translations in bulk. Import messages as
  `import { m } from "~/paraglide/messages"`. `pnpm i18n:check` (part of
  `just lint`) verifies both files match. Name error messages
  `error_<code with dots as _>` so `translateError` finds them.
- Format all dates, numbers and currencies with the `Intl` helpers in
  `src/lib/i18n`. Never build them by hand.
- **Data access**: components read through `useLiveQuery` on TanStack DB
  collections and write through collection mutations, which are optimistic.
  Declare server data with `createSyncedCollection` (`src/lib/db`). It is
  persisted to IndexedDB automatically. Wrap every mutation in
  `withFeedback(tx, { success, onConflict? })`.
  Never call `fetch` in a component. The API client comes from
  `src/lib/api` (`api` + `unwrap`), and its types are generated from
  `api/openapi.json` by `just openapi`. Never edit `schema.d.ts`.
- Every failed call is an `ApiError` (including offline: `code: "network"`,
  `status: 0`). Turn it into text with `errorMessageKeys` (`error_<code>`,
  then `error_status_<status>`, then `error_unknown`). Put validation errors
  on form fields with `fieldErrors`.
- Every mutation ends in feedback through `notify` (`src/lib/notify`):
  success and failure, with translated text that says what happened and,
  for failures, what to do.
- **Components**:
  - Build on Radix Primitives (`radix-ui`) and reuse `components/ui`
    before writing new components. Icons come from `lucide-react`. Merge
    classes with `cn()` (`src/lib/cn.ts`), so a `className` from outside
    overrides defaults cleanly.
  - Form controls go inside `<Field label hint error required>`, which
    wires the label, description and `aria-invalid` automatically. Errors
    always show an icon and text, never color alone.
  - Every component gets a `.stories.tsx` (all states, light and dark) and a
    `.test.tsx`.
  - Accessibility is required: keyboard, focus, labels, contrast. Storybook's
    a11y checks must pass.
- **Style guide**:
  - mobile-first
  - rounded 1px borders, large type and padding, playful rather than SaaS
  - a strict spacing grid
  - **no cards within cards**: a box means priority
  - one clear primary action per screen
  - minimal navigation depth
- Use the theme tokens only (`src/styles/theme.css`). Prefer the semantic
  colors (`bg-surface`, `text-fg-muted`, `bg-accent text-on-accent`,
  `border-border-control`…) over raw scale steps. Tailwind's default palette
  is disabled. Don't use raw hex colors or arbitrary values unless there's
  a written reason. If you add a color pairing, add it to the contrast test
  in `theme.test.ts`.

## Documentation style (literate programming)

Code explains itself in comments:
- Module docs (`//!`, or a file-top TSDoc block) say what the module is
  responsible for and why it exists.
- Public items get doc comments explaining intent, invariants and non-obvious
  decisions.
- Comments explain *why*, not *what*.
- Update `docs/architecture.md` when a design decision changes.

## Testing

- Backend:
  - unit tests for pure logic (INCI parser, stats, visibility, expiry)
  - `#[sqlx::test]` integration tests for every endpoint's logic and for
    cross-domain flows
- Frontend:
  - Vitest + Testing Library for components and hooks
  - Storybook interaction tests
  - Playwright e2e for user journeys
- Test real logic and meaningful failure paths, not every error branch. There
  is no hard coverage threshold.

## Git workflow

- Each issue gets a feature branch off `main`, named
  `<type>/<issue#>-<slug>`, e.g. `feat/12-barcode-scan`. Never commit directly
  to `main`.
- Commits are **atomic** and use **Conventional Commits**
  (`feat(products): …`, `fix(usage): …`, `docs: …`, `test: …`, `chore: …`).
  The body explains *why*.
- The PR description explains **what the feature is** and links the issue
  (`Closes #n`). The commits tell how it got there.
- PRs are **merged with a merge commit**: no squash, no rebase-merge.
  fmt, clippy, lint and tests must pass first.
- `main` is protected:
  - changes land only through PRs
  - the `backend`, `frontend`, `e2e`, `secrets` and `workflows` CI checks must pass
    on a branch that is up to date with `main`
  - force-pushes and deletion are blocked
  - squash and rebase merging are disabled in the repo settings
  - if you rename a CI job, update the required checks too
- The owner reviews every PR before it's merged. Claude may merge PRs and
  publish releases only after the owner says they've reviewed it. Use the
  PR template in `.github/pull_request_template.md`.
- Releases are GitHub Releases tagged `vX.Y.Z` (semver), and they deploy to
  production. Work is organized with milestones; future work goes into issues.
- Only commit, push or open PRs when asked to.
