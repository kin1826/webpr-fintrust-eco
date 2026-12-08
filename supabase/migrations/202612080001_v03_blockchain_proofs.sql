BEGIN;
SET LOCAL ROLE fintrust_migrator;

CREATE TABLE fintrust.blockchain_proofs (
  application_id uuid NOT NULL REFERENCES fintrust.applications,
  proof_version integer NOT NULL CHECK (proof_version > 0),
  proof_ref bytea NOT NULL UNIQUE CHECK (octet_length(proof_ref) = 32),
  snapshot jsonb NOT NULL,
  salt bytea NOT NULL CHECK (octet_length(salt) = 32),
  digest bytea NOT NULL CHECK (octet_length(digest) = 32),
  network text NOT NULL CHECK (network IN ('testnet', 'mock')),
  contract_id text NOT NULL,
  job_id uuid NOT NULL UNIQUE REFERENCES fintrust.outbox_jobs,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CONFIRMED', 'FAILED')),
  tx_hash text CHECK (tx_hash ~ '^[0-9a-f]{64}$'),
  tx_envelope text,
  tx_valid_from bigint,
  tx_valid_until bigint,
  ledger bigint CHECK (ledger > 0),
  confirmed_at timestamptz,
  last_error text,
  PRIMARY KEY (application_id, proof_version),
  CHECK ((tx_envelope IS NULL AND tx_valid_from IS NULL AND tx_valid_until IS NULL)
      OR (tx_hash IS NOT NULL AND tx_envelope IS NOT NULL AND tx_valid_from IS NOT NULL
          AND tx_valid_until IS NOT NULL AND tx_valid_until > tx_valid_from)),
  CHECK ((status = 'CONFIRMED' AND confirmed_at IS NOT NULL AND ledger IS NOT NULL AND tx_hash IS NOT NULL)
      OR (status <> 'CONFIRMED' AND confirmed_at IS NULL AND ledger IS NULL))
);

CREATE INDEX blockchain_proofs_pending_target ON fintrust.blockchain_proofs (network, contract_id)
  WHERE status = 'PENDING';
CREATE INDEX blockchain_outbox_available ON fintrust.outbox_jobs (available_at, id)
  WHERE operation = 'blockchain.record_proof.v1' AND status IN ('PENDING', 'RUNNING', 'RETRY');

REVOKE ALL ON fintrust.blockchain_proofs FROM PUBLIC;
GRANT SELECT, INSERT ON fintrust.blockchain_proofs TO fintrust_runtime;
GRANT UPDATE (status, tx_hash, tx_envelope, tx_valid_from, tx_valid_until, ledger, confirmed_at, last_error)
  ON fintrust.blockchain_proofs TO fintrust_runtime;
COMMIT;
