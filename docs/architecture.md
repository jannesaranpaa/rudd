# Rudd — Architecture

This document describes *how* Rudd is built. The product vision lives in
[`plan.md`](../plan.md); the milestone plan lives in
[`development-plan.md`](development-plan.md). When the code and this document
disagree, fix one of them in the same PR.

---

## 1. System overview

```
                ┌──────────────────────────────┐
  browser/PWA   │  frontend (static, Vite)      │  Scaleway Object Storage
  ───────────►  │  React + TanStack + Tailwind  │  bucket website + Edge Services (CDN, TLS)
                └──────────────┬───────────────┘
                               │ fetch (credentials: include), JSON over HTTPS
                               ▼
                ┌──────────────────────────────┐
                │  backend (Rust, axum)         │  Scaleway Serverless Container
                │  /api/v1/*, /docs, /openapi   │
                └───────┬──────────────┬───────┘
                        │ sqlx         │ S3 API
                        ▼              ▼
                 PostgreSQL       Object Storage (images)
                 (Scaleway)       (Scaleway S3)
                        ▲
                        │ server-side proxy (lookup / import)
                 Open Beauty Facts API
```

- **Frontend**: a static SPA, installable as a PWA. It keeps its data in
  TanStack DB collections that are persisted to IndexedDB, so the app opens
  instantly and works from cache while it syncs.
- **Backend**: one stateless axum service. It owns every write, enforces
  privacy, and is the only thing that talks to Postgres, S3 and Open Beauty
  Facts.
- **Domains**: the frontend is served from `rudd.jssa.fi` and the API from
  `api.rudd.jssa.fi`. They are the *same site* (registrable domain `jssa.fi`),
  so `SameSite=Lax` session cookies work with CORS `credentials: include`. The
  session cookie is host-only on `api.rudd.jssa.fi`, and CORS allows exactly
  `https://rudd.jssa.fi`. Both origins are config values, so moving to a
  dedicated domain later is a config change.

## 2. Repository layout

```
/
├── CLAUDE.md               Conventions for contributors (human and AI)
├── plan.md                 Product vision
├── docs/                   Architecture, development plan, ADRs
├── justfile                Task runner: every dev command goes through `just`
├── compose.yaml            Dev services: postgres, S3 (RustFS), mailpit
├── api/openapi.json        Generated OpenAPI spec (committed, checked in CI)
├── backend/                Cargo workspace
│   ├── Cargo.toml
│   ├── migrations/         sqlx migrations (timestamped, forward-only)
│   ├── .sqlx/              sqlx offline query metadata (committed)
│   ├── src/
│   │   ├── main.rs         Binary: config → pool → router → serve
│   │   ├── lib.rs          Builds the router (shared by main and tests)
│   │   ├── core/           Cross-cutting: config, db, error, auth extractor,
│   │   │                   visibility, pagination, storage, openapi
│   │   └── domains/<name>/ One folder per domain (see §4)
│   └── tests/              Integration tests (one file per domain + flows)
├── frontend/
│   ├── project.inlang/     Paraglide config
│   ├── messages/{en,fi}.json
│   ├── src/
│   │   ├── routes/         TanStack Router file-based routes
│   │   ├── features/<domain>/  Collections, hooks, domain components
│   │   ├── components/ui/  Design-system components (+ .stories, .test)
│   │   ├── lib/api/        Generated `schema.d.ts` + openapi-fetch client
│   │   ├── lib/db/         Collection setup + IndexedDB persistence
│   │   ├── lib/i18n/       Paraglide runtime helpers, Intl formatters
│   │   └── styles/         Tailwind theme tokens
│   ├── e2e/                Playwright tests
│   └── .storybook/
└── .github/workflows/      CI, release, deploy
```

## 3. Backend

### 3.1 Stack

| Concern            | Choice |
|--------------------|--------|
| Language           | Rust, edition 2024, stable toolchain pinned in `rust-toolchain.toml` |
| HTTP               | axum 0.8 + tower / tower-http (CORS, tracing, compression, request id, timeouts) |
| Database           | sqlx (Postgres) using `query!` / `query_as!` compile-time checked macros; offline metadata in `.sqlx/` |
| OpenAPI            | utoipa + utoipa-axum (`OpenApiRouter`) + utoipa-swagger-ui at `/docs` |
| Passwords          | argon2 (argon2id) |
| S3                 | aws-sdk-s3 with Scaleway endpoint |
| Images             | `image` crate: decode, apply EXIF orientation, resize, re-encode (this strips all metadata) |
| Email              | lettre over SMTP (Scaleway Transactional Email in prod, mailpit in dev) |
| Rate limiting      | tower_governor on auth endpoints |
| Config             | environment variables, parsed once into a typed `Config` |
| Observability      | tracing + tracing-subscriber with JSON output in prod |
| Validation         | `validator` derive on request DTOs, plus domain checks in services |

### 3.2 Domain modules

Each domain is a folder under `backend/src/domains/` that owns one piece of the
app, usually one or two tables.

```
domains/products/
├── mod.rs        Module docs (what the domain is and why), re-exports, `router()`
├── model.rs      Row structs and domain types
├── dto.rs        Request and response types (serde + utoipa::ToSchema)
├── repo.rs       All SQL for this domain. Nothing else touches these tables directly.
├── service.rs    Business logic that combines repo calls, transactions, rules
└── routes.rs     Handlers with `#[utoipa::path]` docs
```

Rules:
- Every domain exposes **basic CRUD** plus any specific routes it needs.
- One domain may call another domain's `service` functions. It never uses
  another domain's `repo`. This keeps each domain's SQL in one place.
- Handlers stay thin: extract → validate → call service → map to DTO.
- Public and owner DTOs are **separate types**. For example,
  `UnitOwnerDto` has the price and `UnitPublicDto` does not. This way a private
  field can't leak by accident.

### 3.3 Domain list

| Domain        | Tables (main) | Notes |
|---------------|---------------|-------|
| `auth`        | `users`, `credentials`, `sessions`, `email_tokens` | Register, login, logout, sessions, email verification, password reset |
| `accounts`    | `profiles`, `user_settings` | Display name, avatar, locale, timezone, currency, theme, default visibility. GDPR export and deletion |
| `brands`      | `brands` | Wiki-editable, versioned |
| `taxonomy`    | `categories`, `product_types` | Seeded, read-only through the API. Labels are translation keys |
| `ingredients` | `ingredients`, `ingredient_aliases` | INCI normalization and parsing |
| `products`    | `products`, `variants`, `variant_ingredients`, `product_categories`, `product_types_link` | Wiki-style catalog with variants (shades). EAN lives on the variant |
| `revisions`   | `revisions` | Generic edit history and revert for brands and products |
| `discussions` | `discussion_posts` | Talk page per product (flat) |
| `media`       | `images` | Upload, process, store, signed URLs |
| `openbeauty`  | (none, cache table optional) | Open Beauty Facts lookup and import |
| `collection`  | `collection_items`, `units` | "I own this variant" plus physical units |
| `usage`       | `usage_entries` | Single uses, run-out, stats and estimates |
| `looks`       | `looks`, `look_items` | Daily auto-looks, custom looks, routines |
| `photos`      | `photos` | User photos linked to a look |
| `reviews`     | `reviews`, `review_votes` | Public product reviews and helpfulness votes |
| `comments`    | `comments` | Comments on looks, photos and usage entries |
| `social`      | `friendships`, `blocks`, `reports` | Friend requests, blocking, reporting |
| `search`      | (views and indexes) | Unified search endpoint |

### 3.4 Cross-cutting core

- **Errors**: `core::error::AppError` maps to an RFC 7807-style JSON body:
  ```json
  { "code": "products.version_conflict", "status": 409, "details": { "current": { … } } }
  ```
  The backend **never returns user-facing text**. `code` is a stable
  identifier. (Emails are the one exception: an email has no frontend to
  translate it, so `core::mail` callers write it in the user's language.) The frontend maps it to the translation key `error_<code>` and
  falls back to a generic message per status. Validation errors list field
  paths with their codes.
- **Auth extractor**: `CurrentUser` (required) and `MaybeUser` (optional).
  These are the only way a handler learns who is calling.
- **Visibility** (§6.2): one module that provides both the Rust check
  `can_view(viewer, owner, visibility)` and the SQL fragment used in list
  queries, so the rule is written in exactly one place.
- **Pagination**: keyset (cursor) pagination with an opaque `cursor`, `limit`
  ≤ 100, and responses shaped `{ items, nextCursor }`.
- **IDs and time**: UUIDv7 primary keys (sortable). All instants are
  `timestamptz` in UTC. "Calendar days" from the user's point of view are
  stored as `date` values that the client computed in the user's timezone
  (§6.4).
- **JSON**: `camelCase` on the wire (`#[serde(rename_all = "camelCase")]`).

### 3.5 API conventions

- Base path is `/api/v1`. The spec is at `/openapi.json` and Swagger UI at
  `/docs`.
- Every route has a `#[utoipa::path]` with a summary, a description, every
  response status, and examples where they help. Tags group routes by domain.
- Optimistic concurrency on wiki entities: each response carries `version`.
  `PATCH` must send `expectedVersion`. If it doesn't match, the response is
  `409 products.version_conflict` with the current state in `details`. To
  overwrite, the client re-sends with `force: true`. The server records the
  overwrite in the revision and the last write wins.
- Mutations return the full updated resource, so the client can reconcile its
  optimistic state without a second fetch.
- A `just openapi` command exports the spec to `api/openapi.json`. CI fails if
  the committed file is stale.

### 3.6 Authentication

The design keeps the user separate from how they prove who they are, so OTP
and OAuth can be added later as new credential kinds without touching
`users` or `sessions`.

- `users(id, email citext unique, email_verified_at, created_at, deleted_at, is_admin)`
- `credentials(id, user_id, kind enum('password'|'otp'|'oauth'), provider, subject, secret_hash, created_at, last_used_at)`.
  Version 1 only implements `password`.
- `sessions(id, user_id, token_hash, created_at, last_seen_at, expires_at, user_agent, ip)`:
  - The token is 32 random bytes. Only its SHA-256 hash is stored.
  - The cookie is `rudd_session`: `HttpOnly; Secure; SameSite=Lax; Path=/`, on the API host.
    The app (`rudd.jssa.fi`) and the API (`api.rudd.jssa.fi`) are the same
    site, so `Lax` still sends it on the app's requests.
  - Expiry slides: 30 days, refreshed on use at most once per hour. The
    browser keeps the cookie for 400 days (the most browsers allow), and the
    server decides when the session ends, so the cookie needn't be resent on
    every request.
- `email_tokens(id, user_id, purpose enum('verify'|'reset'), token_hash, expires_at, used_at)`.
  Verification links work once, for 24 hours. A new one voids the old ones.
- Passwords: argon2id at the library's default (OWASP) cost, at least 10
  characters, no composition rules.
- **Verification**: an account can't sign in until its address is
  verified. The link in the email verifies it **and signs in**, so there's
  no extra step. Registering an unverified address again replaces its
  password and voids older links, so whoever registered your address first
  can't keep a password you don't know.
- **No account enumeration**: register and "resend the link" answer the
  same for any address. The owner of an already registered address gets an
  email saying so instead. Login answers `auth.invalid_credentials` for an
  unknown address too, after the same password-hashing time. Only the right
  password reveals `auth.email_not_verified`.
- CSRF: `SameSite=Lax`, plus tower-http's `CsrfLayer` on every non-GET
  request: the browser's `Sec-Fetch-Site`, with the frontend's origin as
  the one trusted `Origin` (`403 cross_origin_request` otherwise).
- Login, register and both verification endpoints are rate-limited per
  client IP: a burst of 5, then one per 12 seconds, answered with
  `429 too_many_requests` and `Retry-After`. Behind Scaleway's proxy the
  client IP is the **last** `X-Forwarded-For` entry, the one the proxy
  adds. The counters live in memory, which is enough while the API runs as
  one container.
- Users can list their sessions and revoke them ("log out other devices", #21).

### 3.7 Images

Images are uploaded **through the API** as multipart. `core::imaging`
processes each upload:

1. It checks the size (≤ 15 MB).
2. It sniffs the format from the bytes (JPEG, PNG, WebP or GIF).
3. It decodes with dimension and memory limits, as a guard against
   decompression bombs.
4. It applies EXIF orientation to the pixels.
5. It re-encodes a `thumb` (≤ 400 px) and a `display` (≤ 1600 px) version.

Re-encoding drops **all** metadata, including EXIF and GPS. Opaque images
become JPEG, and images with transparency become PNG. **Originals are never
stored**, because keeping them would keep the metadata.

- **Catalog images** (products, brands) are stored under `catalog/`, which a
  bucket policy makes publicly readable. They're served through the CDN, with
  immutable caching.
- **User images** (photos, avatars) are stored under `user/`, which is
  private. The API returns presigned GET URLs that expire after 15 minutes,
  and only after the visibility check passes.
- `images(id, owner_id, area, format, width, height, thumb_width,
  thumb_height, created_at)` is owned by the `media` domain and referenced
  from products, variants, photos and profiles.
  - Storage keys are derived, not stored: `{area}/{id}/{thumb|display}.{ext}`.
  - Rows and files can't share a transaction. Files are written before the
    row, and the row is deleted before the files, so a failure can only
    leave an unreferenced file behind, never a broken row.

### 3.8 Open Beauty Facts

- The backend proxies OBF lookups by EAN (`/api/v2/product/{code}`) and by
  text search. It sends a generic `User-Agent: Rudd/<version> (+<repo url>)`.
- When a scan or search finds nothing in our catalog, the frontend shows the
  OBF results inline. One tap imports the product: a product, a variant with
  the EAN, the INCI list parsed (§6.6), brand matched or created, and the image
  copied into our storage.
- Imported entities store `source = 'open_beauty_facts'` and `source_ref`
  (the OBF code). The product page shows an attribution line and links to the
  OBF page.
- **Licensing**: OBF data is under ODbL and images under CC BY-SA. **Decision:**
  Rudd's catalog data (brands, products, variants, ingredients) is published
  under ODbL, and imported images keep their CC BY-SA attribution. Users'
  personal data (collections, usage, looks, photos) is not part of the catalog
  database and is not covered. The footer and the API docs state the catalog
  licence. A public catalog dump is a backlog item.

## 4. Data model

The full schema lives in `backend/migrations/`. This section covers the shape
and the reasoning behind it.

```mermaid
erDiagram
  users ||--o{ credentials : has
  users ||--o{ sessions : has
  users ||--|| profiles : has
  brands ||--o{ products : makes
  products ||--o{ variants : "has shades"
  variants ||--o{ variant_ingredients : "ordered INCI"
  ingredients ||--o{ variant_ingredients : ""
  ingredients ||--o{ ingredient_aliases : ""
  products }o--o{ categories : tagged
  products }o--o{ product_types : tagged
  users ||--o{ collection_items : owns
  variants ||--o{ collection_items : ""
  collection_items ||--o{ units : "physical items"
  units ||--o{ usage_entries : ""
  looks ||--o{ usage_entries : "daily look"
  looks ||--o{ look_items : ""
  variants ||--o{ look_items : ""
  looks ||--o{ photos : ""
  products ||--o{ reviews : ""
  reviews ||--o{ review_votes : ""
```

### 4.1 Catalog

- `brands(id, name, slug, description, image_id, version, source, source_ref, …)`
- `products(id, brand_id, name, description, image_id, version, source, source_ref, created_by, …)`
- `variants(id, product_id, name /* shade */, ean, pao_months, image_id, …)`.
  `ean` is unique when not null.
- `variant_ingredients(variant_id, position, ingredient_id)`. **INCI lives on
  the variant**, because shades differ in their colorants (CI numbers) and
  because OBF data is per EAN. When a user adds a variant, the UI offers to
  copy the list from a sibling variant.
- `categories(id, key)` holds the fixed set: skincare, makeup, lip, eye, face,
  lash, brow, skin, hair, scent, accessory, clothing.
- `product_types(id, key)` is a seeded list (§8). Products link to many
  categories and many types.
- Products, brands and variants are **wiki-editable by any signed-in user**.

### 4.2 Revisions (edit history)

`revisions(id, entity_type, entity_id, version, snapshot jsonb, author_id, summary, forced boolean, created_at)`

- Every successful edit of a brand or product aggregate (the product with its
  variants, INCI and tags) writes a revision holding the full snapshot after
  the edit. This happens in the same transaction and bumps `version`.
- History is a list of revisions. The UI computes diffs between snapshots on
  the client.
- A **revert** applies an older snapshot as a *new* revision, so history is
  never rewritten.

### 4.3 Collection

- `collection_items(id, user_id, variant_id, rating_half_stars smallint null /* 1–10 */, notes, visibility, created_at)`.
  This is "I have this product/shade" and holds the user's **private opinion**.
  It is unique per (user, variant).
- `units(id, collection_item_id, acquired_on, price_minor bigint, currency char(3), opened_on, expires_on, expiry_months, finished_on, is_active, notes, visibility)`.
  Each row is one physical container.
  - Expiry is either an explicit `expires_on` or `opened_on + expiry_months`.
    `expiry_months` defaults to the variant's `pao_months`.
  - **Active unit**: at most one unit per collection item is active. A partial
    unique index enforces this. If none is explicitly active, the oldest
    opened unit that isn't finished receives usages, and if nothing is opened,
    the oldest acquired one. The user can switch.
  - **Prices never appear in public or friends DTOs.**

### 4.4 Usage and looks

- `looks(id, user_id, kind enum('daily'|'custom'|'routine'), name, look_date date null, notes, visibility, …)`
  - `daily`: created automatically the first time a usage is recorded on a
    date. Unique per (user, look_date).
  - `custom`: an ad-hoc combination ("that party look").
  - `routine`: a reusable template ("evening skincare").
- `look_items(look_id, variant_id, position)` for custom looks and routines.
  These reference *variants*, not units, so a routine still works after a
  unit runs out and is replaced. Daily looks have no `look_items`: their
  contents come from their usage entries.
- `usage_entries(id, user_id, unit_id, daily_look_id, used_on date, used_at timestamptz, via_look_id null, comment, visibility)`
  - **Every usage belongs to a daily look** (`daily_look_id`).
  - Using a custom look or routine creates one usage entry per item, resolved
    to that variant's active unit, all with `via_look_id` set. That way "used
    as part of *Evening routine*" is kept and can be shown.
  - Items the user doesn't own, or has no unfinished unit of, are reported
    back so the UI can say "skipped 1 product you don't have".
- **Running out** sets `units.finished_on`. The next unit becomes active
  automatically.

### 4.5 Usage statistics

These definitions are implemented in `usage::stats`. The thresholds are
constants in config.

- `uses(u)` is the count of usage entries on unit `u`. Only **finished** units
  count toward statistics.
- `product_avg(p)` is the mean of `uses(u)` over finished units of product
  `p`, across all users. It is shown only when the sample is **n ≥ 5**. It is
  an anonymous aggregate (see open questions about private data).
- `user_factor(user)` is the mean of `uses(u) / product_avg(product(u))` over
  the user's finished units whose product has a valid average. It is shown
  only when the user has **≥ 3** such units, and is otherwise treated as 1.0.
- `estimate(user, p) = product_avg(p) × user_factor(user)`. The remaining
  uses on an active unit are `estimate − uses(active unit)`. A unit is
  **"running low"** when ≤ 15% of the estimate remains.
- "Expiring soon" means the effective expiry is within 30 days.

### 4.6 Photos, reviews, comments, social

- `photos(id, user_id, image_id, taken_on date, look_id null, caption, visibility)`.
  A photo links to one look. "Use this photo's products as a look" creates a
  custom look. "Link to an existing look" sets `look_id`.
- `reviews(id, user_id, product_id, rating_half_stars 1–10, body null, visibility, …)`.
  Unique per (user, product). This is separate from the private
  `collection_items.rating`.
- `review_votes(review_id, user_id, helpful boolean)`. Allowed only when the
  review has a body, and not on your own review.
- `comments(id, author_id, look_id | photo_id | usage_entry_id, body, created_at)`.
  Exactly one target is set (a check constraint enforces this). A viewer can
  see a comment if they can see its target.
- `discussion_posts(id, product_id, author_id, body, created_at)` is a flat
  talk page.
- `friendships(requester_id, addressee_id, status enum('pending'|'accepted'), …)`.
  Accepted friendships are treated as symmetric.
- `blocks(blocker_id, blocked_id)`. A block removes any friendship and hides
  each user's content from the other in every direction.
- `reports(id, reporter_id, target_type, target_id, reason, created_at, resolved_at)`.
  Reports are stored for now. Resolving them happens with the `users.is_admin`
  flag through a minimal endpoint, and a proper tool comes later.

## 5. Frontend

### 5.1 Stack

| Concern        | Choice |
|----------------|--------|
| Build          | Vite, TypeScript 6 (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), pnpm |
| Routing        | TanStack Router, file-based, typed search params |
| Server state   | TanStack Query + TanStack DB (query collections) |
| Persistence    | TanStack Query persister → IndexedDB (idb-keyval). TanStack DB's SQLite/OPFS persistence was evaluated and deferred until offline writes (see §5.2) |
| Forms          | TanStack Form + zod schemas |
| Tables/lists   | TanStack Table (collection and catalog lists, sorting and filtering) |
| API client     | `openapi-typescript` → `schema.d.ts`, `openapi-fetch` client |
| UI primitives  | Radix Primitives, wrapped in our own components |
| Styling        | Tailwind v4, theme tokens in CSS (`@theme`) |
| i18n           | Paraglide JS (en, fi) |
| PWA            | vite-plugin-pwa 2. Manifest and icons are generated from `public/logo.svg`. Workbox precaches the app shell, and catalog images are cache-first. Users' own photos are never cached. Updates wait for the user ("Reload" notification). The install prompt is captured, with iOS share-sheet instructions (`lib/pwa`) |
| Barcode        | native `BarcodeDetector`, with the zxing-wasm–based `barcode-detector` ponyfill as fallback |
| Toasts         | Radix Toast, wrapped in a `notify()` helper |
| Lint           | ESLint 10: typescript-eslint (strict, type-checked), @eslint-react, react-hooks, jsx-a11y-x (strict), plus our i18n rules. Prettier for formatting |
| Tests          | Vitest + Testing Library, Storybook (with the Vitest addon + a11y addon), Playwright |

### 5.2 Data flow (local-first)

```
component ── useLiveQuery(collection) ──► TanStack DB collection ◄── persisted to IndexedDB
    │                                            │
    └── collection.insert/update/delete ─────────┤ optimistic, applied instantly
                                                 ▼
                                   onInsert/onUpdate/onDelete handler
                                                 │ openapi-fetch
                                                 ▼
                                              backend
                       success → reconcile with server response + success toast
                       failure → automatic rollback + error toast (error code → message)
```

- **Collections**:
  - The user's own data is fully synced: collection items, units, usage,
    looks, photos, settings, friends.
  - Catalog entries are cached on demand: products, variants and brands the
    user has looked at or owns.
  - The taxonomy (categories, types) is loaded once.
- Components read **only** through live queries on collections, and write
  **only** through collection mutations or a small number of explicit actions
  (search, OBF import, image upload). Components never call `fetch` directly.
- **Persistence**: query collections are fed by TanStack Query, so persisting
  Query's cache is enough. `PersistQueryClientProvider` restores it from
  IndexedDB before queries run, and collections show the previous visit's
  rows immediately while they refetch (`lib/db/persistence.ts`).
  - Only queries marked `meta.persist` (every synced collection) are stored.
  - Entries expire after 7 days, and `CACHE_VERSION` invalidates them.
  - `wipeLocalData()` empties collections, memory and disk on logout.
  - TanStack DB's own SQLite-in-OPFS persistence was evaluated in #10 and
    not chosen. It adds wasm SQLite and multi-tab leader election, and it's
    a release candidate. It's the natural base for the offline write queue
    in the backlog.
- **Collections**: features declare server data with
  `createSyncedCollection({ id, fetchAll, getKey, create?, update?, remove? })`
  (`lib/db/collection.ts`). Writes apply immediately. The server's returned
  row then replaces the optimistic one, and a failed call is rolled back
  automatically by TanStack DB.
- **Feedback**: `withFeedback(tx, { success, onConflict })` reports every
  outcome: a success toast after the server confirms, or an error toast with
  the translated message and request id (`lib/db/feedback.ts`).
- **Version conflicts**: with `onConflict`, a `409 *.version_conflict` opens
  the conflict dialog instead of a toast (`lib/db/conflicts.ts`, with the
  dialog built alongside the product editor). It offers *Overwrite*, which
  re-sends with `force: true`, or *Keep theirs*.

### 5.3 Feedback rules

- Every interaction gives visual feedback within one frame: pressed state,
  optimistic change, or spinner only for things that can't be optimistic.
- Every mutation ends in a toast or inline text:
  - Success says what happened ("Added *Lip Tint* to your cabinet").
  - Failure says what went wrong and what to do ("Couldn't save. You're
    offline — we'll keep your change here, try again when you're connected").
- Error messages come from translation keys, never from server text.

### 5.4 Navigation (minimal depth)

- A persistent **unified search bar** at the top. It searches products,
  brands, ingredients, your cabinet, looks and people, with filter chips for
  scope, category, type and ingredient include/exclude.
  - Local results (own data) come from TanStack DB right away.
  - Catalog results come from the server and are merged in when they arrive.
- **Bottom navigation**: *Cabinet* · *Diary* (days, looks, photos, routines)
  · **Add** (primary: scan / search / create) · *Friends* · *Me*.
- **One product page** shows both the catalog info and your units, usage and
  actions for it. There's no separate "collection item page".
- Quick actions such as "Used today" or "Ran out" are available right from
  list rows (swipe or button). After an action, an optional comment prompt
  appears as a non-blocking toast action, not a modal.

### 5.5 Components and design system

- `components/ui/` holds reusable, accessible components built on Radix
  Primitives: Button, IconButton, Input, TextArea, Select, Combobox,
  TagInput, Dialog, Sheet, Popover, Tabs, Toast, Rating (half stars),
  Avatar, Chip, EmptyState, ListRow, and so on.
- Every component has:
  - `Component.tsx`, with a doc comment covering its purpose, a11y notes and usage
  - `Component.stories.tsx`, with all states, plus light and dark
  - `Component.test.tsx`
- Pages are composed from `ui` and `features/*` components and also get
  stories, with mocked data.
- **Style guide** (from `plan.md`):
  - rounded 1px borders, generous type and padding, playful rather than corporate
  - a strict 4px/8px spacing grid with a clear hierarchy
  - no cards within cards: boxes are for priority, not decoration
  - one obvious primary action per screen
- **Tokens** live in `frontend/src/styles/theme.css` (Tailwind v4 `@theme`).
  Tailwind's default palette, fonts, sizes and radii are switched off, so
  only Rudd's tokens exist.
  - **Colors**: 12-step accent and gray scales generated with the Radix
    custom tool from the plan's inputs. Light uses accent `#603D29` on
    `#F9EDE6`. In dark mode, on `#181716`, the generator lightens the
    accent to tan `#d29573`.
  - Components use **semantic tokens**: `bg`, `surface`, `fg`, `fg-muted`,
    `border`, `border-control`, `accent`, `on-accent`, `accent-fg`,
    `accent-subtle`, `on-accent-subtle` and `focus`.
  - Contrast is enforced by `theme.test.ts`. Text is AA or better.
    `on-accent` is dark on the tan accent, because white would be 2.5:1.
    Control borders are at least 3:1.
  - **Type**: Raleway for text and UI, and Playfair Display for headings.
    Both are self-hosted variable fonts (Fontsource, OFL), never loaded
    from Google's CDN, which would send visitors' IPs to Google. They're
    split by unicode-range (Latin is about 88 KB for both), with lining
    numerals on, since Raleway's default old-style digits look uneven in
    prices and dates. The scale is large and mobile-first (body 17 px,
    titles 30 px).
  - **Spacing**: a 4 px base unit, with layout in multiples of 8 px.
  - **Radii**: 8 to 28 px plus `full`.
  - **Shadows**: none by default (`shadow-overlay` for dialogs only).
- **Theme**: light, dark or system (the default), stored per device in
  localStorage (`lib/theme`). An inline script in `index.html` applies it
  before first paint, so there is no flash, and a test runs that exact
  script against the TypeScript logic. `<meta name="theme-color">` follows
  the theme. Syncing the preference to account settings comes with #22.

### 5.6 i18n and localization

- Paraglide 3 messages live in `frontend/messages/en.json` and `fi.json`.
  **Every key exists in both files**. `pnpm i18n:check`
  (`frontend/scripts/check-messages.ts`, run in CI) also fails on empty
  messages, keys that aren't snake_case, and `{placeholders}` that differ
  between the languages.
- Messages compile into typed functions in `src/paraglide/`. That output is
  generated and gitignored, and it's produced by the Vite plugin and by
  `pnpm install` (`prepare`). The inlang message-format plugin is loaded
  from `node_modules` (pinned in the lockfile), not from a CDN.
- No user-visible literal appears in components. `frontend/eslint.i18n.js`
  enforces this with `no-restricted-syntax` rules. It flags JSX text, string
  children, and literals in text attributes (`alt`, `aria-label`, `title`,
  `placeholder`, `label`…), allows punctuation and `alt=""`, and has its own
  tests.
- Language comes from the user's saved choice (localStorage, written by
  `changeLocale`), then the browser's preferred languages, then English.
  Changing the language reloads the page, which is instant thanks to the
  persisted cache. `<html lang>` always follows the locale, for screen
  readers.
- API errors become messages through `translateError`. It tries
  `error_<code>`, then `error_status_<status>`, then `error_unknown`, and
  adds a "Reference: <request id>" line for server errors. Field errors use
  `validation_<code>`, falling back to `validation_invalid`.
- All dates, numbers, currencies and relative times are formatted through
  `Intl` wrappers in `lib/i18n/format.ts`.
  - Calendar days (`YYYY-MM-DD`) are computed and parsed in the device's
    local time (`todayIso`, `parseIsoDate`), never as UTC midnight.
  - Money is integer minor units (`formatMoney(1250, "EUR")`).
  - The user's time zone is also stored in settings for server-side needs.
- User-generated content is never translated.

## 6. Cross-cutting rules

### 6.1 Ownership
Every user-owned row has `user_id`. Every repo function for user data takes
the `CurrentUser` and filters by owner, unless it explicitly goes through
visibility (§6.2).

### 6.2 Visibility
- `visibility` is an enum `('public','friends','private')`. It is **nullable**
  on entities, where `NULL` means "use my default", and profiles hold
  `default_visibility`. Changing the default therefore changes every entry
  that hasn't been overridden.
- The effective visibility is `COALESCE(entity.visibility, owner.default_visibility)`.
- A viewer can see an entity if:
  - they are the owner, **or**
  - effective = public, and there is no block in either direction, **or**
  - effective = friends, the two are accepted friends, and there is no block.
- Child entities can't be more visible than their parent. For example, a unit
  in a private collection item is private. The rule is applied in the
  visibility module, not ad hoc.
- Reviews and comments are shown with the author's profile only if the
  profile is visible to the viewer. Otherwise they show as "a Rudd user".
- Visibility columns exist **from the first migration**, even before social
  features ship. That way there is never a backfill, and the rules are tested
  from the start.

### 6.3 GDPR
- **Export**: `GET /api/v1/account/export` returns a zip with JSON of all the
  user's data and their photos (display size; originals are never stored).
- **Deletion**:
  - Hard-deletes the user's own data: collection, usage, looks, photos (and S3
    objects), comments, reviews, friendships and sessions.
  - Wiki revisions are kept for catalog integrity, with `author_id` set to
    NULL, so they show as "deleted user".
  - The `users` row is anonymized and then removed.

### 6.4 Dates and time zones
- `used_on`, `look_date` and `taken_on` are local **dates** sent by the
  client, computed with `Intl` in the user's current timezone.
- Instants (`used_at`, `created_at`) are UTC.

### 6.5 Search
- In Postgres, `pg_trgm` GIN indexes cover names (products, brands,
  ingredients and aliases), and `tsvector` covers descriptions.
- `GET /api/v1/search?q=&scope=…&category=…&type=…&withIngredient=…&withoutIngredient=…`
  returns grouped results.
- The ingredient "without" filter uses `NOT EXISTS` over `variant_ingredients`.

### 6.6 INCI parsing
1. Split the pasted text on commas and semicolons at parenthesis depth 0.
2. Trim, collapse whitespace and drop trailing periods.
3. Strip common prefixes like "Ingredients:".
4. Normalize to upper case for matching.
5. Look up each entry in `ingredients` or `ingredient_aliases` (case- and
   accent-insensitive). If there's no match, create a new ingredient.
6. Keep the original order as `position`. Handle the "May contain / +/-"
   section as a flag on its entries.

The parser is a pure function with extensive unit tests.

## 7. Testing strategy

| Layer | Tooling | What |
|-------|---------|------|
| Backend unit | `cargo test` | Pure logic: INCI parser, stats math, visibility rules, expiry |
| Backend integration | `#[sqlx::test]` (fresh DB per test) + router via `tower::ServiceExt::oneshot` | Each domain's endpoints and cross-domain flows (e.g. using a routine creates usages in the daily look; a block hides content). Happy paths plus meaningful failure logic, not every error branch |
| Frontend unit/component | Vitest + Testing Library | Components, hooks, collection handlers (with a mocked API) |
| Stories | Storybook 11 + `@storybook/addon-vitest` (real Chromium) + a11y addon | Every story is a test: rendered, its play function run, axe accessibility enforced (`a11y.test: "error"`). Two Vitest projects run every story in light + English and dark + Finnish |
| E2E | Playwright: API on :8081 with its own `rudd_e2e` database, plus a production build of the app on :4173, on mobile (Pixel 7) and desktop | Smoke now (theme before first paint, language, cross-origin API calls with cookies). Later: key journeys, e.g. register → scan/search → import/add → add unit → use → run out; looks/routines; friends and visibility |

There is no hard coverage threshold. Coverage is reported in CI.

## 8. Seed data: product types

The seed migration inserts the categories from §4.1 and these product types.
Labels are translation keys `product_type_<key>`.

- **Face**: primer, foundation, tinted-moisturizer, bb-cream, cc-cream, skin-tint, concealer, color-corrector, powder, setting-powder, pressed-powder, loose-powder, blush, bronzer, contour, highlighter, setting-spray, face-palette
- **Eye**: eyeshadow, eyeshadow-palette, eyeliner, kohl, gel-liner, liquid-liner, mascara, lash-primer, eye-primer, false-lashes, lash-glue, lash-serum
- **Brow**: brow-pencil, brow-gel, brow-pomade, brow-powder
- **Lip**: lipstick, liquid-lipstick, lip-gloss, lip-oil, lip-tint, lip-liner, lip-balm, lip-mask, lip-scrub
- **Skincare**: cleanser, oil-cleanser, micellar-water, makeup-remover, toner, essence, serum, ampoule, moisturizer, gel-cream, face-oil, eye-cream, sunscreen, exfoliant, face-mask, sheet-mask, spot-treatment, mist, retinoid
- **Body / hair / scent**: body-lotion, body-oil, hand-cream, shampoo, conditioner, hair-mask, hair-oil, styling-product, perfume, body-mist
- **Nails**: nail-polish, base-coat, top-coat, nail-care
- **Accessory**: brush, sponge, eyelash-curler, sharpener, tweezers, mirror, bag
- **Other**: other

## 9. Deployment (Scaleway)

| Piece | Service |
|-------|---------|
| Frontend | Object Storage bucket website, fronted by Edge Services (custom domain, TLS, cache). The SPA fallback serves `index.html` |
| Backend | Serverless Container from Scaleway Container Registry. `min-scale` 0 at first (accepting cold starts), 1 later |
| Database | Scaleway Serverless SQL Database (Postgres; `pg_trgm` and `citext` supported). Keep the sqlx pool small and tolerate cold-start reconnects |
| Domains | `rudd.jssa.fi` (frontend), `api.rudd.jssa.fi` (API), `images.rudd.jssa.fi` (public catalog images via CDN). DNS for `jssa.fi` is at Cloudflare, so records are added by hand from `terraform output dns_records` |
| Images | Object Storage bucket, with public prefix `catalog/` and private prefix `user/` |
| Email | Scaleway Transactional Email (SMTP), sending from `mail.rudd.jssa.fi` (the app's own name is a CNAME, which can't also carry SPF/DKIM) |
| Secrets | Serverless Container secrets (DB URL, S3 keys, SMTP, session pepper). The API uses its own least-privilege IAM application (`rudd-api`), and releases use `rudd-ci` |

- **Infrastructure as code**: every Scaleway resource is declared in `infra/`
  with Terraform (HCL kept compatible with OpenTofu) and the Scaleway
  provider. Nothing is created by hand in the console.
  - State lives in a private, versioned Scaleway Object Storage bucket
    through the S3 backend. That bucket is the only resource bootstrapped
    manually. State can contain secrets, so it never lives in git.
  - Credentials come from the environment (`SCW_*`). Locally they come from
    the git-ignored `.env.prod`, and in CI from GitHub Actions secrets.
  - `terraform plan` runs on PRs that touch `infra/`. `apply` is run
    deliberately by the owner, or by a protected workflow.
  - App secrets (DB password, SMTP, session pepper) are Terraform outputs or
    variables, injected as Serverless Container secrets.
- **Migrations** are embedded in the binary and run as a separate step in the deploy workflow (`rudd migrate`)
  before the new container revision goes live. They are always backwards
  compatible with the previous release.
- **Release flow** (`.github/workflows/release.yml`, runbook in
  `docs/deployment.md` §5):
  1. A merge to `main` runs CI.
  2. Publishing a GitHub Release `vX.Y.Z` builds the container image and the
     frontend bundle.
  3. The workflow runs migrations with the new image, deploys the
     container and waits for `/readyz`. Only then does it sync the frontend
     to the bucket and purge the CDN, so the web app is never newer than
     the API it calls.
  - Terraform owns the container's settings, and the release owns its
    image (Terraform ignores the image after creating the container).
  - Migrations run as `rudd-ci`, which may change the schema. The API's own
    `rudd-api` identity can only read and write data.
- **Deep links** answer 200 because every page of the app is stored in
  the bucket as its own copy of `index.html`. Neither the bucket nor Edge
  Services can rewrite paths, and the bucket's fallback to `index.html` is
  an error document, which comes with status 404. This only works for
  routes without parameters, so the build refuses a `$param` route
  (`frontend/scripts/app-paths.ts`). Identify things with search
  parameters (`/product?id=…`), or decide on other hosting for the HTML
  before adding one.
