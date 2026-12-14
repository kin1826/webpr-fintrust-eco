BEGIN;
SET LOCAL ROLE fintrust_migrator;

CREATE TABLE fintrust.organization_brand_profiles (
  organization_id uuid PRIMARY KEY REFERENCES fintrust.organizations(id) ON DELETE CASCADE,
  short_description text NOT NULL DEFAULT '' CHECK (char_length(short_description) <= 180),
  detailed_description text NOT NULL DEFAULT '' CHECK (char_length(detailed_description) <= 1000),
  website text NOT NULL DEFAULT '' CHECK (char_length(website) <= 500),
  public_contact text NOT NULL DEFAULT '' CHECK (char_length(public_contact) <= 200),
  avatar bytea,
  avatar_type text,
  cover bytea,
  cover_type text,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  CHECK ((avatar IS NULL AND avatar_type IS NULL) OR
    (avatar IS NOT NULL AND octet_length(avatar) BETWEEN 1 AND 2097152
      AND avatar_type IS NOT NULL AND avatar_type IN ('image/png','image/jpeg','image/webp'))),
  CHECK ((cover IS NULL AND cover_type IS NULL) OR
    (cover IS NOT NULL AND octet_length(cover) BETWEEN 1 AND 2097152
      AND cover_type IS NOT NULL AND cover_type IN ('image/png','image/jpeg','image/webp')))
);

REVOKE ALL ON fintrust.organization_brand_profiles FROM PUBLIC;
DO $$
DECLARE
  api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON fintrust.organization_brand_profiles FROM %I',api_role);
  END LOOP;
END;
$$;
GRANT SELECT, INSERT, UPDATE ON fintrust.organization_brand_profiles TO fintrust_runtime;

COMMIT;
