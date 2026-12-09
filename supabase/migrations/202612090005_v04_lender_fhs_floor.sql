BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.package_versions
  ADD COLUMN min_fhs integer CHECK (min_fhs BETWEEN 0 AND 100),
  ADD COLUMN product_type text CHECK (char_length(product_type) BETWEEN 1 AND 80),
  ADD COLUMN offer_conditions text CHECK (char_length(offer_conditions) BETWEEN 1 AND 800);

CREATE FUNCTION fintrust.guard_application_fhs_floor() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, fintrust AS $$
DECLARE required_score integer;
BEGIN
  IF NEW.submitted_at IS NULL OR (TG_OP='UPDATE' AND OLD.submitted_at IS NOT NULL) THEN RETURN NEW; END IF;
  SELECT min_fhs INTO required_score FROM fintrust.package_versions WHERE id=NEW.package_version_id;
  IF required_score IS NULL AND NOT EXISTS (
    SELECT 1 FROM fintrust.bank_accounts WHERE id=NEW.payout_account_id AND borrower_id=NEW.borrower_id AND demo_account_ref IS NOT NULL
  ) THEN RETURN NEW; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM fintrust.fhs_assessments f
    JOIN fintrust.demo_bank_links l ON l.snapshot_id=f.snapshot_id AND l.borrower_id=f.borrower_id
    JOIN fintrust.financial_snapshots s ON s.id=l.snapshot_id AND s.borrower_id=l.borrower_id
    JOIN fintrust.consents c ON c.id=l.consent_id AND c.borrower_id=l.borrower_id
    JOIN fintrust.bank_accounts a ON a.id=l.account_id AND a.borrower_id=l.borrower_id
    WHERE f.id=NEW.fhs_assessment_id AND f.borrower_id=NEW.borrower_id AND f.model_version='FHS-DEMO-5-V1'
      AND f.readiness='READY' AND f.score>=coalesce(required_score,0) AND NOT f.is_fixture
      AND a.id=NEW.payout_account_id AND a.linked
      AND c.policy_version='FINTRUST-BANK-DEMO-1' AND c.revoked_at IS NULL
      AND c.granted_at<=statement_timestamp() AND c.expires_at>statement_timestamp()
      AND s.source_version='demo-bank-v1:' || c.id::text
      AND s.synthetic_inputs->>'source'='FINTRUST_SYNTHETIC_VN'
  ) THEN
    RAISE EXCEPTION 'Required FHS floor is not met for the active snapshot' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION fintrust.guard_application_fhs_floor() FROM PUBLIC;
CREATE TRIGGER check_application_fhs_floor BEFORE INSERT OR UPDATE OF submitted_at ON fintrust.applications
FOR EACH ROW EXECUTE FUNCTION fintrust.guard_application_fhs_floor();

COMMIT;
