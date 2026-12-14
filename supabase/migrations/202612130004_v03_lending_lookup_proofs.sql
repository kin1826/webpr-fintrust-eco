BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.blockchain_proofs
  ADD COLUMN lookup_round smallint CHECK (lookup_round IN (1,2)),
  ADD CONSTRAINT blockchain_proofs_lookup_round
    FOREIGN KEY (application_id,lookup_round) REFERENCES fintrust.lending_lookup_rounds(application_id,round),
  ADD CONSTRAINT blockchain_proofs_only_one_specialization
    CHECK (lifecycle_key IS NULL OR lookup_round IS NULL);

DROP INDEX fintrust.blockchain_proofs_application_version;
CREATE UNIQUE INDEX blockchain_proofs_application_version
  ON fintrust.blockchain_proofs(application_id,proof_version)
  WHERE lifecycle_key IS NULL AND lookup_round IS NULL;
CREATE UNIQUE INDEX blockchain_proofs_lookup_round_unique
  ON fintrust.blockchain_proofs(application_id,lookup_round)
  WHERE lookup_round IS NOT NULL;

CREATE FUNCTION fintrust.confirm_lookup_round_proof() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,fintrust AS $$
BEGIN
  UPDATE fintrust.lending_lookup_rounds
  SET proof_tx_hash=NEW.tx_hash
  WHERE (application_id,round)=(NEW.application_id,NEW.lookup_round)
    AND proof_tx_hash IS NULL;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION fintrust.confirm_lookup_round_proof() FROM PUBLIC;

CREATE TRIGGER confirm_lookup_round_proof
AFTER UPDATE OF status ON fintrust.blockchain_proofs
FOR EACH ROW WHEN (
  NEW.lookup_round IS NOT NULL AND NEW.status='CONFIRMED' AND OLD.status IS DISTINCT FROM NEW.status
)
EXECUTE FUNCTION fintrust.confirm_lookup_round_proof();

COMMIT;
