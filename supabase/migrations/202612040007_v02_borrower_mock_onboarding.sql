BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.financial_snapshots
  ADD COLUMN bank_account_id uuid,
  ADD COLUMN bank_read_consent_id uuid,
  ADD COLUMN bank_read_purpose text GENERATED ALWAYS AS ('BANK_READ'::text) STORED,
  ADD CONSTRAINT mock_snapshot_provenance CHECK (
    (bank_account_id IS NULL AND bank_read_consent_id IS NULL AND source_version NOT LIKE 'mock-bank-v1:%')
    OR (bank_account_id IS NOT NULL AND bank_read_consent_id IS NOT NULL
        AND source_version = 'mock-bank-v1:' || bank_account_id::text)
  ),
  ADD CONSTRAINT snapshot_owned_account
    FOREIGN KEY (bank_account_id,borrower_id) REFERENCES fintrust.bank_accounts(id,borrower_id),
  ADD CONSTRAINT snapshot_owned_bank_consent
    FOREIGN KEY (bank_read_consent_id,borrower_id,bank_read_purpose) REFERENCES fintrust.consents(id,borrower_id,purpose);

CREATE INDEX bank_read_consent_history_v02
  ON fintrust.consents (borrower_id,granted_at DESC,id) WHERE purpose='BANK_READ';
CREATE INDEX mock_snapshot_account_v02
  ON fintrust.financial_snapshots (borrower_id,bank_account_id) WHERE bank_account_id IS NOT NULL;

CREATE FUNCTION fintrust.require_mock_snapshot_consent() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, fintrust AS $$
BEGIN
  IF NEW.bank_read_consent_id IS NOT NULL THEN
    PERFORM 1 FROM fintrust.consents
     WHERE id=NEW.bank_read_consent_id AND borrower_id=NEW.borrower_id
       AND purpose='BANK_READ' AND policy_version='DEMO-1'
       AND scopes @> ARRAY['balances','transactions']::text[]
       AND revoked_at IS NULL AND granted_at<=NEW.captured_at AND expires_at>NEW.captured_at
       AND granted_at<=statement_timestamp() AND expires_at>statement_timestamp()
       FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Active mock bank consent is required before snapshot' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION fintrust.require_mock_snapshot_consent() FROM PUBLIC;
CREATE TRIGGER guard_mock_snapshot_consent BEFORE INSERT ON fintrust.financial_snapshots
FOR EACH ROW EXECUTE FUNCTION fintrust.require_mock_snapshot_consent();

COMMIT;
