BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.lending_application_states
  ADD COLUMN snapshot_issued_at timestamptz,
  ADD COLUMN snapshot_expires_at timestamptz,
  ADD CHECK ((snapshot_issued_at IS NULL AND snapshot_expires_at IS NULL) OR
    (snapshot_issued_at IS NOT NULL AND snapshot_expires_at>snapshot_issued_at AND
     snapshot_expires_at<=snapshot_issued_at+interval '900 seconds'));

CREATE TABLE fintrust.lending_review_jobs (
  application_id uuid PRIMARY KEY REFERENCES fintrust.lending_application_states,
  kind text NOT NULL CHECK (kind IN ('EVALUATE','REPORT')),
  available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  lease_token uuid,
  lease_expires_at timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts>=0),
  completed_at timestamptz,
  last_error text,
  CHECK ((lease_token IS NULL)=(lease_expires_at IS NULL))
);

CREATE TABLE fintrust.lending_evaluation_attempts (
  application_id uuid NOT NULL REFERENCES fintrust.lending_application_states,
  attempt integer NOT NULL CHECK (attempt>0),
  deployment_ref text NOT NULL,
  request jsonb NOT NULL,
  request_xdr bytea NOT NULL,
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
  decision jsonb,
  PRIMARY KEY (application_id,attempt)
);

CREATE TABLE fintrust.lending_report_inputs (
  application_id uuid PRIMARY KEY REFERENCES fintrust.lending_application_states,
  facts jsonb NOT NULL,
  narrative jsonb NOT NULL
);

CREATE FUNCTION fintrust.pin_lending_review_snapshot() RETURNS trigger
LANGUAGE plpgsql SET search_path = fintrust, pg_catalog AS $$
DECLARE
  total integer;
  floor integer;
  source_expires timestamptz;
BEGIN
  SELECT f.fhs_total,p.min_fhs,least(c.expires_at,ac.expires_at,sc.expires_at)
    INTO STRICT total,floor,source_expires
    FROM lending_financial_states f JOIN financial_snapshots s ON s.id=f.bank_snapshot_id
    JOIN consents c ON c.id=s.bank_read_consent_id
    JOIN lending_policies p ON p.id=NEW.policy_id
    JOIN applications a ON a.id=NEW.application_id
    JOIN consents ac ON ac.id=a.assessment_consent_id
    JOIN consents sc ON sc.id=a.sharing_consent_id
    WHERE (f.borrower_id,f.revision)=(NEW.borrower_id,NEW.borrower_revision)
      AND a.fhs_assessment_id=f.assessment_id;
  NEW.snapshot_issued_at := date_trunc('second',statement_timestamp());
  NEW.snapshot_expires_at := least(date_trunc('second',source_expires),NEW.snapshot_issued_at+interval '900 seconds');
  IF NEW.snapshot_expires_at<=NEW.snapshot_issued_at THEN
    RAISE EXCEPTION 'Lending snapshot has expired' USING ERRCODE='23514';
  END IF;
  IF total<floor THEN
    NEW.outcome := 'FLOOR_NOT_MET';
    NEW.reason_codes := ARRAY['FHS_FLOOR'];
    NEW.assessed_at := statement_timestamp();
    NEW.processing_status := 'REPORT_PENDING';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pin_lending_review_snapshot BEFORE INSERT ON fintrust.lending_application_states
  FOR EACH ROW EXECUTE FUNCTION fintrust.pin_lending_review_snapshot();

CREATE FUNCTION fintrust.enqueue_lending_review() RETURNS trigger
LANGUAGE plpgsql SET search_path = fintrust, pg_catalog AS $$
BEGIN
  INSERT INTO lending_review_jobs(application_id,kind)
    VALUES(NEW.application_id,CASE WHEN NEW.outcome='FLOOR_NOT_MET' THEN 'REPORT' ELSE 'EVALUATE' END);
  RETURN NEW;
END $$;
CREATE TRIGGER enqueue_lending_review AFTER INSERT ON fintrust.lending_application_states
  FOR EACH ROW EXECUTE FUNCTION fintrust.enqueue_lending_review();
REVOKE ALL ON FUNCTION fintrust.pin_lending_review_snapshot(),fintrust.enqueue_lending_review() FROM PUBLIC;

ALTER TABLE fintrust.report_pdf_versions
  ADD COLUMN lender_pdf_bytes bytea CHECK (octet_length(lender_pdf_bytes) BETWEEN 64 AND 1048576
    AND substring(lender_pdf_bytes for 5)=decode('255044462d','hex')),
  ADD COLUMN lender_pdf_checksum bytea GENERATED ALWAYS AS (sha256(lender_pdf_bytes)) STORED;

GRANT SELECT, INSERT ON fintrust.lending_review_jobs,fintrust.lending_evaluation_attempts,
  fintrust.lending_report_inputs TO fintrust_runtime;
GRANT UPDATE (kind,available_at,lease_token,lease_expires_at,attempts,completed_at,last_error)
  ON fintrust.lending_review_jobs TO fintrust_runtime;
GRANT UPDATE (decision) ON fintrust.lending_evaluation_attempts TO fintrust_runtime;
GRANT INSERT (lender_pdf_bytes) ON fintrust.report_pdf_versions TO fintrust_runtime;

COMMIT;
