BEGIN;
SET LOCAL ROLE fintrust_migrator;
CREATE SCHEMA fintrust;
REVOKE ALL ON SCHEMA fintrust FROM PUBLIC;
SET LOCAL search_path = fintrust, pg_catalog;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fixture_key text UNIQUE,
  auth_subject uuid UNIQUE,
  email text NOT NULL,
  email_verified_at timestamptz,
  display_name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('BORROWER','LENDER','PLATFORM_ADMIN')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','CLOSED')),
  CHECK (auth_subject IS NOT NULL OR email_verified_at IS NULL),
  UNIQUE (id, kind)
);
CREATE UNIQUE INDEX users_email_ci ON users (lower(email));

CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('BANK','FINANCE_COMPANY')),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PENDING_VERIFICATION','ACTIVE','REJECTED','SUSPENDED','CLOSED'))
);

CREATE TABLE members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations,
  user_id uuid NOT NULL,
  user_kind text GENERATED ALWAYS AS ('LENDER') STORED,
  role text NOT NULL CHECK (role IN ('LENDER_OWNER','LENDER_MANAGER','LENDER_STAFF')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED')),
  FOREIGN KEY (user_id,user_kind) REFERENCES users(id,kind),
  UNIQUE (organization_id,user_id),
  UNIQUE (id,organization_id)
);
CREATE UNIQUE INDEX one_active_owner ON members(organization_id) WHERE role='LENDER_OWNER' AND status='ACTIVE';

CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations,
  invited_by uuid NOT NULL,
  email text NOT NULL,
  token_hash bytea NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('LENDER_MANAGER','LENDER_STAFF')),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REVOKED','EXPIRED')),
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (invited_by,organization_id) REFERENCES members(id,organization_id)
);
CREATE UNIQUE INDEX one_pending_invitation ON invitations(organization_id,lower(email)) WHERE status='PENDING';

CREATE TABLE borrowers (
  user_id uuid PRIMARY KEY,
  user_kind text GENERATED ALWAYS AS ('BORROWER') STORED,
  identity_status text NOT NULL DEFAULT 'UNVERIFIED' CHECK (identity_status IN ('UNVERIFIED','RETRY_REQUIRED','VERIFIED')),
  identity_verified_at timestamptz,
  FOREIGN KEY (user_id,user_kind) REFERENCES users(id,kind),
  CHECK ((identity_status='VERIFIED') = (identity_verified_at IS NOT NULL))
);

CREATE TABLE consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id uuid NOT NULL REFERENCES borrowers,
  recipient_org_id uuid REFERENCES organizations,
  purpose text NOT NULL CHECK (purpose IN ('BANK_READ','CREDIT_READ','ASSESSMENT','LENDER_SHARE')),
  scopes text[] NOT NULL CHECK (cardinality(scopes)>0),
  policy_version text NOT NULL,
  granted_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at>granted_at),
  CHECK ((purpose='LENDER_SHARE') = (recipient_org_id IS NOT NULL)),
  UNIQUE (id,borrower_id,purpose),
  UNIQUE (id,borrower_id,recipient_org_id,purpose)
);

CREATE TABLE bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id uuid NOT NULL REFERENCES borrowers,
  account_mask text NOT NULL CHECK (account_mask ~ '^[*]{4}[0-9]{4}$'),
  linked boolean NOT NULL DEFAULT false,
  is_primary boolean NOT NULL DEFAULT false,
  CHECK (NOT is_primary OR linked),
  UNIQUE (id,borrower_id)
);
CREATE UNIQUE INDEX one_primary_account ON bank_accounts(borrower_id) WHERE is_primary;

CREATE TABLE financial_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id uuid NOT NULL REFERENCES borrowers,
  source_version text NOT NULL,
  captured_at timestamptz NOT NULL,
  synthetic_inputs jsonb NOT NULL,
  UNIQUE (id,borrower_id),
  UNIQUE (borrower_id,source_version)
);

CREATE TABLE fhs_models (
  version text PRIMARY KEY,
  scoring_rules jsonb,
  active boolean NOT NULL DEFAULT false,
  CHECK (NOT active OR scoring_rules IS NOT NULL)
);
CREATE TABLE fhs_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id uuid NOT NULL REFERENCES borrowers,
  snapshot_id uuid NOT NULL,
  model_version text NOT NULL REFERENCES fhs_models,
  readiness text NOT NULL CHECK (readiness IN ('READY','INSUFFICIENT_DATA')),
  score numeric CHECK (score BETWEEN 0 AND 100),
  assessed_at timestamptz NOT NULL,
  is_fixture boolean NOT NULL DEFAULT false,
  FOREIGN KEY (snapshot_id,borrower_id) REFERENCES financial_snapshots(id,borrower_id),
  CHECK ((readiness='READY') = (score IS NOT NULL)),
  UNIQUE (snapshot_id,model_version),
  UNIQUE (id,borrower_id)
);

CREATE TABLE packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations,
  code text NOT NULL UNIQUE,
  UNIQUE (id,organization_id)
);

CREATE TABLE package_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  version_no integer NOT NULL CHECK (version_no>0),
  name text NOT NULL,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','SUPERSEDED','WITHDRAWN')),
  min_vnd bigint NOT NULL CHECK (min_vnd>0),
  max_vnd bigint NOT NULL CHECK (max_vnd BETWEEN min_vnd AND 9007199254740991),
  min_months integer NOT NULL CHECK (min_months>0),
  max_months integer NOT NULL CHECK (max_months>=min_months),
  annual_interest_pct numeric NOT NULL CHECK (annual_interest_pct>=0 AND annual_interest_pct<'Infinity'::numeric),
  repayment_method text NOT NULL CHECK (repayment_method IN ('AMORTIZED_FIXED','EQUAL_PRINCIPAL')),
  published_at timestamptz,
  expires_at timestamptz,
  CHECK (status<>'PUBLISHED' OR published_at IS NOT NULL),
  CHECK (expires_at IS NULL OR published_at IS NULL OR expires_at>published_at),
  FOREIGN KEY (package_id,organization_id) REFERENCES packages(id,organization_id),
  UNIQUE (package_id,version_no),
  UNIQUE (id,package_id,organization_id)
);
CREATE UNIQUE INDEX one_published_version ON package_versions(package_id) WHERE status='PUBLISHED';

CREATE FUNCTION guard_published_version() RETURNS trigger LANGUAGE plpgsql
SET search_path = fintrust, pg_catalog AS $$
BEGIN
  IF OLD.published_at IS NOT NULL OR OLD.status<>'DRAFT' THEN
    IF TG_OP='DELETE' THEN
      RAISE EXCEPTION 'Published versions cannot be removed' USING ERRCODE='23514';
    END IF;
    IF (to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status')
       OR (NEW.status<>OLD.status AND NOT (OLD.status='PUBLISHED' AND NEW.status IN ('SUPERSEDED','WITHDRAWN'))) THEN
      RAISE EXCEPTION 'Published version contents are immutable' USING ERRCODE='23514';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER freeze_package_version BEFORE UPDATE OR DELETE ON package_versions
FOR EACH ROW EXECUTE FUNCTION guard_published_version();
COMMIT;
