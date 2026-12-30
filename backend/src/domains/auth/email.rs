//! The auth emails, in every language the app speaks.
//!
//! This is the one place the backend writes user-facing text: an email has
//! no frontend to translate it (`crate::core::mail`). Keep the texts short,
//! and say what happens if the reader didn't ask for the email.

use super::dto::Locale;
use crate::core::mail::Email;

/// The link that verifies the address and signs the user in.
pub fn verify(locale: Locale, to: &str, link: &str) -> Email {
    let (subject, body) = match locale {
        Locale::En => (
            "Confirm your email for Rudd",
            format!(
                "Welcome to Rudd!\n\n\
                 Open this link to confirm your email address and sign in:\n\n\
                 {link}\n\n\
                 The link works once, for 24 hours.\n\n\
                 If you didn't create a Rudd account, you can ignore this email. \
                 Nothing happens without the link."
            ),
        ),
        Locale::Fi => (
            "Vahvista sähköpostiosoitteesi Ruddiin",
            format!(
                "Tervetuloa Ruddiin!\n\n\
                 Avaa tämä linkki vahvistaaksesi sähköpostiosoitteesi ja kirjautuaksesi sisään:\n\n\
                 {link}\n\n\
                 Linkki toimii kerran ja on voimassa 24 tuntia.\n\n\
                 Jos et luonut Rudd-tiliä, voit jättää tämän viestin huomiotta. \
                 Mitään ei tapahdu ilman linkkiä."
            ),
        ),
    };
    Email {
        to: to.to_owned(),
        subject: subject.to_owned(),
        body,
    }
}

/// Someone tried to register an address that already has an account. The
/// API answers the same as for a new address, so it doesn't reveal who has
/// an account. This email tells the owner instead.
pub fn already_registered(locale: Locale, to: &str, login_link: &str) -> Email {
    let (subject, body) = match locale {
        Locale::En => (
            "You already have a Rudd account",
            format!(
                "Someone, probably you, tried to create a Rudd account with this email address. \
                 You already have one, so nothing was changed.\n\n\
                 Sign in here:\n\n\
                 {login_link}\n\n\
                 If it wasn't you, you can ignore this email. Your account is safe."
            ),
        ),
        Locale::Fi => (
            "Sinulla on jo Rudd-tili",
            format!(
                "Joku, luultavasti sinä, yritti luoda Rudd-tilin tällä sähköpostiosoitteella. \
                 Sinulla on jo tili, joten mitään ei muutettu.\n\n\
                 Kirjaudu sisään täällä:\n\n\
                 {login_link}\n\n\
                 Jos se et ollut sinä, voit jättää tämän viestin huomiotta. Tilisi on turvassa."
            ),
        ),
    };
    Email {
        to: to.to_owned(),
        subject: subject.to_owned(),
        body,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_language_includes_the_link() {
        for locale in [Locale::En, Locale::Fi] {
            let email = verify(locale, "a@b.fi", "https://x/verify-email?token=T");
            assert!(email.body.contains("https://x/verify-email?token=T"));
            let email = already_registered(locale, "a@b.fi", "https://x/login");
            assert!(email.body.contains("https://x/login"));
        }
    }
}
