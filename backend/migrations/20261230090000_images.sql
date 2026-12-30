-- Images: metadata for every stored image file (docs/architecture.md §3.7).
--
-- The files themselves live in object storage. Each image has exactly two
-- objects, whose keys are derived from these columns (never stored, so they
-- can't get out of sync):
--
--   {area}/{id}/thumb.{ext}
--   {area}/{id}/display.{ext}
--
-- Other tables (products, variants, photos, profiles) reference images by id.

-- Which part of the bucket an image lives in, which decides who can read it:
-- catalog = public through the CDN, user = private through presigned URLs.
CREATE TYPE storage_area AS ENUM ('catalog', 'user');

CREATE TABLE images (
    id            uuid PRIMARY KEY,
    -- Who uploaded it. Nullable for catalog images imported from Open Beauty
    -- Facts. The foreign key to users is added with the users table (#19).
    owner_id      uuid,
    area          storage_area NOT NULL,
    -- Stored file format. It decides the content type and the key extension.
    format        text NOT NULL CHECK (format IN ('jpeg', 'png')),
    width         integer NOT NULL CHECK (width > 0),
    height        integer NOT NULL CHECK (height > 0),
    thumb_width   integer NOT NULL CHECK (thumb_width > 0),
    thumb_height  integer NOT NULL CHECK (thumb_height > 0),
    created_at    timestamptz NOT NULL DEFAULT now()
);

-- "All images of this user" for GDPR export and account deletion.
CREATE INDEX images_owner_id_idx ON images (owner_id);
