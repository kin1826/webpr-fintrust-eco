BEGIN;
SET LOCAL ROLE fintrust_migrator;

CREATE TABLE fintrust.lending_lookup_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid UNIQUE REFERENCES fintrust.lending_application_states(application_id),
  borrower_id uuid NOT NULL REFERENCES fintrust.borrowers(user_id),
  bank_id uuid,
  bank_name text,
  mode text NOT NULL CHECK (mode IN ('AUTOMATIC','MANUAL')),
  status text NOT NULL CHECK (status IN ('AWAITING_CONSENT','QUEUED','COMPLETED','NO_DATA','UNSUPPORTED','NO_ELIGIBLE_BANK','DENIED','REVOKED','EXPIRED','FAILED')),
  consent_status text NOT NULL CHECK (consent_status IN ('PENDING','GRANTED','DENIED','REVOKED','EXPIRED','NOT_REQUIRED')),
  scopes text[] NOT NULL CHECK (cardinality(scopes)>0 AND scopes <@ ARRAY['INCOME','EXPENSES','SAVINGS','RESERVE','DEBT','PAYMENT_HISTORY']::text[]),
  purpose text NOT NULL CHECK (length(purpose) BETWEEN 1 AND 300),
  requested_by uuid REFERENCES fintrust.users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '15 minutes',
  consent_at timestamptz,
  grant_source_id uuid REFERENCES fintrust.lending_lookup_requests(id),
  resolved_at timestamptz,
  consumed_at timestamptz,
  reason text,
  observations jsonb CHECK (observations IS NULL OR jsonb_typeof(observations)='object'),
  added_fields text[] NOT NULL DEFAULT '{}',
  CHECK (expires_at>created_at),
  CHECK ((mode='AUTOMATIC')=(application_id IS NOT NULL)),
  CHECK ((bank_id IS NULL)=(bank_name IS NULL)),
  CHECK (bank_id IS NOT NULL OR status='NO_ELIGIBLE_BANK')
);
CREATE INDEX lending_lookup_by_borrower ON fintrust.lending_lookup_requests(borrower_id,created_at DESC);
CREATE INDEX lending_lookup_pending ON fintrust.lending_lookup_requests(created_at)
WHERE status IN ('AWAITING_CONSENT','QUEUED');

CREATE TABLE fintrust.lending_lookup_rounds (
  application_id uuid NOT NULL REFERENCES fintrust.lending_application_states(application_id),
  round smallint NOT NULL CHECK (round BETWEEN 1 AND 2),
  borrower_id uuid NOT NULL,
  borrower_revision bigint NOT NULL CHECK (borrower_revision>0),
  policy_id uuid NOT NULL REFERENCES fintrust.lending_policies(id),
  lookup_request_id uuid NOT NULL REFERENCES fintrust.lending_lookup_requests(id),
  fts smallint CHECK (fts BETWEEN 0 AND 100),
  outcome text NOT NULL CHECK (outcome IN ('CONTRACT_PASS','CONTRACT_FAIL','DATA_REQUIRED')),
  reason_codes text[] NOT NULL,
  decision_fingerprint text NOT NULL CHECK (decision_fingerprint ~ '^[a-f0-9]{64}$'),
  proof_tx_hash text CHECK (proof_tx_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(application_id,round),
  FOREIGN KEY (borrower_id,borrower_revision) REFERENCES fintrust.lending_financial_states(borrower_id,revision)
);

CREATE FUNCTION fintrust.guard_lending_lookup_round() RETURNS trigger
LANGUAGE plpgsql SET search_path=fintrust,pg_catalog AS $$
DECLARE prior lending_lookup_rounds;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM lending_application_states a JOIN lending_lookup_requests l USING(application_id)
      WHERE a.application_id=NEW.application_id AND a.borrower_id=NEW.borrower_id
      AND a.policy_id=NEW.policy_id AND a.borrower_revision=NEW.borrower_revision AND l.id=NEW.lookup_request_id) THEN
    RAISE EXCEPTION 'Lookup round does not match the pinned application' USING ERRCODE='23514';
  END IF;
  IF NEW.round=2 THEN
    SELECT * INTO prior FROM lending_lookup_rounds WHERE application_id=NEW.application_id AND round=1;
    IF prior.round IS NULL OR prior.policy_id<>NEW.policy_id OR prior.borrower_revision>=NEW.borrower_revision
      OR NOT EXISTS (SELECT 1 FROM lending_lookup_requests WHERE id=NEW.lookup_request_id AND status='COMPLETED') THEN
      RAISE EXCEPTION 'Round 2 needs a completed lookup and a newer snapshot under the same policy' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION fintrust.guard_lending_lookup_round() FROM PUBLIC;
CREATE TRIGGER guard_lending_lookup_round BEFORE INSERT ON fintrust.lending_lookup_rounds
  FOR EACH ROW EXECUTE FUNCTION fintrust.guard_lending_lookup_round();

-- The sandbox owns its own data per institution. Institution keys resolve
-- to an existing lender organization or the deterministic ID of a linked bank.
CREATE TABLE fintrust.lending_lookup_sandbox_sources (
  source_key text PRIMARY KEY,
  supports_lookup boolean NOT NULL
);
INSERT INTO fintrust.lending_lookup_sandbox_sources VALUES
  ('org-hai-dang',true),('org-moc-anh',true),('org-ben-may',true),
  ('BIDV',true),('OCB',true),('VPBANK',false);

CREATE TABLE fintrust.lending_lookup_sandbox_observations (
  source_key text NOT NULL REFERENCES fintrust.lending_lookup_sandbox_sources(source_key),
  borrower_fixture_key text NOT NULL,
  observation jsonb NOT NULL CHECK (jsonb_typeof(observation)='object'),
  PRIMARY KEY(source_key,borrower_fixture_key)
);
INSERT INTO fintrust.lending_lookup_sandbox_observations VALUES
  ('org-hai-dang','user-borrower-1',
    '{"income":{"monthlyIncomeVnd":21000000},"savings":{"availableVnd":12000000,"score":70},"reserve":{"availableVnd":6000000,"score":60}}'),
  ('org-moc-anh','user-borrower-1',
    '{"debt":{"canonicalRef":"sandbox:ma:borrower-1:external-01","outstandingVnd":48000000,"monthlyObligationVnd":4000000,"remainingMonths":12},"paymentHistory":{"canonicalRef":"sandbox:ma:borrower-1:external-01","activeOverdueDays":0,"lateInstallments":2}}'),
  ('org-moc-anh','user-borrower-2',
    '{"debt":{"canonicalRef":"sandbox:ma:borrower-2:external-01","outstandingVnd":36000000,"monthlyObligationVnd":4000000,"remainingMonths":9},"paymentHistory":{"canonicalRef":"sandbox:ma:borrower-2:external-01","activeOverdueDays":0,"lateInstallments":0}}'),
  ('BIDV','user-borrower-1','{"savings":{"availableVnd":0,"score":0}}'),
  ('OCB','user-borrower-2','{"expenses":{"monthlyEssentialExpenseVnd":7500000}}');

ALTER TABLE fintrust.lending_financial_states
  ADD COLUMN lookup_request_id uuid UNIQUE REFERENCES fintrust.lending_lookup_requests(id),
  ADD COLUMN lookup_components jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(lookup_components)='object');

GRANT SELECT,INSERT ON fintrust.lending_lookup_requests,fintrust.lending_lookup_rounds TO fintrust_runtime;
GRANT UPDATE(status,consent_status,consent_at,resolved_at,consumed_at,reason,observations,added_fields)
  ON fintrust.lending_lookup_requests TO fintrust_runtime;
GRANT SELECT ON fintrust.lending_lookup_sandbox_sources,fintrust.lending_lookup_sandbox_observations TO fintrust_runtime;
GRANT UPDATE(borrower_revision,snapshot_issued_at,snapshot_expires_at) ON fintrust.lending_application_states TO fintrust_runtime;

COMMIT;
