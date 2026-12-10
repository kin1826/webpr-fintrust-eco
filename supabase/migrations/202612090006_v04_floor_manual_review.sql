BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.applications
  ADD COLUMN fhs_score_at_submission numeric CHECK (fhs_score_at_submission BETWEEN 0 AND 100),
  ADD COLUMN min_fhs_at_submission integer CHECK (min_fhs_at_submission BETWEEN 0 AND 100),
  ADD COLUMN fhs_floor_outcome text,
  ADD CONSTRAINT application_fhs_floor_snapshot CHECK (fhs_floor_outcome IS NOT DISTINCT FROM
    CASE WHEN fhs_score_at_submission IS NULL THEN NULL
         WHEN min_fhs_at_submission IS NULL THEN 'NO_FLOOR'
         WHEN fhs_score_at_submission < min_fhs_at_submission THEN 'BELOW_FLOOR'
         ELSE 'MEETS_FLOOR' END
    AND (submitted_at IS NOT NULL OR (fhs_score_at_submission IS NULL AND min_fhs_at_submission IS NULL)));

-- The ALTER TABLE lock excludes concurrent application writes during this backfill.
-- Historical assessments and published package versions are already pinned by ID.
ALTER TABLE fintrust.applications DISABLE TRIGGER pin_application;
UPDATE fintrust.applications a
   SET fhs_score_at_submission=f.score,
       min_fhs_at_submission=v.min_fhs,
       fhs_floor_outcome=CASE WHEN f.score IS NULL THEN NULL
         WHEN v.min_fhs IS NULL THEN 'NO_FLOOR'
         WHEN f.score < v.min_fhs THEN 'BELOW_FLOOR'
         ELSE 'MEETS_FLOOR' END
  FROM fintrust.fhs_assessments f, fintrust.package_versions v
 WHERE a.submitted_at IS NOT NULL AND f.id=a.fhs_assessment_id AND f.borrower_id=a.borrower_id
   AND v.id=a.package_version_id;
ALTER TABLE fintrust.applications ENABLE TRIGGER pin_application;

UPDATE fintrust.idempotency_requests i
   SET response=i.response || jsonb_build_object('fhsFloorAssessment',
     CASE WHEN a.fhs_floor_outcome IS NOT NULL THEN jsonb_build_object(
       'score',a.fhs_score_at_submission,'minFhs',a.min_fhs_at_submission,'outcome',a.fhs_floor_outcome) END)
  FROM fintrust.applications a
 WHERE i.operation='application.submit' AND i.actor_id=a.borrower_id
   AND i.response->>'id'=a.id::text AND NOT (i.response ? 'fhsFloorAssessment');

CREATE OR REPLACE FUNCTION fintrust.guard_application_fhs_floor() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, fintrust AS $$
DECLARE
  floor_score integer;
  actual_score numeric;
BEGIN
  IF NEW.submitted_at IS NULL OR (TG_OP='UPDATE' AND OLD.submitted_at IS NOT NULL) THEN RETURN NEW; END IF;
  SELECT min_fhs INTO floor_score FROM fintrust.package_versions WHERE id=NEW.package_version_id FOR SHARE;

  IF floor_score IS NOT NULL OR EXISTS (
    SELECT 1 FROM fintrust.bank_accounts
     WHERE id=NEW.payout_account_id AND borrower_id=NEW.borrower_id AND demo_account_ref IS NOT NULL
  ) THEN
    SELECT f.score INTO actual_score FROM fintrust.fhs_assessments f
    JOIN fintrust.demo_bank_links l ON l.snapshot_id=f.snapshot_id AND l.borrower_id=f.borrower_id
    JOIN fintrust.financial_snapshots s ON s.id=l.snapshot_id AND s.borrower_id=l.borrower_id
    JOIN fintrust.consents c ON c.id=l.consent_id AND c.borrower_id=l.borrower_id
    JOIN fintrust.bank_accounts a ON a.id=l.account_id AND a.borrower_id=l.borrower_id
    WHERE f.id=NEW.fhs_assessment_id AND f.borrower_id=NEW.borrower_id AND f.model_version='FHS-DEMO-5-V1'
      AND f.readiness='READY' AND NOT f.is_fixture
      AND a.id=NEW.payout_account_id AND a.linked
      AND c.policy_version='FINTRUST-BANK-DEMO-1' AND c.revoked_at IS NULL
      AND c.granted_at<=statement_timestamp() AND c.expires_at>statement_timestamp()
      AND s.source_version='demo-bank-v1:' || c.id::text
      AND s.synthetic_inputs->>'source'='FINTRUST_SYNTHETIC_VN';
  ELSE
    SELECT f.score INTO actual_score FROM fintrust.fhs_assessments f
    JOIN fintrust.fhs_models m ON m.version=f.model_version
    WHERE f.id=NEW.fhs_assessment_id AND f.borrower_id=NEW.borrower_id
      AND f.readiness='READY' AND f.engine_source IS NULL AND (f.is_fixture OR m.active);
  END IF;
  IF actual_score IS NULL THEN
    RAISE EXCEPTION 'A valid FHS assessment is required' USING ERRCODE='23514';
  END IF;

  NEW.fhs_score_at_submission := actual_score;
  NEW.min_fhs_at_submission := floor_score;
  NEW.fhs_floor_outcome := CASE WHEN floor_score IS NULL THEN 'NO_FLOOR'
    WHEN actual_score < floor_score THEN 'BELOW_FLOOR'
    ELSE 'MEETS_FLOOR' END;
  RETURN NEW;
END $$;

COMMIT;
