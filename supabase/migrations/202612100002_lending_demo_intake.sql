BEGIN;
SET LOCAL ROLE fintrust_migrator;
SET LOCAL search_path = fintrust, pg_catalog;

CREATE FUNCTION valid_lending_rules(rules jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE WHEN jsonb_typeof(rules) <> 'object' THEN false ELSE
    rules ?& ARRAY['minCashFlow','minRepaymentCapacity','minSavings','minReserve','minIncomeStability',
                   'maxMonthlyObligationVnd','maxActiveOverdueDays','maxLateInstallments']
    AND rules - ARRAY['minCashFlow','minRepaymentCapacity','minSavings','minReserve','minIncomeStability',
                      'maxMonthlyObligationVnd','maxActiveOverdueDays','maxLateInstallments'] = '{}'::jsonb
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_each(rules) r
       WHERE NOT CASE
         WHEN r.value='null'::jsonb THEN r.key<>'maxMonthlyObligationVnd'
         WHEN jsonb_typeof(r.value)<>'number' OR r.value::text !~ '^(0|[1-9][0-9]*)$' THEN false
         WHEN r.key='maxMonthlyObligationVnd' THEN r.value::numeric BETWEEN 0 AND 9007199254740991
         WHEN r.key IN ('maxActiveOverdueDays','maxLateInstallments') THEN r.value::numeric BETWEEN 0 AND 4294967295
         ELSE r.value::numeric BETWEEN 0 AND 100
       END
    )
  END
$$;

CREATE TABLE lending_package_drafts (
  package_version_id uuid PRIMARY KEY REFERENCES package_versions,
  expectations text CHECK (length(expectations)<=1000),
  disbursement_mode text NOT NULL CHECK (disbursement_mode IN ('AUTO','MANUAL')),
  rules jsonb NOT NULL CHECK (valid_lending_rules(rules))
);

-- Insert-only. The row both records the policy and proves the publication and
-- (when AUTO) delegation confirmations. Sync has its own mutable record.
CREATE TABLE lending_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_version_id uuid NOT NULL UNIQUE,
  package_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  version_number integer NOT NULL CHECK (version_number>0),
  document_version text NOT NULL CHECK (document_version='LENDING-DEMO-POLICY-1'),
  disbursement_mode text NOT NULL CHECK (disbursement_mode IN ('AUTO','MANUAL')),
  expectations text CHECK (length(expectations)<=1000),
  rules jsonb NOT NULL CHECK (valid_lending_rules(rules)),
  min_fhs integer NOT NULL CHECK (min_fhs BETWEEN 0 AND 100),
  automatic_delegation_accepted boolean NOT NULL,
  confirmed_by uuid NOT NULL REFERENCES users,
  confirmed_member_id uuid NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (automatic_delegation_accepted=(disbursement_mode='AUTO')),
  FOREIGN KEY (package_version_id,package_id,organization_id)
    REFERENCES package_versions(id,package_id,organization_id),
  FOREIGN KEY (confirmed_member_id,organization_id) REFERENCES members(id,organization_id),
  UNIQUE (id,package_version_id),
  UNIQUE (package_id,version_number)
);

CREATE TABLE lending_policy_sync (
  policy_id uuid PRIMARY KEY REFERENCES lending_policies,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SYNCED','RETRY')),
  available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  lease_token uuid,
  lease_expires_at timestamptz,
  deployment_ref text,
  confirmed_at timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts>=0),
  last_error text,
  CHECK ((lease_token IS NULL)=(lease_expires_at IS NULL)),
  CHECK ((status='SYNCED')=(confirmed_at IS NOT NULL)),
  CHECK (status<>'SYNCED' OR (deployment_ref IS NOT NULL AND lease_token IS NULL AND last_error IS NULL))
);
CREATE INDEX lending_sync_ready ON lending_policy_sync(available_at,policy_id) WHERE status<>'SYNCED';

CREATE FUNCTION guard_lending_policy_confirmation() RETURNS trigger
LANGUAGE plpgsql SET search_path = fintrust, pg_catalog AS $$
BEGIN
  PERFORM 1 FROM package_versions v JOIN lending_package_drafts d ON d.package_version_id=v.id
    JOIN members m ON (m.id,m.organization_id)=(NEW.confirmed_member_id,v.organization_id)
    WHERE v.id=NEW.package_version_id AND v.status='DRAFT'
      AND (v.version_no,v.min_fhs,d.disbursement_mode,d.rules)=(NEW.version_number,NEW.min_fhs,NEW.disbursement_mode,NEW.rules)
      AND d.expectations IS NOT DISTINCT FROM NEW.expectations
      AND m.user_id=NEW.confirmed_by AND m.status='ACTIVE' AND m.role IN ('LENDER_OWNER','LENDER_MANAGER')
    FOR UPDATE OF v;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lending policy must match an authorized, editable draft' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER verify_lending_policy BEFORE INSERT ON lending_policies
  FOR EACH ROW EXECUTE FUNCTION guard_lending_policy_confirmation();

CREATE FUNCTION guard_lending_package_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = fintrust, pg_catalog AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM lending_policies WHERE package_version_id=OLD.id) THEN
    IF TG_OP='DELETE' THEN
      RAISE EXCEPTION 'Confirmed lending terms cannot be removed' USING ERRCODE='23514';
    END IF;
    IF (to_jsonb(NEW)-ARRAY['status','published_at']) IS DISTINCT FROM
       (to_jsonb(OLD)-ARRAY['status','published_at']) THEN
      RAISE EXCEPTION 'Confirmed lending terms are immutable' USING ERRCODE='23514';
    END IF;
    IF NEW.status='PUBLISHED' AND OLD.status<>'PUBLISHED' AND NOT EXISTS (
      SELECT 1 FROM lending_policies p JOIN lending_policy_sync s ON s.policy_id=p.id
       WHERE p.package_version_id=OLD.id AND s.status='SYNCED'
    ) THEN
      RAISE EXCEPTION 'Lending rules must be synchronized before publication' USING ERRCODE='23514';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER freeze_lending_version BEFORE UPDATE OR DELETE ON package_versions
  FOR EACH ROW EXECUTE FUNCTION guard_lending_package_version();

CREATE FUNCTION guard_lending_package_draft() RETURNS trigger
LANGUAGE plpgsql SET search_path = fintrust, pg_catalog AS $$
DECLARE
  pinned_version uuid := CASE WHEN TG_OP='DELETE' THEN OLD.package_version_id ELSE NEW.package_version_id END;
BEGIN
  PERFORM 1 FROM package_versions WHERE id=pinned_version AND status='DRAFT' FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM lending_policies WHERE package_version_id=pinned_version)
     OR (TG_OP='UPDATE' AND NEW.package_version_id<>OLD.package_version_id) THEN
    RAISE EXCEPTION 'Lending draft is no longer editable' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER freeze_lending_draft BEFORE INSERT OR UPDATE OR DELETE ON lending_package_drafts
  FOR EACH ROW EXECUTE FUNCTION guard_lending_package_draft();

CREATE TABLE lending_obligation_sources (
  borrower_id uuid NOT NULL REFERENCES borrowers,
  source text NOT NULL CHECK (source IN ('FINTRUST','BANK')),
  source_ref text NOT NULL CHECK (length(source_ref) BETWEEN 1 AND 200),
  canonical_ref text NOT NULL CHECK (length(canonical_ref) BETWEEN 1 AND 200),
  outstanding_vnd bigint NOT NULL CHECK (outstanding_vnd BETWEEN 0 AND 9007199254740991),
  monthly_obligation_vnd bigint NOT NULL CHECK (monthly_obligation_vnd BETWEEN 0 AND 9007199254740991),
  scoring_payment_vnd bigint NOT NULL CHECK (scoring_payment_vnd BETWEEN 0 AND 9007199254740991),
  active_overdue_days bigint NOT NULL CHECK (active_overdue_days BETWEEN 0 AND 4294967295),
  late_installments bigint NOT NULL CHECK (late_installments BETWEEN 0 AND 4294967295),
  observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (active_overdue_days=0 OR late_installments>0),
  PRIMARY KEY (borrower_id,source,source_ref)
);

CREATE TABLE lending_financial_states (
  borrower_id uuid NOT NULL REFERENCES borrowers,
  revision bigint NOT NULL CHECK (revision>0),
  bank_snapshot_id uuid NOT NULL,
  assessment_id uuid NOT NULL,
  model_version text NOT NULL REFERENCES fhs_models,
  source_items jsonb NOT NULL CHECK (jsonb_typeof(source_items)='array'),
  outstanding_vnd bigint NOT NULL CHECK (outstanding_vnd BETWEEN 0 AND 9007199254740991),
  monthly_obligation_vnd bigint NOT NULL CHECK (monthly_obligation_vnd BETWEEN 0 AND 9007199254740991),
  active_overdue_days bigint NOT NULL CHECK (active_overdue_days BETWEEN 0 AND 4294967295),
  late_installments bigint NOT NULL CHECK (late_installments BETWEEN 0 AND 4294967295),
  cash_flow_score smallint NOT NULL CHECK (cash_flow_score BETWEEN 0 AND 100),
  repayment_capacity_score smallint NOT NULL CHECK (repayment_capacity_score BETWEEN 0 AND 100),
  fhs_total smallint NOT NULL CHECK (fhs_total=(7*cash_flow_score+3*repayment_capacity_score+5)/10),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (active_overdue_days=0 OR late_installments>0),
  PRIMARY KEY (borrower_id,revision),
  FOREIGN KEY (bank_snapshot_id,borrower_id) REFERENCES financial_snapshots(id,borrower_id),
  FOREIGN KEY (assessment_id,borrower_id) REFERENCES fhs_assessments(id,borrower_id)
);

ALTER TABLE applications ADD CONSTRAINT lending_application_version_key UNIQUE (id,package_version_id);
CREATE TABLE lending_application_states (
  application_id uuid PRIMARY KEY,
  borrower_id uuid NOT NULL,
  package_version_id uuid NOT NULL,
  policy_id uuid NOT NULL,
  borrower_revision bigint NOT NULL,
  proposed_monthly_payment_vnd bigint NOT NULL CHECK (proposed_monthly_payment_vnd BETWEEN 1 AND 9007199254740991),
  status text NOT NULL DEFAULT 'ANALYZING' CHECK (status IN (
    'ANALYZING','WAITING_FINTRUST_ADMIN','FINTRUST_DECLINED','PENDING_BANK_CONFIRMATION','BANK_DECLINED',
    'AWAITING_TERMS_ACCEPTANCE','TERMS_EXPIRED','PAYOUT_PENDING','PAYOUT_UNKNOWN','PAYOUT_FAILED','DISBURSED','CANCELLED')),
  processing_status text NOT NULL DEFAULT 'QUEUED' CHECK (processing_status IN (
    'QUEUED','EVALUATING','DATA_REQUIRED','RPC_RETRY','REPORT_PENDING','COMPLETE')),
  outcome text CHECK (outcome IN ('CONTRACT_PASS','CONTRACT_FAIL','FLOOR_NOT_MET')),
  reason_codes text[],
  assessed_at timestamptz,
  handed_off_at timestamptz,
  closed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((outcome IS NULL)=(assessed_at IS NULL)),
  CHECK ((outcome IS NULL)=(reason_codes IS NULL)),
  CHECK (outcome IS DISTINCT FROM 'CONTRACT_PASS' OR cardinality(reason_codes)=0),
  CHECK (closed_at IS NULL OR status IN ('FINTRUST_DECLINED','BANK_DECLINED','TERMS_EXPIRED','DISBURSED','CANCELLED')),
  FOREIGN KEY (application_id,borrower_id) REFERENCES applications(id,borrower_id),
  FOREIGN KEY (application_id,package_version_id) REFERENCES applications(id,package_version_id),
  FOREIGN KEY (policy_id,package_version_id) REFERENCES lending_policies(id,package_version_id),
  FOREIGN KEY (borrower_id,borrower_revision) REFERENCES lending_financial_states(borrower_id,revision)
);
CREATE UNIQUE INDEX one_open_lending_application ON lending_application_states(borrower_id) WHERE closed_at IS NULL;
CREATE INDEX applications_submitted_by_borrower ON applications(borrower_id) WHERE submitted_at IS NOT NULL;

REVOKE ALL ON FUNCTION valid_lending_rules(jsonb), guard_lending_policy_confirmation(),
  guard_lending_package_version(), guard_lending_package_draft() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION valid_lending_rules(jsonb) TO fintrust_runtime;
GRANT SELECT, INSERT ON lending_policies, lending_financial_states, lending_application_states,
  lending_package_drafts, lending_policy_sync TO fintrust_runtime;
GRANT UPDATE (expectations,disbursement_mode,rules) ON lending_package_drafts TO fintrust_runtime;
GRANT UPDATE (status,available_at,lease_token,lease_expires_at,deployment_ref,confirmed_at,attempts,last_error)
  ON lending_policy_sync TO fintrust_runtime;
GRANT UPDATE (status,processing_status,outcome,reason_codes,assessed_at,handed_off_at,closed_at,updated_at)
  ON lending_application_states TO fintrust_runtime;
GRANT SELECT, INSERT, UPDATE ON lending_obligation_sources TO fintrust_runtime;

COMMIT;
