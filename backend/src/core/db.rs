//! # Database pool
//!
//! Creates the shared Postgres connection pool.
//!
//! The pool connects **lazily**: creating it never touches the network. That's
//! deliberate. In production the database is a Scaleway *Serverless* SQL
//! Database, which may be scaled to zero and take a moment to wake. A lazy
//! pool lets the server start, answer liveness probes and report "not ready"
//! (see [`crate::core::health`]) instead of crash-looping while the database
//! wakes.
//!
//! The pool is small (see [`Config::db_max_connections`]), because serverless
//! containers scale out by adding instances, and every instance has its own
//! pool.

use std::time::Duration;

use sqlx::{PgPool, migrate::Migrator, postgres::PgPoolOptions};

use crate::core::config::Config;

/// How long a request waits for a free connection before failing. Short
/// enough to fail fast, long enough to cover a serverless database waking up
/// in the common case.
const ACQUIRE_TIMEOUT: Duration = Duration::from_secs(5);

/// Builds the connection pool without connecting.
///
/// # Errors
///
/// Fails only if `DATABASE_URL` can't be parsed as a Postgres URL.
pub fn pool(config: &Config) -> Result<PgPool, sqlx::Error> {
    PgPoolOptions::new()
        .max_connections(config.db_max_connections)
        .acquire_timeout(ACQUIRE_TIMEOUT)
        .connect_lazy(&config.database_url)
}

/// The schema migrations in `backend/migrations/`, embedded into the binary
/// at compile time.
///
/// Embedding means the release image carries its own migrations: the deploy
/// runs `rudd migrate` with the same binary it's about to serve, so code and
/// schema can't drift apart, and no separate `sqlx-cli` is needed in
/// production. `#[sqlx::test]` uses the same set to build every test
/// database.
pub static MIGRATOR: Migrator = sqlx::migrate!();

/// Applies all pending migrations. Already-applied ones are skipped, so it's
/// safe to run on every deploy.
///
/// # Errors
///
/// Fails if the database is unreachable, a migration fails, or an applied
/// migration was edited after the fact (its checksum no longer matches).
pub async fn migrate(pool: &PgPool) -> Result<(), sqlx::migrate::MigrateError> {
    MIGRATOR.run(pool).await
}
