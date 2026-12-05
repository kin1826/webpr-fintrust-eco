BEGIN;
SET LOCAL ROLE fintrust_migrator;
SET LOCAL search_path = fintrust, pg_catalog;

CREATE TABLE applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id uuid NOT NULL REFERENCES borrowers,
  organization_id uuid NOT NULL REFERENCES organizations,
  package_id uuid NOT NULL,
  package_version_id uuid NOT NULL,
  fhs_assessment_id uuid NOT NULL,
  assessment_consent_id uuid NOT NULL,
  sharing_consent_id uuid NOT NULL,
  assessment_purpose text GENERATED ALWAYS AS ('ASSESSMENT') STORED,
  sharing_purpose text GENERATED ALWAYS AS ('LENDER_SHARE') STORED,
  payout_account_id uuid NOT NULL,
  amount_vnd bigint NOT NULL CHECK (amount_vnd BETWEEN 1 AND 9007199254740991),
  term_months integer NOT NULL CHECK (term_months>0),
  submitted_at timestamptz,
  FOREIGN KEY (package_version_id,package_id,organization_id) REFERENCES package_versions(id,package_id,organization_id),
  FOREIGN KEY (fhs_assessment_id,borrower_id) REFERENCES fhs_assessments(id,borrower_id),
  FOREIGN KEY (assessment_consent_id,borrower_id,assessment_purpose) REFERENCES consents(id,borrower_id,purpose),
  FOREIGN KEY (sharing_consent_id,borrower_id,organization_id,sharing_purpose) REFERENCES consents(id,borrower_id,recipient_org_id,purpose),
  FOREIGN KEY (payout_account_id,borrower_id) REFERENCES bank_accounts(id,borrower_id),
  UNIQUE (id,organization_id),
  UNIQUE (id,borrower_id),
  UNIQUE (id,package_version_id,amount_vnd,term_months),
  UNIQUE (id,payout_account_id,amount_vnd)
);

CREATE FUNCTION guard_application_snapshot() RETURNS trigger LANGUAGE plpgsql
SET search_path = fintrust, pg_catalog AS $$
DECLARE
  v package_versions;
  current_consents bigint;
BEGIN
  IF TG_OP='UPDATE' AND OLD.submitted_at IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Submitted application snapshot is immutable' USING ERRCODE='23514';
  END IF;
  IF NEW.submitted_at IS NULL THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.submitted_at IS NOT NULL THEN RETURN NEW; END IF;

  SELECT * INTO STRICT v FROM package_versions WHERE id=NEW.package_version_id FOR SHARE;
  IF v.status<>'PUBLISHED' OR v.published_at>statement_timestamp()
     OR v.expires_at<=statement_timestamp()
     OR NEW.amount_vnd NOT BETWEEN v.min_vnd AND v.max_vnd
     OR NEW.term_months NOT BETWEEN v.min_months AND v.max_months THEN
    RAISE EXCEPTION 'Package version is unavailable for this submission' USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM organizations
    WHERE id=NEW.organization_id AND status='ACTIVE' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organization is not active' USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM borrowers b JOIN bank_accounts a ON a.borrower_id=b.user_id
    WHERE b.user_id=NEW.borrower_id AND b.identity_status='VERIFIED'
      AND a.id=NEW.payout_account_id AND a.linked FOR SHARE OF b,a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Verified identity and linked recipient are required' USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM consents WHERE id IN (NEW.assessment_consent_id,NEW.sharing_consent_id)
    AND borrower_id=NEW.borrower_id AND revoked_at IS NULL
    AND granted_at<=statement_timestamp() AND expires_at>statement_timestamp()
    ORDER BY id FOR SHARE;
  GET DIAGNOSTICS current_consents = ROW_COUNT;
  IF current_consents<>2 THEN
    RAISE EXCEPTION 'Current assessment and sharing consents are required' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pin_application BEFORE INSERT OR UPDATE ON applications
FOR EACH ROW EXECUTE FUNCTION guard_application_snapshot();

CREATE TABLE assignments (
  application_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  member_id uuid NOT NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (application_id,organization_id) REFERENCES applications(id,organization_id),
  FOREIGN KEY (member_id,organization_id) REFERENCES members(id,organization_id)
);

CREATE TABLE assessment_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL UNIQUE REFERENCES applications,
  version text NOT NULL,
  reviewer_summary text NOT NULL,
  staff_summary text NOT NULL,
  components jsonb,
  generated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id,application_id)
);

CREATE FUNCTION guard_report_submission() RETURNS trigger LANGUAGE plpgsql
SET search_path = fintrust, pg_catalog AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM applications WHERE id=NEW.application_id AND submitted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Reports require a submitted application' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_report_submission BEFORE INSERT ON assessment_reports
FOR EACH ROW EXECUTE FUNCTION guard_report_submission();

CREATE TABLE admin_review_scopes (
  application_id uuid NOT NULL REFERENCES applications,
  admin_id uuid NOT NULL,
  admin_kind text GENERATED ALWAYS AS ('PLATFORM_ADMIN') STORED,
  FOREIGN KEY (admin_id,admin_kind) REFERENCES users(id,kind),
  PRIMARY KEY (application_id,admin_id)
);

CREATE TABLE admin_decisions (
  application_id uuid PRIMARY KEY,
  report_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('APPROVE','DECLINE')),
  reason text NOT NULL CHECK (length(btrim(reason))>0),
  decided_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (report_id,application_id) REFERENCES assessment_reports(id,application_id),
  FOREIGN KEY (application_id,actor_id) REFERENCES admin_review_scopes(application_id,admin_id),
  UNIQUE (application_id,decision)
);

CREATE FUNCTION guard_admin_decision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, fintrust, pg_temp AS $$
BEGIN
  PERFORM 1 FROM users WHERE id=NEW.actor_id AND kind='PLATFORM_ADMIN' AND status='ACTIVE' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active FinTrust Admin required' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_admin_actor BEFORE INSERT ON admin_decisions
FOR EACH ROW EXECUTE FUNCTION guard_admin_decision();

CREATE TABLE bank_decisions (
  application_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  actor_member_id uuid NOT NULL,
  admin_approval text GENERATED ALWAYS AS ('APPROVE') STORED,
  decision text NOT NULL CHECK (decision IN ('AGREE','DECLINE')),
  reason text NOT NULL CHECK (length(btrim(reason))>0),
  decided_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (application_id,organization_id) REFERENCES applications(id,organization_id),
  FOREIGN KEY (actor_member_id,organization_id) REFERENCES members(id,organization_id),
  FOREIGN KEY (application_id,admin_approval) REFERENCES admin_decisions(application_id,decision),
  UNIQUE (application_id,decision)
);

CREATE FUNCTION guard_bank_decision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, fintrust, pg_temp AS $$
BEGIN
  PERFORM 1 FROM members m
    JOIN organizations o ON o.id=m.organization_id
    JOIN users u ON u.id=m.user_id
    WHERE m.id=NEW.actor_member_id AND m.organization_id=NEW.organization_id
      AND m.role IN ('LENDER_OWNER','LENDER_MANAGER')
      AND m.status='ACTIVE' AND o.status='ACTIVE' AND u.status='ACTIVE'
    FOR SHARE OF m,o,u;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active Owner or Manager required' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_bank_actor BEFORE INSERT ON bank_decisions
FOR EACH ROW EXECUTE FUNCTION guard_bank_decision();

CREATE TABLE terms_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL,
  bank_agreement text GENERATED ALWAYS AS ('AGREE') STORED,
  version_no integer NOT NULL CHECK (version_no>0),
  package_version_id uuid NOT NULL,
  amount_vnd bigint NOT NULL,
  term_months integer NOT NULL,
  document_ref text NOT NULL,
  terms_payload jsonb NOT NULL,
  offered_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CHECK (expires_at>offered_at),
  FOREIGN KEY (application_id,bank_agreement) REFERENCES bank_decisions(application_id,decision),
  FOREIGN KEY (application_id,package_version_id,amount_vnd,term_months)
    REFERENCES applications(id,package_version_id,amount_vnd,term_months),
  UNIQUE (application_id,version_no),
  UNIQUE (id,application_id)
);

CREATE TABLE terms_acceptances (
  application_id uuid PRIMARY KEY,
  terms_version_id uuid NOT NULL,
  borrower_id uuid NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (terms_version_id,application_id) REFERENCES terms_versions(id,application_id),
  FOREIGN KEY (application_id,borrower_id) REFERENCES applications(id,borrower_id),
  UNIQUE (application_id,terms_version_id)
);

CREATE FUNCTION guard_terms_issue() RETURNS trigger LANGUAGE plpgsql
SET search_path = fintrust, pg_catalog AS $$
BEGIN
  PERFORM 1 FROM applications WHERE id=NEW.application_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM terms_acceptances WHERE application_id=NEW.application_id)
     OR EXISTS (SELECT 1 FROM terms_versions
          WHERE application_id=NEW.application_id AND version_no>=NEW.version_no) THEN
    RAISE EXCEPTION 'Terms version must advance before acceptance' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_terms_version BEFORE INSERT ON terms_versions
FOR EACH ROW EXECUTE FUNCTION guard_terms_issue();

CREATE FUNCTION guard_terms_acceptance() RETURNS trigger LANGUAGE plpgsql
SET search_path = fintrust, pg_catalog AS $$
DECLARE terms terms_versions;
BEGIN
  PERFORM 1 FROM applications WHERE id=NEW.application_id FOR UPDATE;
  SELECT * INTO STRICT terms FROM terms_versions WHERE id=NEW.terms_version_id;
  NEW.accepted_at := clock_timestamp();
  IF terms.application_id<>NEW.application_id OR NEW.accepted_at<terms.offered_at OR NEW.accepted_at>=terms.expires_at
     OR EXISTS (SELECT 1 FROM terms_versions t
       WHERE t.application_id=NEW.application_id AND t.version_no>terms.version_no) THEN
    RAISE EXCEPTION 'Terms are not current for this application' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_terms_time BEFORE INSERT ON terms_acceptances
FOR EACH ROW EXECUTE FUNCTION guard_terms_acceptance();

CREATE TABLE payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL,
  terms_version_id uuid NOT NULL,
  recipient_account_id uuid NOT NULL,
  amount_vnd bigint NOT NULL,
  request_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SENT','UNKNOWN','SUCCESS','FAILED','CANCELLED')),
  provider_reference text UNIQUE,
  reconciliation_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  FOREIGN KEY (application_id,terms_version_id) REFERENCES terms_acceptances(application_id,terms_version_id),
  FOREIGN KEY (application_id,recipient_account_id,amount_vnd) REFERENCES applications(id,payout_account_id,amount_vnd),
  CHECK (status<>'SUCCESS' OR (provider_reference IS NOT NULL AND confirmed_at IS NOT NULL))
);
CREATE UNIQUE INDEX one_live_or_successful_payout ON payouts(application_id)
  WHERE status IN ('PENDING','SENT','UNKNOWN','SUCCESS');

CREATE FUNCTION guard_payout_transition() RETURNS trigger LANGUAGE plpgsql
SET search_path = fintrust, pg_catalog AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'PENDING' THEN
      RAISE EXCEPTION 'New payout must be pending' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id,NEW.application_id,NEW.terms_version_id,NEW.recipient_account_id,NEW.amount_vnd,NEW.request_key,NEW.created_at)
     IS DISTINCT FROM
     (OLD.id,OLD.application_id,OLD.terms_version_id,OLD.recipient_account_id,OLD.amount_vnd,OLD.request_key,OLD.created_at) THEN
    RAISE EXCEPTION 'Payout identity and recipient are immutable' USING ERRCODE='23514';
  END IF;
  IF OLD.status IN ('SUCCESS','FAILED','CANCELLED') AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Payout is final' USING ERRCODE='23514';
  END IF;
  IF NEW.status=OLD.status THEN RETURN NEW; END IF;
  IF OLD.status='PENDING' AND NEW.status='SENT' THEN
    PERFORM 1 FROM bank_accounts WHERE id=NEW.recipient_account_id AND linked FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Reconnect the pinned recipient before sending payout' USING ERRCODE='23514';
    END IF;
  END IF;
  IF OLD.status='UNKNOWN' THEN
    IF NEW.status IN ('FAILED','SUCCESS') AND length(btrim(NEW.reconciliation_reference))>0 THEN RETURN NEW; END IF;
  ELSIF OLD.status='PENDING' AND NEW.status IN ('SENT','CANCELLED','FAILED') THEN RETURN NEW;
  ELSIF OLD.status='SENT' AND NEW.status IN ('UNKNOWN','SUCCESS','FAILED') THEN RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Invalid payout transition or missing reconciliation' USING ERRCODE='23514';
END $$;
CREATE TRIGGER check_payout_transition BEFORE INSERT OR UPDATE ON payouts
FOR EACH ROW EXECUTE FUNCTION guard_payout_transition();

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  application_id uuid NOT NULL REFERENCES applications,
  report_id uuid,
  event_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  FOREIGN KEY (report_id,application_id) REFERENCES assessment_reports(id,application_id),
  UNIQUE (user_id,event_key)
);

CREATE TABLE audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES users,
  organization_id uuid REFERENCES organizations,
  action text NOT NULL,
  target_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE idempotency_requests (
  actor_id uuid NOT NULL REFERENCES users,
  scope_key text NOT NULL,
  operation text NOT NULL,
  request_key text NOT NULL,
  request_hash bytea NOT NULL CHECK (octet_length(request_hash)=32),
  response jsonb NOT NULL,
  PRIMARY KEY (actor_id,scope_key,operation,request_key)
);

CREATE TABLE outbox_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications,
  event_key text NOT NULL UNIQUE,
  operation text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RUNNING','RETRY','DONE','DEAD')),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts>=0)
);

CREATE VIEW successful_payout_totals AS
SELECT b.user_id AS borrower_id, coalesce(sum(p.amount_vnd),0) AS total_disbursed_vnd
FROM borrowers b LEFT JOIN applications a ON a.borrower_id=b.user_id
LEFT JOIN payouts p ON p.application_id=a.id AND p.status='SUCCESS'
GROUP BY b.user_id;

CREATE VIEW staff_reports AS
SELECT r.id,r.application_id,r.version,r.generated_at,r.staff_summary,a.organization_id,x.member_id
FROM assessment_reports r JOIN applications a ON a.id=r.application_id
JOIN assignments x ON x.application_id=a.id
JOIN organizations o ON o.id=a.organization_id
JOIN members m ON m.id=x.member_id
JOIN users u ON u.id=m.user_id
WHERE m.role='LENDER_STAFF' AND m.status='ACTIVE' AND o.status='ACTIVE' AND u.status='ACTIVE';

COMMIT;
