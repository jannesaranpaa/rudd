-- Auth: accounts, how they prove who they are, signed-in sessions, and the
-- one-time tokens sent by email (docs/architecture.md §3.6, #19).
--
-- A user is kept separate from their credentials, so other ways to sign in
-- (one-time codes, OAuth) can be added later as new credential kinds without
-- touching `users` or `sessions`.
--
-- Secrets are never stored as given: passwords as argon2id hashes, session
-- and email tokens as SHA-256 hashes. A leaked database therefore can't be
-- used to sign in.

CREATE TABLE users (
    id                 uuid PRIMARY KEY,
    -- citext: Jane@Example.com and jane@example.com are the same account.
    email              citext NOT NULL UNIQUE,
    -- NULL until the owner proves they receive mail at `email`. Unverified
    -- accounts can't sign in.
    email_verified_at  timestamptz,
    is_admin           boolean NOT NULL DEFAULT false,
    created_at         timestamptz NOT NULL DEFAULT now(),
    -- Set while an account deletion is in progress (GDPR, docs/architecture.md §6.3).
    deleted_at         timestamptz
);

-- How a user proves who they are. Version 1 only implements `password`.
CREATE TYPE credential_kind AS ENUM ('password', 'otp', 'oauth');

CREATE TABLE credentials (
    id            uuid PRIMARY KEY,
    user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind          credential_kind NOT NULL,
    -- OAuth only: the provider ("google") and the user's id there.
    provider      text,
    subject       text,
    -- Password only: the argon2id hash in PHC string format, which carries
    -- its own salt and parameters, so parameters can change over time.
    secret_hash   text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    last_used_at  timestamptz,
    CHECK (kind <> 'password' OR (secret_hash IS NOT NULL AND provider IS NULL AND subject IS NULL)),
    CHECK (kind <> 'oauth' OR (provider IS NOT NULL AND subject IS NOT NULL))
);

-- One password per user, and one account per external identity.
CREATE UNIQUE INDEX credentials_one_password_idx ON credentials (user_id) WHERE kind = 'password';
CREATE UNIQUE INDEX credentials_oauth_identity_idx ON credentials (provider, subject) WHERE kind = 'oauth';
CREATE INDEX credentials_user_id_idx ON credentials (user_id);

-- A signed-in browser. The cookie holds 32 random bytes; only their
-- SHA-256 hash is stored here.
CREATE TABLE sessions (
    id            uuid PRIMARY KEY,
    user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash    bytea NOT NULL UNIQUE CHECK (length(token_hash) = 32),
    created_at    timestamptz NOT NULL DEFAULT now(),
    -- Expiry slides: each use (at most once an hour) moves it 30 days ahead.
    last_seen_at  timestamptz NOT NULL DEFAULT now(),
    expires_at    timestamptz NOT NULL,
    -- Shown in the session list ("log out other devices", #21).
    user_agent    text,
    ip            text
);

CREATE INDEX sessions_user_id_idx ON sessions (user_id);
-- For deleting expired sessions in bulk.
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

-- What an emailed one-time token lets you do.
CREATE TYPE email_token_purpose AS ENUM ('verify', 'reset');

CREATE TABLE email_tokens (
    id          uuid PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    purpose     email_token_purpose NOT NULL,
    token_hash  bytea NOT NULL UNIQUE CHECK (length(token_hash) = 32),
    created_at  timestamptz NOT NULL DEFAULT now(),
    expires_at  timestamptz NOT NULL,
    -- Tokens work once. Set when used, or when a newer token replaces it.
    used_at     timestamptz
);

CREATE INDEX email_tokens_user_id_idx ON email_tokens (user_id);

-- Images now have owners to point at (left open in the images migration).
-- No cascade: deleting an account removes its images and their files
-- first (docs/architecture.md §6.3), so a stray row means a bug, not data
-- to drop silently.
ALTER TABLE images
    ADD CONSTRAINT images_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES users (id);
