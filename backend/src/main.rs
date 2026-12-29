//! # Rudd API server
//!
//! The binary: read config, set up logging, build the pool and the app, then
//! serve until asked to stop. Everything with logic in it lives in the
//! library (`lib.rs`), so it can be tested.

use anyhow::Context;
use rudd::{AppState, app, core};
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let config = core::config::Config::from_env().context("invalid configuration")?;
    core::telemetry::init(config.log_format);
    tracing::info!(?config, "starting rudd");

    let db = core::db::pool(&config).context("invalid DATABASE_URL")?;
    let listener = TcpListener::bind(config.bind_addr)
        .await
        .with_context(|| format!("failed to bind {}", config.bind_addr))?;
    tracing::info!(addr = %config.bind_addr, "listening");

    let state = AppState::new(config, db.clone());
    axum::serve(listener, app(state))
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
