# Rudd — Development plan

This plan is organized into GitHub **milestones**. Each bullet under a
milestone is meant to become one **GitHub issue**, and each issue is done on
one feature branch with one PR (unless it says otherwise). Items marked
*(story)* are user-facing features. The rest is infrastructure.

Every issue is "done" only when all of these hold:
- the code is documented in a literate style (module, type and function docs
  explain *what* and *why*)
- backend routes have full `utoipa` docs and `api/openapi.json` is regenerated
- every user-visible string exists in both `en.json` and `fi.json`
- new components have a story and tests, and touched journeys have
  integration and e2e coverage
- CI is green: fmt, clippy, lint, typecheck, tests

Architecture reference: [`architecture.md`](architecture.md).

---

## Milestone 0 — Foundations (`v0.0.x`)

The goal is an empty but fully wired app that can be deployed, where every
later feature is "just add a domain".

**Repo and tooling**
1. Monorepo scaffold: `backend/` Cargo workspace, `frontend/` pnpm project,
   `justfile`, `compose.yaml` (postgres, MinIO, mailpit), `.editorconfig`,
   `rust-toolchain.toml`, `.nvmrc`, README dev setup.
2. CI workflow: rustfmt, clippy `-D warnings`, `cargo test` against a postgres
   service; eslint, prettier, `tsc`, vitest, storybook tests, playwright; the
   OpenAPI-freshness check; the i18n key-parity check.
3. GitHub conventions: PR template, issue templates (feature, bug), labels
   (`domain:*`, `type:*`, `area:frontend|backend|infra`), branch protection on
   `main` with required checks and merge commits only.

**Backend skeleton**
4. axum app: typed config, tracing, request IDs, CORS, compression, timeouts,
   graceful shutdown, `/healthz` and `/readyz`.
5. Core modules: `AppError` → JSON error codes, pagination (keyset cursor),
   UUIDv7 IDs, and a test harness (`#[sqlx::test]` + router oneshot helpers +
   fixtures).
6. OpenAPI: utoipa-axum router composition, Swagger UI at `/docs`,
   `just openapi` export to `api/openapi.json`.
7. Storage service: S3 client (MinIO in dev, Scaleway in prod) and the image
   processing pipeline (orientation, resize, metadata stripping) with tests.

**Frontend skeleton**
8. Vite + React + TS strict, TanStack Router (file-based), Query, DB, Form,
   Table, and the ESLint rules including `jsx-no-literals`.
9. API client: `openapi-typescript` generation (`just api-types`) plus an
   `openapi-fetch` client with credentials, error-code mapping and a
   `notify()` toast helper.
10. Local-first base: TanStack DB collection factory, IndexedDB persistence,
    hydration on load, wipe on logout. A spike to confirm the current
    TanStack DB persistence API.
11. i18n: Paraglide (en, fi), language detection and switching, `Intl`
    formatting helpers (date, relative time, currency, number), and the key
    parity script.
12. Theme: Tailwind v4 tokens from the Radix custom palettes (light, and dark
    with a tan accent checked against WCAG AA), type scale, spacing grid,
    radius and border tokens, and a theme switch (system/light/dark) with no
    flash.
13. Storybook setup (Vitest addon, a11y addon, theme and locale toolbar),
    Playwright setup with a compose-backed fixture.
14. PWA: manifest, icons, service worker with offline app shell, install
    prompt.
15. Design-system base components *(each with story + test)*: Button,
    IconButton, Input, TextArea, Field (label, hint, error), Select,
    Combobox, Checkbox, Switch, Dialog, Sheet, Popover, Tabs, Toast, Chip,
    Avatar, Rating (half stars), ListRow, EmptyState, Skeleton.
16. App shell: top unified search bar (UI only), bottom navigation with the
    primary Add action, and route placeholders.

**Deployment**
17. Scaleway infrastructure as Terraform in `infra/` (remote state in a
    versioned Object Storage bucket): buckets (site and images), Edge
    Services, container registry, serverless container, database, TEM.
    Documented in `docs/deployment.md`.
18. Release workflow: on GitHub Release `vX.Y.Z`, build the image, run
    migrations, deploy the container, sync the frontend.

---

## Milestone 1 — Cabinet (`v0.1.0`)

The goal: I can sign up, find or add my products, keep track of my units, and
log uses.

**Accounts**
1. *(story)* Register with email and password, email verification, login,
   logout. Sessions in a table and httpOnly cookie, `credentials` table ready
   for OTP and OAuth, rate limiting.
2. *(story)* Password reset by email.
3. *(story)* Session list and "log out other devices".
4. *(story)* Settings: display name, avatar, language, timezone, currency,
   theme, default visibility.

**Catalog**
5. Taxonomy: seed categories and product types, read endpoints, translated
   labels.
6. Ingredients domain: `ingredients` and `aliases`, the INCI parser (heavily
   unit tested), and an ingredient search endpoint.
7. Brands domain: CRUD, versioning, revisions.
8. Revisions domain: generic snapshot history, list and diff, revert.
9. *(story)* Products and variants: CRUD, categories and types tags, INCI per
   variant (paste to parse, copy from a sibling), images, optimistic
   concurrency with the overwrite dialog.
10. *(story)* Product page: catalog info, variants, INCI chips (tap an
    ingredient to search), history view with revert.
11. *(story)* Barcode scanning: `BarcodeDetector` with the zxing-wasm
    fallback, then EAN lookup in our catalog, then OBF.
12. *(story)* Open Beauty Facts lookup and one-tap import, with attribution
    and a link.

**Collection and usage**
13. *(story)* Collection items and units: add a unit from a product page or
    search result in ≤ 2 taps; acquired date, price (in the user's currency),
    opened date, expiry (date or months after opening), private rating and
    notes; the active unit.
14. *(story)* Cabinet view: list and grid with sort and filter (category,
    type, brand, expiring, running low, finished), search within the cabinet.
15. *(story)* Usage entries: "Used today" from a list row or the product
    page, an optional comment prompt, undo; creates the daily look
    automatically.
16. *(story)* Run out: mark a unit finished, activate the next one, optionally
    ask "buy again?" (stored as a flag for a future wishlist).
17. Usage stats: product averages, user factor, estimates with sample-size
    thresholds; "running low" and "expiring soon" indicators in the cabinet.
18. *(story)* Diary (minimal): a list of days with that day's usages (daily
    looks).

**Search**
19. *(story)* Unified search v1: server endpoint (products, brands,
    ingredients with include/exclude) merged with local cabinet results;
    filter chips.

**Account**
20. *(story)* GDPR data export and account deletion.

**Quality**
21. E2E journeys: register → scan or search → import or add → add unit → use
    → run out → see the estimate.

---

## Milestone 2 — Looks and routines (`v0.2.0`)

1. *(story)* Custom looks: create from selected products, edit, name, notes.
2. *(story)* Routines: create and edit ordered routines, "Use routine today"
   (creates usages through the active units, reports skipped items).
3. *(story)* Use a custom look on a day, with "used as part of …" shown on
   usage entries and on the daily look.
4. *(story)* Diary v2: a calendar or week view, day detail with its looks,
   usages and photos, "what did I use on Monday" through search.
5. Photos domain: private upload pipeline, presigned URLs.
6. *(story)* Photos: add a photo to a day, link it to an existing look, or
   "make a look from these products"; captions.
7. *(story)* Comments on your own usage entries and photos (backend comments
   domain, ready for friends).
8. *(story)* Product page: "your history with this product" (usage timeline,
   looks and photos it appears in).
9. Search v2: looks, routines and photos in unified search.

---

## Milestone 3 — Social (`v0.3.0`)

1. Visibility enforcement audit: every read path goes through the visibility
   module, with integration tests for public/friends/private × owner/friend/
   stranger/blocked.
2. *(story)* Per-entry visibility controls in the UI (defaults inherit).
3. *(story)* Public profiles: profile page, the visible cabinet, looks and
   photos.
4. *(story)* Friends: search people, send, accept, decline and remove
   requests, friends list.
5. *(story)* Blocking and reporting (reports stored, minimal admin endpoint
   to list and resolve).
6. *(story)* Reviews: 1–5 half-star rating, optional text, one per product,
   shown on the product page with the aggregate rating.
7. *(story)* Review helpfulness votes (only on reviews with text, not your
   own).
8. *(story)* Comments by friends on looks and photos.
9. *(story)* Product discussion page (wiki talk page).
10. *(story)* Friends feed (optional, see open questions): recent public and
    friends looks and photos.
11. Search v3: people search, friends' public content.

---

## Backlog (future milestones)

- PWA push notifications (friend requests, comments, running low, expiring)
- OTP / magic-link login, OAuth (Google, Apple)
- Moderation tooling for catalog vandalism and reports
- Wishlist / "buy again" list
- Offline write queue (option *c* from the planning discussion)
- Staging environment
- Public ODbL catalog dump (periodic export of brands, products, variants and
  ingredients)
- More languages

---

## Resolved decisions

- **Domains**: frontend `rudd.jssa.fi`, API `api.rudd.jssa.fi`. Both are
  configurable.
- **Database**: Scaleway Serverless SQL Database. `pg_trgm` and `citext` are
  supported.
- **Catalog licence**: catalog data is published under ODbL, which keeps us
  compatible with importing from Open Beauty Facts. The code is AGPL-3.0.
- **Infrastructure**: Terraform in `infra/`, with remote state in Scaleway
  Object Storage. Scaleway credentials live in the git-ignored `.env.prod`
  (the template is `.env.prod.example`).

## Open questions

These have reasonable defaults already written into the architecture. Confirm
or change them when convenient.

1. **Email verification**: is it required before using the app, or only
   before wiki edits and reviews? *(Default: the app is usable right away;
   editing shared data needs a verified email.)*
2. **Anonymous statistics**: may a private user's finished units count toward
   anonymous product averages (shown only with n ≥ 5)? *(Default: yes.)*
3. **Dev S3**: is MinIO acceptable for local development (licensing changes
   upstream), or should we use an alternative such as Garage? *(Default:
   MinIO.)*
4. **Feed**: do we want a friends activity feed in v0.3, or only profile
   pages?
5. **Account deletion and wiki edits**: keep revisions anonymized as "deleted
   user"? *(Default: yes.)*
