//! # Rudd API server
//!
//! The binary. It runs one of these commands:
//!
//! - `rudd` (or `rudd serve`): serve the API until asked to stop.
//! - `rudd migrate`: apply pending database migrations and exit. Deploys run
//!   this before switching traffic to a new release (`docs/architecture.md` §9).
//! - `rudd openapi`: print the OpenAPI spec as JSON and exit. `just openapi`
//!   writes it to `api/openapi.json`.
//!
//! Everything with logic in it lives in the library (`lib.rs`), so it can be
//! tested.

use anyhow::{Context, bail};
use rudd::{AppState, app, core};
use sqlx::PgPool;
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    // Check the command before anything else, so a typo is reported as a
    // typo and not as missing configuration.
    let migrate = match std::env::args().nth(1).as_deref() {
        None | Some("serve") => false,
        Some("migrate") => true,
        // Needs no configuration or database: the spec is built from the
        // route definitions alone, so CI and `just openapi` can run it anywhere.
        Some("openapi") => {
            print!("{}", core::openapi::to_pretty_json(&rudd::api_spec()));
            return Ok(());
        }
        Some(other) => {
            bail!("unknown command {other:?}; expected `serve`, `migrate` or `openapi`")
        }
    };

    if migrate {
        return run_migrations().await;
    }

    let config = core::config::Config::from_env().context("invalid configuration")?;
    core::telemetry::init(config.log_format);
    let db = core::db::pool(&config).context("invalid DATABASE_URL")?;
    serve(config, db).await
}

/// Applies pending migrations and exits. It needs only `DATABASE_URL`, so
/// the release workflow can run it without the server's storage keys.
async fn run_migrations() -> anyhow::Result<()> {
    let config = core::config::MigrateConfig::from_env().context("invalid configuration")?;
    core::telemetry::init(config.log_format);
    let db = core::db::pool_for(&config.database_url, 1).context("invalid DATABASE_URL")?;
    core::db::migrate(&db).await.context("migrations failed")?;
    tracing::info!("migrations are up to date");
    Ok(())
}

/// Serves the API until a shutdown signal arrives.
async fn serve(config: core::config::Config, db: PgPool) -> anyhow::Result<()> {
    tracing::info!(?config, "starting rudd");
    let listener = TcpListener::bind(config.bind_addr)
        .await
        .with_context(|| format!("failed to bind {}", config.bind_addr))?;
    tracing::info!(addr = %config.bind_addr, "listening");

    let mailer = core::mail::Mailer::from_config(&config.mail).context("invalid email settings")?;
    let state = AppState::new(config, db.clone(), mailer);
    // The peer address is the fallback key for rate limiting
    // (`domains::auth::rate_limit`).
    let app = app(state).into_make_service_with_connect_info::<std::net::SocketAddr>();
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .context("server error")?;

    // Finish in-flight queries and close connections cleanly, so the
    // database doesn't see abandoned sessions on every deploy.
    db.close().await;
    tracing::info!("shut down cleanly");
    Ok(())
}

/// Resolves when the process is asked to stop: Ctrl-C locally, or `SIGTERM`
/// from the platform when it replaces or scales down the container. axum then
/// stops accepting connections and lets in-flight requests finish.
async fn shutdown_signal() {
    let ctrl_c = async {
        tokio::signal::ctrl_c()
            .await
            .expect("failed to install Ctrl-C handler");
    };

    #[cfg(unix)]
    let terminate = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("failed to install SIGTERM handler")
            .recv()
            .await;
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        () = ctrl_c => tracing::info!("received Ctrl-C, shutting down"),
        () = terminate => tracing::info!("received SIGTERM, shutting down"),
    }
}
