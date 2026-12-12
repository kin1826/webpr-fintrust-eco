BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.users ADD COLUMN lender_onboarding_required boolean NOT NULL DEFAULT false;
ALTER TABLE fintrust.organizations DROP CONSTRAINT organizations_kind_check;
ALTER TABLE fintrust.organizations ADD CHECK (kind IN ('BANK','FINANCE_COMPANY','OTHER_CREDIT_INSTITUTION'));

CREATE TABLE fintrust.lender_onboarding (
  organization_id uuid PRIMARY KEY REFERENCES fintrust.organizations(id),
  owner_id uuid NOT NULL UNIQUE REFERENCES fintrust.users(id),
  terms_accepted_at timestamptz NOT NULL DEFAULT now(),
  step smallint NOT NULL DEFAULT 3 CHECK (step BETWEEN 3 AND 5),
  profile jsonb NOT NULL DEFAULT '{}',
  representative jsonb NOT NULL DEFAULT '{}',
  registration_number text,
  revision_requested boolean NOT NULL DEFAULT false,
  submitted_at timestamptz,
  submission_version integer NOT NULL DEFAULT 0,
  decision_note text
);
CREATE UNIQUE INDEX lender_onboarding_registration_number ON fintrust.lender_onboarding(registration_number)
  WHERE registration_number IS NOT NULL;

CREATE TABLE fintrust.lender_onboarding_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES fintrust.lender_onboarding,
  kind text NOT NULL,
  name text NOT NULL,
  mime text NOT NULL,
  content bytea NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 5242880),
  current_version boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX lender_document_current ON fintrust.lender_onboarding_documents(organization_id,kind)
  WHERE current_version;

CREATE TABLE fintrust.lender_onboarding_submissions (
  organization_id uuid NOT NULL REFERENCES fintrust.lender_onboarding,
  version integer NOT NULL,
  snapshot jsonb NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,version)
);

CREATE TABLE fintrust.email_otp_challenges (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES fintrust.users,
  email text NOT NULL,
  purpose text NOT NULL,
  digest bytea NOT NULL CHECK (octet_length(digest)=32),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  invalidated_at timestamptz,
  consumed_at timestamptz
);
CREATE INDEX email_otp_current ON fintrust.email_otp_challenges(user_id,purpose,created_at DESC);
CREATE TABLE fintrust.email_otp_limits (
  scope text NOT NULL,
  action text NOT NULL,
  happened_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX email_otp_limits_recent ON fintrust.email_otp_limits(scope,action,happened_at);

CREATE TABLE fintrust.lender_onboarding_mail (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient text NOT NULL,
  subject text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  retry_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lender_onboarding_mail_pending ON fintrust.lender_onboarding_mail(retry_at) WHERE sent_at IS NULL;

CREATE FUNCTION fintrust.mark_lender_onboarding_email_verified(challenge_id uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, fintrust AS $$
  WITH updated AS (
    UPDATE fintrust.users u SET email_verified_at=clock_timestamp()
      FROM fintrust.email_otp_challenges c
     WHERE c.id=challenge_id AND c.user_id=u.id AND c.email=lower(u.email)
       AND c.purpose='LENDER_EMAIL_VERIFICATION' AND c.consumed_at IS NOT NULL
       AND u.lender_onboarding_required AND u.kind='LENDER' AND u.email_verified_at IS NULL
    RETURNING u.id
  )
  SELECT EXISTS (SELECT 1 FROM updated)
$$;
REVOKE ALL ON FUNCTION fintrust.mark_lender_onboarding_email_verified(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fintrust.mark_lender_onboarding_email_verified(uuid) TO fintrust_runtime;
GRANT SELECT, INSERT, UPDATE ON fintrust.lender_onboarding, fintrust.lender_onboarding_documents,
  fintrust.email_otp_challenges, fintrust.lender_onboarding_mail TO fintrust_runtime;
GRANT SELECT, INSERT ON fintrust.lender_onboarding_submissions TO fintrust_runtime;
GRANT SELECT, INSERT, DELETE ON fintrust.email_otp_limits TO fintrust_runtime;
COMMIT;
