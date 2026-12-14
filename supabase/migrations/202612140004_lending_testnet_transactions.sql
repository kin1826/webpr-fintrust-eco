BEGIN;
SET LOCAL ROLE fintrust_migrator;

CREATE TABLE fintrust.lending_testnet_transactions (
  operation_key text PRIMARY KEY,
  tx_hash text NOT NULL CHECK (tx_hash ~ '^[a-f0-9]{64}$'),
  envelope text NOT NULL,
  valid_from bigint NOT NULL,
  valid_until bigint NOT NULL CHECK (valid_until>valid_from)
);
GRANT SELECT,INSERT,UPDATE ON fintrust.lending_testnet_transactions TO fintrust_runtime;

COMMIT;
