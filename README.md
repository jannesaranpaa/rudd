# Rudd

Rudd is the goodreads for your makeup

- Product vision: [`plan.md`](plan.md)
- Architecture: [`docs/architecture.md`](docs/architecture.md)
- Development plan: [`docs/development-plan.md`](docs/development-plan.md)
- Contributor conventions: [`CLAUDE.md`](CLAUDE.md)

## Development setup

### Prerequisites

| Tool | Version | Notes |
|------|---------|-------|
| [rustup](https://rustup.rs) | any | Installs the toolchain pinned in `backend/rust-toolchain.toml` automatically |
| [Node.js](https://nodejs.org) | 24 (see `.nvmrc`) | |
| [pnpm](https://pnpm.io) | 10 | `corepack enable` picks the version from `frontend/package.json` |
| [just](https://github.com/casey/just) | ≥ 1.40 | `cargo install just` or your package manager |
| Docker with Compose | v2+ | Runs the dev services and the workflow linter |
| [sqlx-cli](https://github.com/launchbadge/sqlx/tree/main/sqlx-cli) | 0.9 | `cargo install sqlx-cli --no-default-features --features rustls,postgres`. Used by `just migrate` and `just sqlx-prepare` |
| [cargo-llvm-cov](https://github.com/taiki-e/cargo-llvm-cov) | optional | Only for `just coverage` (CI always runs it) |

### First run

```bash
just setup   # create .env, install dependencies
just up      # start postgres, S3 (RustFS) and mail (Mailpit)
just migrate # apply database migrations
just check   # format check, lint and tests
```

Run `just` to see every available command.

### Dev services

| Service | Address | Credentials |
|---------|---------|-------------|
| PostgreSQL | `localhost:5432` | `rudd` / `rudd`, database `rudd` |
| S3 API (RustFS) | `http://localhost:9000` | `rudd` / `rudd-dev-secret`, bucket `rudd-images` |
| S3 console | http://localhost:9001 | same as above |
| Mailpit (SMTP) | `localhost:1025` | none |
| Mailpit inbox | http://localhost:8025 | none |

Ports and credentials come from `.env`. Change them there if a port is
already taken on your machine. `just down` stops the services and keeps their
data. `just nuke` also deletes the data.

## License

Copyright (C) 2026 Janne Saranpää

This program is free software: you can redistribute it and/or modify it
under the terms of the GNU Affero General Public License, version 3,
as published by the Free Software Foundation.

This program is distributed in the hope that it will be useful, but
WITHOUT ANY WARRANTY. See the LICENSE file for details.

Catalog data (brands, products, variants, ingredients) is published under the
[Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/).
