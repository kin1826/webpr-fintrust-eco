BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.lending_payments ADD COLUMN scenario text NOT NULL DEFAULT 'SUCCESS'
  CHECK (scenario IN ('SUCCESS','FAILED','UNKNOWN','INSUFFICIENT_FUNDS')),
  ADD COLUMN recovery_after timestamptz NOT NULL DEFAULT clock_timestamp();
ALTER TABLE fintrust.lending_payouts ADD COLUMN recovery_after timestamptz NOT NULL DEFAULT clock_timestamp();

CREATE INDEX lending_payment_recovery_due ON fintrust.lending_payments(recovery_after,id)
  WHERE status IN ('PENDING','UNKNOWN');
CREATE INDEX lending_payout_recovery_due ON fintrust.lending_payouts(recovery_after,application_id)
  WHERE status IN ('PENDING','UNKNOWN');

ALTER TABLE fintrust.lending_lifecycle_proofs ADD COLUMN outbox_job_id uuid UNIQUE
  REFERENCES fintrust.outbox_jobs(id);
CREATE INDEX lending_lifecycle_proofs_awaiting_outbox
  ON fintrust.lending_lifecycle_proofs(created_at,proof_key) WHERE outbox_job_id IS NULL;

ALTER TABLE fintrust.blockchain_proofs
  DROP CONSTRAINT blockchain_proofs_pkey,
  ADD COLUMN lifecycle_key text UNIQUE REFERENCES fintrust.lending_lifecycle_proofs(proof_key);
CREATE UNIQUE INDEX blockchain_proofs_application_version
  ON fintrust.blockchain_proofs(application_id,proof_version) WHERE lifecycle_key IS NULL;

COMMIT;
