//! # Outgoing email
//!
//! The one way the server sends email: account verification now, password
//! resets and notifications later. Domains build an [`Email`] and hand it to
//! [`Mailer::send`]. They never talk SMTP themselves.
//!
//! Where an email goes depends on the configuration
//! ([`crate::core::config::MailConfig`]):
//!
//! - **SMTP** when `SMTP_HOST` is set: Scaleway Transactional Email in
//!   production, Mailpit locally (`just up`, inbox at <http://localhost:8025>).
//! - **Log** otherwise: the email is written to the log and not sent, so the
//!   API runs without a mail server.
//! - **Memory** in tests ([`Mailer::memory`]): emails are kept in an
//!   [`Outbox`] the test can read, e.g. to follow a verification link.
//!
//! Emails are plain text. They're short, read well everywhere, and carry
//! links rather than content. Their wording is the one place the backend
//! writes user-facing text, because an email has no frontend to translate
//! it (`docs/architecture.md` §3.4).

use std::sync::{Arc, Mutex};

use anyhow::Context;
use lettre::{
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
    message::{Mailbox, header::ContentType},
    transport::smtp::authentication::Credentials,
};

use crate::core::config::{MailConfig, SmtpTls};

/// One email to send.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Email {
    /// Recipient address.
    pub to: String,
    /// Subject line.
    pub subject: String,
    /// Plain-text body.
    pub body: String,
}

/// Emails "sent" by a [`Mailer::memory`], newest last.
#[derive(Debug, Clone, Default)]
pub struct Outbox(Arc<Mutex<Vec<Email>>>);

impl Outbox {
    /// Every email sent so far.
    pub fn all(&self) -> Vec<Email> {
        self.0.lock().expect("outbox lock").clone()
    }

    /// Emails sent to `address`, newest last.
    pub fn to(&self, address: &str) -> Vec<Email> {
        self.all()
            .into_iter()
            .filter(|email| email.to.eq_ignore_ascii_case(address))
            .collect()
    }
}

#[derive(Clone)]
enum Transport {
    Smtp(AsyncSmtpTransport<Tokio1Executor>),
    Log,
    Memory(Outbox),
}

/// Sends email. Cheap to clone.
#[derive(Clone)]
pub struct Mailer {
    from: Mailbox,
    transport: Transport,
}

impl Mailer {
    /// Builds the mailer the configuration asks for. Doesn't connect yet:
    /// the SMTP connection is opened on the first send.
    ///
    /// # Errors
    ///
    /// Fails if the sender address or the SMTP host is invalid.
    pub fn from_config(config: &MailConfig) -> anyhow::Result<Self> {
        let from = config
            .from
            .parse()
            .with_context(|| format!("RUDD_MAIL_FROM is not a valid sender: {:?}", config.from))?;
        let transport = match &config.smtp {
            None => Transport::Log,
            Some(smtp) => {
                let builder = match smtp.tls {
                    SmtpTls::StartTls => {
                        AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&smtp.host)?
                    }
                    SmtpTls::Tls => AsyncSmtpTransport::<Tokio1Executor>::relay(&smtp.host)?,
                    SmtpTls::None => {
                        AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(&smtp.host)
                    }
                };
                let builder = builder.port(smtp.port);
                let builder = match (&smtp.username, &smtp.password) {
                    (Some(user), Some(password)) => {
                        builder.credentials(Credentials::new(user.clone(), password.clone()))
                    }
                    _ => builder,
                };
                Transport::Smtp(builder.build())
            }
        };
        Ok(Self { from, transport })
    }

    /// A mailer that keeps emails in memory, for tests. Returns the outbox
    /// to read them from.
    pub fn memory() -> (Self, Outbox) {
        let outbox = Outbox::default();
        let mailer = Self {
            from: "Rudd <noreply@localhost>"
                .parse()
                .expect("valid test sender"),
            transport: Transport::Memory(outbox.clone()),
        };
        (mailer, outbox)
    }

    /// Sends one email.
    ///
    /// # Errors
    ///
    /// Fails if the address is invalid or the SMTP server refuses or can't
    /// be reached.
    pub async fn send(&self, email: Email) -> anyhow::Result<()> {
        match &self.transport {
            Transport::Memory(outbox) => {
                outbox.0.lock().expect("outbox lock").push(email);
                Ok(())
            }
            Transport::Log => {
                // The body carries one-time links, which are secrets, so
                // only the envelope is logged. Without SMTP there's no
                // other way to verify an account, which is fine for running
                // the API locally without `just up`.
                tracing::warn!(to = %email.to, subject = %email.subject, "SMTP_HOST is not set, so the email was not sent");
                Ok(())
            }
            Transport::Smtp(transport) => {
                let message = Message::builder()
                    .from(self.from.clone())
                    .to(email.to.parse().context("invalid recipient address")?)
                    .subject(email.subject)
                    .header(ContentType::TEXT_PLAIN)
                    .body(email.body)
                    .context("couldn't build the email")?;
                transport
                    .send(message)
                    .await
                    .context("the SMTP server didn't accept the email")?;
                Ok(())
            }
        }
    }
}
