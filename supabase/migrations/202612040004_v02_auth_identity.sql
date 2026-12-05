BEGIN;
SET LOCAL ROLE fintrust_migrator;
SET LOCAL search_path = fintrust, pg_catalog;

-- Persist only a digest of access tokens so local logout is immediate and survives
-- an API restart. Supabase remains the source for password verification and subject.
CREATE TABLE auth_sessions (
  token_digest bytea PRIMARY KEY CHECK (octet_length(token_digest)=32),
  user_id uuid NOT NULL REFERENCES users,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE INDEX auth_sessions_user_expiry ON auth_sessions(user_id,expires_at);

-- Provisioning uses a separate, narrowly granted role. It can only bind a
-- reviewed demo fixture to a Supabase Auth subject and replace its placeholder
-- example.invalid email. It cannot read or write other business columns.
CREATE FUNCTION bind_demo_auth_identity(p_fixture_key text,p_email text,p_auth_subject uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fintrust, pg_catalog
AS $$
DECLARE
  existing users%ROWTYPE;
BEGIN
  IF p_fixture_key NOT IN (
    'user-admin','user-hd-owner','user-hd-manager','user-hd-staff',
    'user-ma-owner','user-vs-owner','user-bm-owner','user-borrower-1',
    'user-borrower-2','user-borrower-missing'
  ) THEN
    RAISE EXCEPTION 'Unknown demo fixture key' USING ERRCODE='22023';
  END IF;
  IF p_email !~* '^[a-z0-9._%+-]+@gmail[.]com$' OR p_auth_subject IS NULL THEN
    RAISE EXCEPTION 'Invalid demo identity binding' USING ERRCODE='22023';
  END IF;

  SELECT * INTO existing FROM users WHERE fixture_key=p_fixture_key FOR UPDATE;
  IF NOT FOUND OR existing.status<>'ACTIVE' THEN
    RAISE EXCEPTION 'Demo fixture is unavailable' USING ERRCODE='P0002';
  END IF;
  IF existing.auth_subject=p_auth_subject AND lower(existing.email)=lower(p_email) THEN
    RETURN existing.id;
  END IF;
  IF existing.auth_subject IS NOT NULL OR existing.email !~* '@example[.]invalid$' THEN
    RAISE EXCEPTION 'Demo fixture is already linked to a different identity' USING ERRCODE='23505';
  END IF;
  IF EXISTS (SELECT 1 FROM users WHERE auth_subject=p_auth_subject AND id<>existing.id) THEN
    RAISE EXCEPTION 'Auth subject is already linked to another user' USING ERRCODE='23505';
  END IF;
  IF EXISTS (SELECT 1 FROM users WHERE lower(email)=lower(p_email) AND id<>existing.id) THEN
    RAISE EXCEPTION 'Demo login email is already linked to another user' USING ERRCODE='23505';
  END IF;

  UPDATE users SET auth_subject=p_auth_subject,email=lower(p_email) WHERE id=existing.id;
  RETURN existing.id;
END
$$;
REVOKE ALL ON FUNCTION bind_demo_auth_identity(text,text,uuid) FROM PUBLIC;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='fintrust_migrator') THEN
    RAISE EXCEPTION 'Create the separate fintrust_migrator role before applying this migration';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='fintrust_runtime') THEN
    RAISE EXCEPTION 'Create the non-admin fintrust_runtime role before applying this migration';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='fintrust_provisioner') THEN
    RAISE EXCEPTION 'Create the separate non-admin fintrust_provisioner role before applying this migration';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('fintrust_runtime','fintrust_provisioner')
       AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls)) THEN
    RAISE EXCEPTION 'FinTrust runtime/provisioner roles must not have administrative attributes';
  END IF;
  IF pg_has_role('fintrust_runtime','fintrust_migrator','MEMBER')
     OR pg_has_role('fintrust_provisioner','fintrust_migrator','MEMBER') THEN
    RAISE EXCEPTION 'Runtime/provisioner roles must not inherit the migration role';
  END IF;
END $$;

GRANT USAGE ON SCHEMA fintrust TO fintrust_runtime,fintrust_provisioner;
GRANT SELECT ON fintrust.users,fintrust.organizations,fintrust.members,
  fintrust.borrowers,fintrust.auth_sessions TO fintrust_runtime;
GRANT INSERT ON fintrust.users,fintrust.borrowers,fintrust.organizations,
  fintrust.members,fintrust.auth_sessions,fintrust.audit_events TO fintrust_runtime;
GRANT UPDATE (revoked_at) ON fintrust.auth_sessions TO fintrust_runtime;
GRANT EXECUTE ON FUNCTION fintrust.bind_demo_auth_identity(text,text,uuid)
  TO fintrust_provisioner;

COMMIT;
