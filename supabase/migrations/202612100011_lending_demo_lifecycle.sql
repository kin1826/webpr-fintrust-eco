BEGIN;
SET LOCAL ROLE fintrust_migrator;
SET LOCAL search_path = fintrust, pg_catalog;

-- Intake controls are separate from identity/organization review status.
ALTER TABLE organizations ADD COLUMN lending_status text NOT NULL DEFAULT 'ACTIVE'
  CHECK (lending_status IN ('ACTIVE','PAUSED','STOPPED'));

CREATE TABLE lending_bank_authorizations (
  application_id uuid PRIMARY KEY REFERENCES lending_application_states,
  organization_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('AGREE','DECLINE')),
  source text NOT NULL CHECK (source IN ('BANK_MEMBER','BANK_DELEGATION','CONTRACT_AUTOMATION')),
  actor_member_id uuid,
  reason text NOT NULL CHECK (length(btrim(reason))>0 AND length(reason)<=1000),
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (application_id,organization_id) REFERENCES applications(id,organization_id),
  FOREIGN KEY (actor_member_id,organization_id) REFERENCES members(id,organization_id),
  CHECK ((source='BANK_MEMBER')=(actor_member_id IS NOT NULL))
);

CREATE TABLE lending_terms_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL UNIQUE REFERENCES lending_application_states,
  version_no integer NOT NULL DEFAULT 1 CHECK (version_no>0),
  package_version_id uuid NOT NULL,
  amount_vnd bigint NOT NULL CHECK (amount_vnd BETWEEN 1 AND 9007199254740991),
  term_months integer NOT NULL CHECK (term_months>0),
  annual_interest_pct numeric NOT NULL CHECK (annual_interest_pct>=0),
  repayment_method text NOT NULL CHECK (repayment_method IN ('AMORTIZED_FIXED','EQUAL_PRINCIPAL')),
  document_ref text NOT NULL,
  terms_payload jsonb NOT NULL CHECK (jsonb_typeof(terms_payload)='object'),
  offered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  CHECK (expires_at>offered_at),
  FOREIGN KEY (application_id,package_version_id,amount_vnd,term_months)
    REFERENCES applications(id,package_version_id,amount_vnd,term_months),
  UNIQUE (id,application_id)
);

CREATE TABLE lending_terms_acceptances (
  application_id uuid PRIMARY KEY,
  terms_version_id uuid NOT NULL,
  borrower_id uuid NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (terms_version_id,application_id) REFERENCES lending_terms_versions(id,application_id),
  FOREIGN KEY (application_id,borrower_id) REFERENCES applications(id,borrower_id),
  UNIQUE (terms_version_id,application_id)
);

CREATE TABLE lending_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL UNIQUE REFERENCES lending_application_states,
  terms_version_id uuid NOT NULL,
  recipient_account_id uuid NOT NULL,
  amount_vnd bigint NOT NULL CHECK (amount_vnd BETWEEN 1 AND 9007199254740991),
  provider_key text NOT NULL UNIQUE CHECK (length(provider_key) BETWEEN 1 AND 160),
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','SENT','UNKNOWN','SUCCESS','FAILED','CANCELLED')),
  provider_reference text UNIQUE,
  scenario text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  confirmed_at timestamptz,
  FOREIGN KEY (terms_version_id,application_id) REFERENCES lending_terms_acceptances(terms_version_id,application_id),
  FOREIGN KEY (application_id,recipient_account_id,amount_vnd) REFERENCES applications(id,payout_account_id,amount_vnd),
  CHECK (status<>'SUCCESS' OR (provider_reference IS NOT NULL AND confirmed_at IS NOT NULL))
);

CREATE TABLE lending_loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL UNIQUE REFERENCES lending_application_states,
  borrower_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  policy_id uuid NOT NULL,
  package_version_id uuid NOT NULL,
  principal_vnd bigint NOT NULL CHECK (principal_vnd BETWEEN 1 AND 9007199254740991),
  term_months integer NOT NULL CHECK (term_months>0),
  annual_interest_pct numeric NOT NULL CHECK (annual_interest_pct>=0),
  repayment_method text NOT NULL CHECK (repayment_method IN ('AMORTIZED_FIXED','EQUAL_PRINCIPAL')),
  opened_financial_revision bigint NOT NULL CHECK (opened_financial_revision>0),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SETTLED','CANCELLED')),
  disbursed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  settled_at timestamptz,
  FOREIGN KEY (application_id,borrower_id) REFERENCES applications(id,borrower_id),
  FOREIGN KEY (application_id,organization_id) REFERENCES applications(id,organization_id),
  FOREIGN KEY (policy_id,package_version_id) REFERENCES lending_policies(id,package_version_id),
  CHECK ((status='SETTLED')=(settled_at IS NOT NULL))
);
CREATE INDEX lending_loans_org_status ON lending_loans(organization_id,status);

CREATE TABLE lending_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES lending_loans,
  installment_no integer NOT NULL CHECK (installment_no>0),
  due_date date NOT NULL,
  principal_vnd bigint NOT NULL CHECK (principal_vnd BETWEEN 1 AND 9007199254740991),
  interest_vnd bigint NOT NULL CHECK (interest_vnd BETWEEN 0 AND 9007199254740991),
  amount_vnd bigint NOT NULL CHECK (amount_vnd=principal_vnd+interest_vnd),
  status text NOT NULL DEFAULT 'DUE' CHECK (status IN ('DUE','OVERDUE','PAID')),
  paid_at timestamptz,
  paid_amount_vnd bigint CHECK (paid_amount_vnd BETWEEN 1 AND 9007199254740991),
  payment_id uuid,
  overdue_days integer NOT NULL DEFAULT 0 CHECK (overdue_days BETWEEN 0 AND 100000),
  UNIQUE (loan_id,installment_no),
  UNIQUE (id,loan_id),
  CHECK ((status='PAID')=(paid_at IS NOT NULL AND paid_amount_vnd IS NOT NULL))
);
CREATE INDEX lending_installments_due ON lending_installments(due_date,status);

CREATE TABLE lending_commissions (
  application_id uuid PRIMARY KEY REFERENCES lending_loans(application_id),
  organization_id uuid NOT NULL,
  loan_id uuid NOT NULL UNIQUE REFERENCES lending_loans,
  amount_vnd bigint NOT NULL CHECK (amount_vnd BETWEEN 0 AND 9007199254740991),
  basis_points integer NOT NULL DEFAULT 50 CHECK (basis_points=50),
  provider_reference text NOT NULL,
  status text NOT NULL DEFAULT 'ACCRUED' CHECK (status IN ('ACCRUED','RECEIVED','REVERSED')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE lending_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES lending_loans,
  application_id uuid NOT NULL REFERENCES lending_application_states,
  borrower_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  installment_id uuid,
  kind text NOT NULL CHECK (kind IN ('MANUAL','AUTOPAY','AUTOPAY_FEE')),
  provider_key text NOT NULL UNIQUE CHECK (length(provider_key) BETWEEN 1 AND 160),
  amount_vnd bigint NOT NULL CHECK (amount_vnd BETWEEN 1 AND 9007199254740991),
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','SUCCESS','UNKNOWN','FAILED','INSUFFICIENT_FUNDS')),
  provider_reference text,
  failure_code text,
  attempted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  failed_at timestamptz,
  confirmed_at timestamptz,
  FOREIGN KEY (installment_id,loan_id) REFERENCES lending_installments(id,loan_id),
  FOREIGN KEY (application_id,borrower_id) REFERENCES applications(id,borrower_id),
  FOREIGN KEY (application_id,organization_id) REFERENCES applications(id,organization_id),
  CHECK ((kind='AUTOPAY_FEE')=(installment_id IS NULL)),
  CHECK ((status='SUCCESS')=(confirmed_at IS NOT NULL))
);
CREATE UNIQUE INDEX lending_one_inflight_installment_payment
  ON lending_payments(installment_id) WHERE installment_id IS NOT NULL AND status IN ('PENDING','UNKNOWN');
ALTER TABLE lending_installments ADD FOREIGN KEY (payment_id) REFERENCES lending_payments(id);

CREATE TABLE lending_autopay_agreements (
  loan_id uuid PRIMARY KEY REFERENCES lending_loans,
  borrower_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  fee_vnd bigint NOT NULL DEFAULT 19000 CHECK (fee_vnd=19000),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACTIVE','CANCELLED')),
  authorized_at timestamptz,
  cancelled_at timestamptz,
  fee_payment_id uuid REFERENCES lending_payments,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (status<>'ACTIVE' OR authorized_at IS NOT NULL),
  CHECK (status<>'CANCELLED' OR cancelled_at IS NOT NULL)
);

CREATE TABLE lending_demo_clock (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  offset_days integer NOT NULL DEFAULT 0 CHECK (offset_days BETWEEN -3650 AND 3650),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO lending_demo_clock(singleton) VALUES(true) ON CONFLICT DO NOTHING;

CREATE FUNCTION lending_business_date() RETURNS date
LANGUAGE sql STABLE SET search_path = fintrust, pg_catalog AS $$
  SELECT (statement_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
    + coalesce((SELECT offset_days FROM lending_demo_clock WHERE singleton),0)
$$;

CREATE TABLE lending_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES lending_loans,
  installment_id uuid NOT NULL,
  application_id uuid NOT NULL REFERENCES lending_application_states,
  user_id uuid NOT NULL REFERENCES users,
  code text NOT NULL CHECK (code IN ('FREE_T3','FREE_T1','AUTOPAY_T10','AUTOPAY_T5',
    'AUTOPAY_T3','AUTOPAY_T1','AUTOPAY_DUE','AUTOPAY_INSUFFICIENT','LATE')),
  business_day date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (installment_id,code,business_day),
  FOREIGN KEY (installment_id,loan_id) REFERENCES lending_installments(id,loan_id)
);

CREATE TABLE lending_lifecycle_proofs (
  proof_key text PRIMARY KEY CHECK (length(proof_key) BETWEEN 1 AND 200),
  kind text NOT NULL CHECK (kind IN ('DISBURSEMENT','OVERDUE_DAY')),
  application_id uuid NOT NULL REFERENCES lending_application_states,
  loan_id uuid NOT NULL REFERENCES lending_loans,
  installment_id uuid,
  business_day date,
  proof_ref text NOT NULL CHECK (proof_ref ~ '^[a-f0-9]{64}$'),
  digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((kind='OVERDUE_DAY')=(business_day IS NOT NULL AND installment_id IS NOT NULL))
);

CREATE TABLE lending_daily_runs (
  business_day date PRIMARY KEY,
  processed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  reminders integer NOT NULL DEFAULT 0 CHECK (reminders>=0),
  overdue_proofs integer NOT NULL DEFAULT 0 CHECK (overdue_proofs>=0),
  autopay_attempts integer NOT NULL DEFAULT 0 CHECK (autopay_attempts>=0)
);

GRANT UPDATE (lending_status) ON organizations TO fintrust_runtime;
GRANT SELECT, INSERT, UPDATE ON lending_bank_authorizations,lending_terms_versions,
  lending_terms_acceptances,lending_payouts,lending_loans,lending_installments,
  lending_commissions,lending_payments,lending_autopay_agreements,lending_reminders,
  lending_lifecycle_proofs,lending_daily_runs TO fintrust_runtime;
GRANT SELECT, INSERT, UPDATE ON lending_demo_clock TO fintrust_runtime;
REVOKE ALL ON FUNCTION lending_business_date() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lending_business_date() TO fintrust_runtime;

COMMIT;
