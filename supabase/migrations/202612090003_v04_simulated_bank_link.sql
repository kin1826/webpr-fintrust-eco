BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.synthetic_financial_scenarios
  ADD COLUMN source_date date,
  ADD COLUMN has_debt boolean,
  ADD COLUMN remaining_debt_months integer,
  ADD CONSTRAINT synthetic_debt_consistency CHECK ((
    (has_debt IS NULL AND outstanding_debt_vnd IS NULL AND remaining_debt_months IS NULL)
    OR (has_debt IS FALSE AND outstanding_debt_vnd=0 AND remaining_debt_months=0)
    OR (has_debt IS TRUE AND outstanding_debt_vnd>0 AND remaining_debt_months>0)
  ) IS TRUE) NOT VALID;

CREATE TABLE fintrust.demo_banks (
  code text PRIMARY KEY,
  name text NOT NULL,
  display_order integer NOT NULL
);
CREATE TABLE fintrust.demo_bank_accounts (
  ref text PRIMARY KEY,
  bank_code text NOT NULL REFERENCES fintrust.demo_banks(code),
  account_number text NOT NULL CHECK (account_number ~ '^[0-9]{10}$'),
  scenario_code text NOT NULL,
  dataset_version integer NOT NULL,
  label text NOT NULL,
  UNIQUE (bank_code, account_number),
  FOREIGN KEY (scenario_code,dataset_version) REFERENCES fintrust.synthetic_financial_scenarios(code,version)
);

ALTER TABLE fintrust.bank_accounts
  ADD COLUMN demo_account_ref text REFERENCES fintrust.demo_bank_accounts(ref),
  ADD CONSTRAINT borrower_demo_account UNIQUE (borrower_id,demo_account_ref);

ALTER TABLE fintrust.financial_snapshots DROP CONSTRAINT mock_snapshot_provenance,
  ADD CONSTRAINT mock_snapshot_provenance CHECK (
    (bank_account_id IS NULL AND bank_read_consent_id IS NULL
      AND source_version NOT LIKE 'mock-bank-v1:%' AND source_version NOT LIKE 'demo-bank-v1:%')
    OR (bank_account_id IS NOT NULL AND bank_read_consent_id IS NOT NULL
      AND source_version IN ('mock-bank-v1:' || bank_account_id::text, 'demo-bank-v1:' || bank_read_consent_id::text))
  ),
  ADD CONSTRAINT bank_snapshot_ownership UNIQUE (id,borrower_id,bank_account_id,bank_read_consent_id);

CREATE OR REPLACE FUNCTION fintrust.require_mock_snapshot_consent() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, fintrust AS $$
BEGIN
  IF NEW.bank_read_consent_id IS NOT NULL THEN
    PERFORM 1 FROM fintrust.consents c JOIN fintrust.bank_accounts a
      ON a.id=NEW.bank_account_id AND a.borrower_id=c.borrower_id
     WHERE c.id=NEW.bank_read_consent_id AND c.borrower_id=NEW.borrower_id AND c.purpose='BANK_READ'
       AND (
         (a.demo_account_ref IS NULL AND c.policy_version='DEMO-1'
           AND c.scopes @> ARRAY['balances','transactions']::text[] AND NEW.source_version LIKE 'mock-bank-v1:%')
         OR (a.demo_account_ref IS NOT NULL AND c.policy_version='FINTRUST-BANK-DEMO-1'
           AND c.scopes @> ARRAY['monthlyEssentialExpenseVnd','hasDebt','outstandingDebtVnd','remainingDebtMonths','monthlyIncomeVnd']::text[]
           AND NEW.source_version LIKE 'demo-bank-v1:%')
       )
       AND c.revoked_at IS NULL AND c.granted_at<=NEW.captured_at AND c.expires_at>NEW.captured_at
       AND c.granted_at<=statement_timestamp() AND c.expires_at>statement_timestamp()
       FOR SHARE OF c;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Active mock bank consent is required before snapshot' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TABLE fintrust.demo_bank_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id uuid NOT NULL REFERENCES fintrust.borrowers(user_id),
  account_id uuid NOT NULL,
  consent_id uuid NOT NULL UNIQUE,
  snapshot_id uuid NOT NULL UNIQUE,
  linked_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  UNIQUE (id,borrower_id),
  FOREIGN KEY (snapshot_id,borrower_id,account_id,consent_id)
    REFERENCES fintrust.financial_snapshots(id,borrower_id,bank_account_id,bank_read_consent_id)
);
CREATE INDEX demo_bank_link_history ON fintrust.demo_bank_links(borrower_id,linked_at DESC,id DESC);

CREATE TABLE fintrust.demo_bank_link_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id uuid NOT NULL REFERENCES fintrust.borrowers(user_id),
  demo_account_ref text NOT NULL REFERENCES fintrust.demo_bank_accounts(ref),
  identity_profile_version integer NOT NULL CHECK (identity_profile_version>=0),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT (statement_timestamp()+interval '15 minutes'),
  cancelled_at timestamptz,
  link_id uuid,
  FOREIGN KEY (link_id,borrower_id) REFERENCES fintrust.demo_bank_links(id,borrower_id),
  CHECK (expires_at>created_at),
  CHECK (cancelled_at IS NULL OR (link_id IS NULL AND cancelled_at>=created_at AND cancelled_at<expires_at))
);
CREATE INDEX demo_bank_link_session_history ON fintrust.demo_bank_link_sessions(borrower_id,created_at DESC,id DESC);

GRANT SELECT ON fintrust.synthetic_financial_scenarios,fintrust.demo_banks,fintrust.demo_bank_accounts TO fintrust_runtime;
GRANT SELECT,INSERT ON fintrust.demo_bank_links,fintrust.demo_bank_link_sessions TO fintrust_runtime;
GRANT UPDATE (link_id,cancelled_at) ON fintrust.demo_bank_link_sessions TO fintrust_runtime;

COMMIT;
