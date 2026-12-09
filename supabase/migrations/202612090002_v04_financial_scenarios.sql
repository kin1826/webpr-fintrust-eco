BEGIN;
SET LOCAL ROLE fintrust_migrator;

CREATE TABLE fintrust.synthetic_financial_scenarios (
  code text NOT NULL CHECK (code ~ '^VN(0[1-9]|10)$'),
  version integer NOT NULL CHECK (version > 0),
  source text NOT NULL CHECK (source = 'FINTRUST_SYNTHETIC_VN'),
  description text NOT NULL,
  monthly_income_vnd bigint CHECK (monthly_income_vnd >= 0),
  monthly_income_history_vnd bigint[] NOT NULL DEFAULT '{}',
  monthly_essential_expense_vnd bigint CHECK (monthly_essential_expense_vnd >= 0),
  available_balance_vnd bigint CHECK (available_balance_vnd >= 0),
  monthly_debt_payment_vnd bigint CHECK (monthly_debt_payment_vnd >= 0),
  outstanding_debt_vnd bigint CHECK (outstanding_debt_vnd >= 0),
  payment_status text NOT NULL CHECK (payment_status IN ('ON_TIME','LATE','OVERDUE','NO_DEBT','UNKNOWN')),
  -- Last three months on record, oldest first. A NULL entry is a missing observation.
  payment_history_days_late integer[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (code,version),
  CHECK (0 <= ALL (monthly_income_history_vnd)),
  CHECK (0 <= ALL (payment_history_days_late))
);

COMMIT;
