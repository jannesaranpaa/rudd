-- Foundation: extensions and helpers that every later migration relies on.
--
-- Migrations are forward-only and must stay compatible with the previously
-- released server (docs/architecture.md §9). Never edit a migration that has
-- been merged; add a new one instead.

-- Case-insensitive text, used for emails and other identifiers that users
-- type in arbitrary case (auth, #19).
CREATE EXTENSION IF NOT EXISTS citext;

-- Trigram indexes for fuzzy name search across products, brands and
-- ingredients (docs/architecture.md §6.5).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Keeps `updated_at` honest. Attach it to any table that has the column:
--
--   CREATE TRIGGER set_updated_at BEFORE UPDATE ON some_table
--     FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--
-- It's done in the database rather than in Rust, so every write path,
-- including manual fixes in psql, keeps the timestamp correct.
CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;
