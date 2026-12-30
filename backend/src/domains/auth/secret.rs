//! Secrets: random tokens and password hashes.
//!
//! **Tokens** (session cookies, emailed links) are 32 random bytes, handed
//! out as unpadded base64url (43 characters, safe in cookies and URLs).
//! Only their SHA-256 hash is stored. The token is already 256 bits of
//! randomness, so a fast hash is enough: there's nothing to brute-force.
//!
//! **Passwords** are hashed with argon2id at the library's default cost,
//! which follows the OWASP recommendation. Hashing is deliberately slow and
//! memory hungry, so it runs on the blocking thread pool, never on the
//! async workers.

use std::sync::LazyLock;

use argon2::{
    Argon2,
    password_hash::{PasswordHasher, PasswordVerifier, phc::PasswordHash},
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use sha2::{Digest, Sha256};

use crate::core::error::AppResult;

/// Random bytes in a token.
const TOKEN_BYTES: usize = 32;

/// A freshly generated token: the value to hand out once, and the hash to store.
pub struct NewToken {
    /// What the client gets (cookie value, or the `token` in a link).
    pub value: String,
    /// What the database stores.
    pub hash: Vec<u8>,
}

/// Generates a token from the operating system's random source.
pub fn new_token() -> NewToken {
    let mut bytes = [0u8; TOKEN_BYTES];
    getrandom::fill(&mut bytes).expect("the operating system provides randomness");
    NewToken {
        value: URL_SAFE_NO_PAD.encode(bytes),
        hash: Sha256::digest(bytes).to_vec(),
    }
}

/// The stored hash of a token the client sent, or `None` if it can't be one
/// of ours (wrong encoding or length), so it's rejected without a lookup.
pub fn token_hash(value: &str) -> Option<Vec<u8>> {
    let bytes = URL_SAFE_NO_PAD.decode(value).ok()?;
    (bytes.len() == TOKEN_BYTES).then(|| Sha256::digest(&bytes).to_vec())
}

/// Hashes a password into a PHC string (`$argon2id$v=19$…`), which carries
/// its own salt and cost parameters.
pub async fn hash_password(password: String) -> AppResult<String> {
    let hash = tokio::task::spawn_blocking(move || {
        Argon2::default()
            .hash_password(password.as_bytes())
            .map(|hash| hash.to_string())
    })
    .await
    .map_err(anyhow::Error::from)?
    .map_err(|e| anyhow::anyhow!("hashing a password failed: {e}"))?;
    Ok(hash)
}

/// Whether `password` matches the stored `hash`. A malformed hash counts as
/// no match (and is logged), so it can never let someone in.
pub async fn verify_password(password: String, hash: String) -> AppResult<bool> {
    let matches = tokio::task::spawn_blocking(move || match PasswordHash::new(&hash) {
        Ok(parsed) => Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok(),
        Err(e) => {
            tracing::error!(error = %e, "a stored password hash is malformed");
            false
        }
    })
    .await
    .map_err(anyhow::Error::from)?;
    Ok(matches)
}

/// A hash of a random password, computed once.
static DUMMY_HASH: LazyLock<String> = LazyLock::new(|| {
    Argon2::default()
        .hash_password(new_token().value.as_bytes())
        .expect("hashing a random password works")
        .to_string()
});

/// Spends the same time as checking a real password, for an account that
/// doesn't exist. Without it, "unknown email" would answer measurably faster
/// than "wrong password", which reveals who has an account.
pub async fn verify_dummy_password(password: String) -> AppResult<()> {
    verify_password(password, DUMMY_HASH.clone()).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_are_random_and_only_their_hash_is_kept() {
        let a = new_token();
        let b = new_token();
        assert_ne!(a.value, b.value);
        assert_eq!(a.value.len(), 43);
        assert_eq!(token_hash(&a.value), Some(a.hash.clone()));
        assert_ne!(a.hash, a.value.as_bytes());
    }

    #[test]
    fn values_that_cant_be_tokens_have_no_hash() {
        assert_eq!(token_hash(""), None);
        assert_eq!(token_hash("not base64!"), None);
        assert_eq!(token_hash("c2hvcnQ"), None, "valid base64, but too short");
    }

    #[tokio::test]
    async fn passwords_verify_only_against_their_own_hash() {
        let hash = hash_password("correct horse".to_owned()).await.unwrap();
        assert!(hash.starts_with("$argon2id$"));
        assert!(
            verify_password("correct horse".to_owned(), hash.clone())
                .await
                .unwrap()
        );
        assert!(!verify_password("wrong".to_owned(), hash).await.unwrap());
        assert!(
            !verify_password("x".to_owned(), "not a hash".to_owned())
                .await
                .unwrap()
        );
    }
}
