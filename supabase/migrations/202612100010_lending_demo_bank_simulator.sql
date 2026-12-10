BEGIN;
SET LOCAL ROLE fintrust_migrator;

-- This ledger models the provider's side of a demo transfer. The simulator
-- commits its result before the lending service handles the acknowledgement.
CREATE TABLE fintrust.lending_bank_simulator_operations (
  provider_key text PRIMARY KEY CHECK (length(provider_key) BETWEEN 1 AND 160),
  operation text NOT NULL CHECK (operation IN ('PAYOUT','PAYMENT','AUTOPAY_FEE')),
  account_ref text NOT NULL CHECK (account_ref ~ '^[0-9a-f]{64}$'),
  amount_vnd bigint NOT NULL CHECK (amount_vnd BETWEEN 1 AND 9007199254740991),
  scenario text NOT NULL CHECK (scenario IN ('SUCCESS','FAILED','UNKNOWN','INSUFFICIENT_FUNDS')),
  provider_reference text NOT NULL UNIQUE,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

GRANT SELECT, INSERT ON fintrust.lending_bank_simulator_operations TO fintrust_runtime;
COMMIT;
