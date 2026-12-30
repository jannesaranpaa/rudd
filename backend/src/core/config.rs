//! # Configuration
//!
//! All runtime configuration comes from environment variables, and is parsed
//! **once** at startup into a typed [`Config`]. Nothing else in the codebase
//! reads the environment. That way every setting the server understands is
//! listed here, with its default, and a typo fails at boot instead of at the
//! first request that needs the value.
//!
//! Parsing goes through a lookup function, not [`std::env`] directly, so tests
//! can feed in exactly the variables they want without touching the process
//! environment (which is shared between parallel tests).
//!
//! | Variable | Default | Meaning |
//! |----------|---------|---------|
//! | `DATABASE_URL` | *(required)* | Postgres connection string |
//! | `PORT` | – | Port to listen on, on all interfaces. Set by Scaleway Serverless Containers. Wins over `RUDD_BIND_ADDR` |
//! | `RUDD_BIND_ADDR` | `127.0.0.1:8080` | Full socket address to listen on |
//! | `RUDD_FRONTEND_ORIGIN` | `http://localhost:5173` | The single browser origin allowed by CORS (with credentials) |
//! | `RUDD_LOG_FORMAT` | `pretty` | `pretty` for humans, `json` for production log ingestion |
//! | `RUDD_REQUEST_TIMEOUT_SECS` | `30` | Requests running longer than this get `408 Request Timeout` |
//! | `RUDD_DB_MAX_CONNECTIONS` | `5` | Pool size. Kept small because the database is serverless |
//! | `S3_ENDPOINT` | *(required)* | S3 API endpoint, e.g. `https://s3.fr-par.scw.cloud` or `http://localhost:9000` |
//! | `S3_REGION` | `fr-par` | Region used for request signing |
//! | `S3_BUCKET` | *(required)* | Bucket for all images (catalog and user prefixes) |
//! | `S3_ACCESS_KEY` / `S3_SECRET_KEY` | *(required)* | S3 credentials |
//! | `S3_PUBLIC_BASE_URL` | *(required)* | Public URL of the bucket root for catalog images, e.g. `https://images.rudd.jssa.fi` |
//! | `RUDD_AUTH_RATE_BURST` | `5` | Requests a client may make in a burst to the auth endpoints that check secrets or send email, before one per 12 s. Only end-to-end tests raise it, since all their browsers share one IP |
//! | `RUDD_MAIL_FROM` | `Rudd <noreply@localhost>` | Sender of every email, e.g. `Rudd <noreply@mail.rudd.jssa.fi>` |
//! | `SMTP_HOST` | – | SMTP server for outgoing email. Unset: emails are only logged, never sent |
//! | `SMTP_PORT` | `587` | SMTP port |
//! | `SMTP_TLS` | `starttls` | `starttls`, `tls` (implicit TLS, e.g. port 465), or `none` (local Mailpit only) |
//! | `SMTP_USERNAME` / `SMTP_PASSWORD` | – | SMTP credentials, if the server needs them |
//!
//! Log *levels* are controlled with the standard `RUST_LOG` variable (see
//! [`crate::core::telemetry`]).

use std::{fmt, net::SocketAddr, str::FromStr, time::Duration};

use axum::http::HeaderValue;

/// Typed server configuration. Built once in `main` and shared through
/// [`crate::AppState`].
#[derive(Clone)]
pub struct Config {
    /// Address the HTTP server listens on.
    pub bind_addr: SocketAddr,
    /// Postgres connection string. Contains a password, so it's deliberately
    /// left out of the [`Debug`] output.
    pub database_url: String,
    /// Maximum number of pooled database connections.
    pub db_max_connections: u32,
    /// The frontend's origin (scheme + host + port), e.g. `https://rudd.jssa.fi`.
    /// It's the only origin allowed to make credentialed cross-origin requests.
    pub frontend_origin: HeaderValue,
    /// How log lines are rendered.
    pub log_format: LogFormat,
    /// Upper bound for handling a single request.
    pub request_timeout: Duration,
    /// Object storage for images.
    pub storage: StorageConfig,
    /// Outgoing email.
    pub mail: MailConfig,
    /// Burst size of the auth rate limit (`domains::auth::rate_limit`).
    pub auth_rate_burst: u32,
}

/// How email is sent (see [`crate::core::mail`]).
#[derive(Clone)]
pub struct MailConfig {
    /// The `From` of every email, e.g. `Rudd <noreply@mail.rudd.jssa.fi>`.
    pub from: String,
    /// The SMTP server. `None` logs emails instead of sending them, which
    /// is enough for running the API without a mail server.
    pub smtp: Option<SmtpConfig>,
}

/// An SMTP server.
#[derive(Clone)]
pub struct SmtpConfig {
    /// Host name.
    pub host: String,
    /// Port.
    pub port: u16,
    /// How the connection is encrypted.
    pub tls: SmtpTls,
    /// User name, if the server requires authentication.
    pub username: Option<String>,
    /// Password. Left out of [`Debug`] output.
    pub password: Option<String>,
}

/// How the SMTP connection is encrypted.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SmtpTls {
    /// Plain connection, upgraded with STARTTLS (required). Port 587.
    StartTls,
    /// TLS from the first byte. Port 465.
    Tls,
    /// No encryption. Only for a local test server such as Mailpit.
    None,
}

/// Where and how images are stored (see [`crate::core::storage`]).
#[derive(Clone)]
pub struct StorageConfig {
    /// S3 API endpoint.
    pub endpoint: String,
    /// Signing region.
    pub region: String,
    /// The bucket that holds every image.
    pub bucket: String,
    /// Access key id.
    pub access_key: String,
    /// Secret key. Left out of [`Debug`] output.
    pub secret_key: String,
    /// Public base URL for the bucket root, without a trailing slash.
    /// Catalog images are served from `{public_base_url}/{key}`.
    pub public_base_url: String,
}

/// How log lines are rendered.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LogFormat {
    /// Colored, multi-field lines for local development.
    Pretty,
    /// One JSON object per line, for log collection in production.
    Json,
}

/// Why the configuration couldn't be built. Messages name the variable, so a
/// failed boot says exactly what to fix.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum ConfigError {
    /// A required variable is not set.
    #[error("environment variable {0} is required but not set")]
    Missing(&'static str),
    /// A variable is set but can't be parsed.
    #[error("environment variable {name} has an invalid value {value:?}: {reason}")]
    Invalid {
        /// Name of the variable.
        name: &'static str,
        /// The value that was rejected.
        value: String,
        /// What was expected instead.
        reason: String,
    },
}

impl Config {
    /// Builds the configuration from the process environment.
    pub fn from_env() -> Result<Self, ConfigError> {
        Self::from_lookup(|key| std::env::var(key).ok())
    }

    /// Builds the configuration from any key → value lookup. Used by
    /// [`Config::from_env`] and by tests.
    pub fn from_lookup(lookup: impl Fn(&str) -> Option<String>) -> Result<Self, ConfigError> {
        // `PORT` is the serverless platform's contract. When it's present we
        // must listen on all interfaces, or the platform can't reach us.
        let bind_addr = match lookup("PORT") {
            Some(port) => {
                let port: u16 = parse("PORT", &port)?;
                SocketAddr::from(([0, 0, 0, 0], port))
            }
            None => parse_or(&lookup, "RUDD_BIND_ADDR", "127.0.0.1:8080")?,
        };

        let database_url = required(&lookup, "DATABASE_URL")?;

        let origin =
            lookup("RUDD_FRONTEND_ORIGIN").unwrap_or_else(|| "http://localhost:5173".to_owned());
        let frontend_origin = parse_origin(&origin)?;

        let storage = StorageConfig {
            endpoint: required(&lookup, "S3_ENDPOINT")?,
            region: lookup("S3_REGION").unwrap_or_else(|| "fr-par".to_owned()),
            bucket: required(&lookup, "S3_BUCKET")?,
            access_key: required(&lookup, "S3_ACCESS_KEY")?,
            secret_key: required(&lookup, "S3_SECRET_KEY")?,
            public_base_url: required(&lookup, "S3_PUBLIC_BASE_URL")?
                .trim_end_matches('/')
                .to_owned(),
        };

        let smtp = match lookup("SMTP_HOST").filter(|host| !host.is_empty()) {
            None => None,
            Some(host) => Some(SmtpConfig {
                host,
                port: parse_or(&lookup, "SMTP_PORT", "587")?,
                tls: parse_or(&lookup, "SMTP_TLS", "starttls")?,
                username: lookup("SMTP_USERNAME").filter(|v| !v.is_empty()),
                password: lookup("SMTP_PASSWORD").filter(|v| !v.is_empty()),
            }),
        };
        let mail = MailConfig {
            from: lookup("RUDD_MAIL_FROM").unwrap_or_else(|| "Rudd <noreply@localhost>".to_owned()),
            smtp,
        };

        Ok(Self {
            bind_addr,
            database_url,
            db_max_connections: parse_or(&lookup, "RUDD_DB_MAX_CONNECTIONS", "5")?,
            frontend_origin,
            log_format: parse_or(&lookup, "RUDD_LOG_FORMAT", "pretty")?,
            request_timeout: Duration::from_secs(parse_or(
                &lookup,
                "RUDD_REQUEST_TIMEOUT_SECS",
                "30",
            )?),
            storage,
            mail,
            auth_rate_burst: parse_or(&lookup, "RUDD_AUTH_RATE_BURST", "5")?,
        })
    }
}

impl fmt::Debug for Config {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Config")
            .field("bind_addr", &self.bind_addr)
            .field("database_url", &"<redacted>")
            .field("db_max_connections", &self.db_max_connections)
            .field("frontend_origin", &self.frontend_origin)
            .field("log_format", &self.log_format)
            .field("request_timeout", &self.request_timeout)
            .field("storage", &self.storage)
            .field("mail", &self.mail)
            .field("auth_rate_burst", &self.auth_rate_burst)
            .finish()
    }
}

impl fmt::Debug for StorageConfig {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("StorageConfig")
            .field("endpoint", &self.endpoint)
            .field("region", &self.region)
            .field("bucket", &self.bucket)
            .field("access_key", &self.access_key)
            .field("secret_key", &"<redacted>")
            .field("public_base_url", &self.public_base_url)
            .finish()
    }
}

/// What `rudd migrate` needs: the database and nothing else.
///
/// The release workflow runs migrations from CI, which has database access
/// but none of the server's storage keys. Requiring the full [`Config`]
/// there would mean passing placeholder S3 settings just to get past
/// validation.
pub struct MigrateConfig {
    /// Postgres connection string.
    pub database_url: String,
    /// Log output format, as for the server.
    pub log_format: LogFormat,
}

impl MigrateConfig {
    /// Builds the migration configuration from the process environment.
    pub fn from_env() -> Result<Self, ConfigError> {
        Self::from_lookup(|key| std::env::var(key).ok())
    }

    /// Builds the migration configuration from any key → value lookup.
    pub fn from_lookup(lookup: impl Fn(&str) -> Option<String>) -> Result<Self, ConfigError> {
        Ok(Self {
            database_url: required(&lookup, "DATABASE_URL")?,
            log_format: parse_or(&lookup, "RUDD_LOG_FORMAT", "pretty")?,
        })
    }
}

impl fmt::Debug for MigrateConfig {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("MigrateConfig")
            .field("database_url", &"<redacted>")
            .field("log_format", &self.log_format)
            .finish()
    }
}

impl fmt::Debug for MailConfig {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let smtp = self.smtp.as_ref().map(|smtp| {
            format!(
                "{}:{} ({:?}, user {:?}, password {})",
                smtp.host,
                smtp.port,
                smtp.tls,
                smtp.username,
                if smtp.password.is_some() {
                    "<redacted>"
                } else {
                    "none"
                },
            )
        });
        f.debug_struct("MailConfig")
            .field("from", &self.from)
            .field("smtp", &smtp)
            .finish()
    }
}

impl FromStr for SmtpTls {
    type Err = String;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s {
            "starttls" => Ok(Self::StartTls),
            "tls" => Ok(Self::Tls),
            "none" => Ok(Self::None),
            _ => Err("expected `starttls`, `tls` or `none`".to_owned()),
        }
    }
}

impl FromStr for LogFormat {
    type Err = String;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s {
            "pretty" => Ok(Self::Pretty),
            "json" => Ok(Self::Json),
            _ => Err("expected `pretty` or `json`".to_owned()),
        }
    }
}

/// Reads a variable that must be set and non-empty.
fn required(
    lookup: &impl Fn(&str) -> Option<String>,
    name: &'static str,
) -> Result<String, ConfigError> {
    lookup(name)
        .filter(|v| !v.is_empty())
        .ok_or(ConfigError::Missing(name))
}

/// Parses a variable's value, turning parse failures into [`ConfigError::Invalid`].
fn parse<T>(name: &'static str, value: &str) -> Result<T, ConfigError>
where
    T: FromStr,
    T::Err: fmt::Display,
{
    value.parse().map_err(|e: T::Err| ConfigError::Invalid {
        name,
        value: value.to_owned(),
        reason: e.to_string(),
    })
}

/// Parses an optional variable, falling back to `default` when it's unset.
fn parse_or<T>(
    lookup: &impl Fn(&str) -> Option<String>,
    name: &'static str,
    default: &str,
) -> Result<T, ConfigError>
where
    T: FromStr,
    T::Err: fmt::Display,
{
    parse(name, &lookup(name).unwrap_or_else(|| default.to_owned()))
}

/// Validates the CORS origin. Browsers compare origins byte for byte, so a
/// trailing slash or a path would silently break every credentialed request.
/// It's better to refuse to start.
fn parse_origin(value: &str) -> Result<HeaderValue, ConfigError> {
    let invalid = |reason: &str| ConfigError::Invalid {
        name: "RUDD_FRONTEND_ORIGIN",
        value: value.to_owned(),
        reason: reason.to_owned(),
    };
    let rest = value
        .strip_prefix("https://")
        .or_else(|| value.strip_prefix("http://"))
        .ok_or_else(|| invalid("must start with http:// or https://"))?;
    if rest.is_empty() || rest.contains('/') {
        return Err(invalid(
            "must be scheme://host[:port] with no path or trailing slash",
        ));
    }
    HeaderValue::from_str(value).map_err(|_| invalid("contains characters not allowed in a header"))
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::*;

    /// Builds a config from a fixed set of variables.
    fn config(vars: &[(&str, &str)]) -> Result<Config, ConfigError> {
        let vars: HashMap<String, String> = vars
            .iter()
            .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
            .collect();
        Config::from_lookup(|k| vars.get(k).cloned())
    }

    #[test]
    fn email_is_only_logged_without_an_smtp_host() {
        let c = config(&with(&[])).unwrap();
        assert!(c.mail.smtp.is_none());
        assert_eq!(c.mail.from, "Rudd <noreply@localhost>");
    }

    #[test]
    fn smtp_settings_are_parsed_and_the_password_is_redacted() {
        let c = config(&with(&[
            ("SMTP_HOST", "smtp.tem.scw.cloud"),
            ("SMTP_PORT", "465"),
            ("SMTP_TLS", "tls"),
            ("SMTP_USERNAME", "project"),
            ("SMTP_PASSWORD", "very-secret"),
        ]))
        .unwrap();
        let smtp = c.mail.smtp.as_ref().unwrap();
        assert_eq!((smtp.port, smtp.tls), (465, SmtpTls::Tls));
        assert!(!format!("{c:?}").contains("very-secret"));

        let err = config(&with(&[("SMTP_HOST", "h"), ("SMTP_TLS", "maybe")])).unwrap_err();
        assert!(matches!(
            err,
            ConfigError::Invalid {
                name: "SMTP_TLS",
                ..
            }
        ));
    }

    #[test]
    fn migrations_need_only_the_database() {
        let lookup = |k: &str| (k == "DATABASE_URL").then(|| "postgres://u:p@h/db".to_owned());
        let c = MigrateConfig::from_lookup(lookup).unwrap();
        assert_eq!(c.database_url, "postgres://u:p@h/db");
        assert_eq!(c.log_format, LogFormat::Pretty);
        assert!(
            !format!("{c:?}").contains("u:p"),
            "the URL holds a password"
        );

        assert_eq!(
            MigrateConfig::from_lookup(|_| None).unwrap_err(),
            ConfigError::Missing("DATABASE_URL")
        );
    }

    /// The variables every config needs. Tests add or override on top.
    const REQUIRED: [(&str, &str); 6] = [
        ("DATABASE_URL", "postgres://u:p@localhost/db"),
        ("S3_ENDPOINT", "http://localhost:9000"),
        ("S3_BUCKET", "images"),
        ("S3_ACCESS_KEY", "key"),
        ("S3_SECRET_KEY", "s3-secret"),
        ("S3_PUBLIC_BASE_URL", "https://images.example/"),
    ];

    /// [`REQUIRED`] plus `extra`. Later entries win.
    fn with(extra: &[(&'static str, &'static str)]) -> Vec<(&'static str, &'static str)> {
        REQUIRED.iter().chain(extra).copied().collect()
    }

    #[test]
    fn defaults_apply_when_only_required_variables_are_set() {
        let c = config(&with(&[])).unwrap();
        assert_eq!(c.bind_addr, "127.0.0.1:8080".parse().unwrap());
        assert_eq!(c.frontend_origin, "http://localhost:5173");
        assert_eq!(c.log_format, LogFormat::Pretty);
        assert_eq!(c.request_timeout, Duration::from_secs(30));
        assert_eq!(c.db_max_connections, 5);
        assert_eq!(c.storage.region, "fr-par");
        assert_eq!(c.storage.public_base_url, "https://images.example");
    }

    #[test]
    fn required_variables_are_required() {
        for (name, _) in REQUIRED {
            let missing: Vec<_> = REQUIRED
                .iter()
                .filter(|(k, _)| *k != name)
                .copied()
                .collect();
            assert_eq!(config(&missing).unwrap_err(), ConfigError::Missing(name));
            let empty = with(&[(name, "")]);
            assert_eq!(config(&empty).unwrap_err(), ConfigError::Missing(name));
        }
    }

    #[test]
    fn port_binds_all_interfaces_and_wins_over_bind_addr() {
        let c = config(&with(&[
            ("PORT", "9999"),
            ("RUDD_BIND_ADDR", "127.0.0.1:1"),
        ]))
        .unwrap();
        assert_eq!(c.bind_addr, "0.0.0.0:9999".parse().unwrap());
    }

    #[test]
    fn invalid_values_name_the_variable() {
        let err = config(&with(&[("RUDD_LOG_FORMAT", "xml")])).unwrap_err();
        assert!(matches!(
            err,
            ConfigError::Invalid {
                name: "RUDD_LOG_FORMAT",
                ..
            }
        ));

        let err = config(&with(&[("PORT", "eighty")])).unwrap_err();
        assert!(matches!(err, ConfigError::Invalid { name: "PORT", .. }));
    }

    #[test]
    fn origin_must_be_exact() {
        for bad in [
            "rudd.jssa.fi",
            "https://rudd.jssa.fi/",
            "https://rudd.jssa.fi/app",
            "https://",
        ] {
            let err = config(&with(&[("RUDD_FRONTEND_ORIGIN", bad)])).unwrap_err();
            assert!(
                matches!(
                    err,
                    ConfigError::Invalid {
                        name: "RUDD_FRONTEND_ORIGIN",
                        ..
                    }
                ),
                "{bad} should be rejected"
            );
        }
        let c = config(&with(&[("RUDD_FRONTEND_ORIGIN", "https://rudd.jssa.fi")])).unwrap();
        assert_eq!(c.frontend_origin, "https://rudd.jssa.fi");
    }

    #[test]
    fn debug_output_hides_secrets() {
        let c = config(&with(&[])).unwrap();
        let debug = format!("{c:?}");
        assert!(!debug.contains("u:p@"), "{debug}");
        assert!(!debug.contains("s3-secret"), "{debug}");
        assert!(debug.contains("<redacted>"));
    }
}
