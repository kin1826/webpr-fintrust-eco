BEGIN;
SET LOCAL ROLE fintrust_migrator;

CREATE TABLE fintrust.lending_assessment_ai_jobs (
  application_id uuid PRIMARY KEY REFERENCES fintrust.lending_report_inputs(application_id),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','READY','FALLBACK')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at timestamptz,
  lease_token uuid,
  lease_expires_at timestamptz,
  narrative jsonb,
  CHECK ((lease_token IS NULL)=(lease_expires_at IS NULL)),
  CHECK ((status='PENDING')=(completed_at IS NULL)),
  CHECK ((status='READY')=(narrative IS NOT NULL)),
  CHECK (status='PENDING' OR lease_token IS NULL),
  CHECK (narrative IS NULL OR (jsonb_typeof(narrative)='object' AND narrative->>'source'='AI_PROVIDER'))
);
CREATE INDEX lending_assessment_ai_pending ON fintrust.lending_assessment_ai_jobs(created_at,application_id)
  WHERE status='PENDING';
REVOKE ALL ON fintrust.lending_assessment_ai_jobs FROM PUBLIC;
GRANT SELECT, INSERT ON fintrust.lending_assessment_ai_jobs TO fintrust_runtime;
GRANT UPDATE (status,completed_at,lease_token,lease_expires_at,narrative)
  ON fintrust.lending_assessment_ai_jobs TO fintrust_runtime;

CREATE FUNCTION fintrust.capture_lending_assessment_ai() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, fintrust AS $$
BEGIN
  IF OLD.status='PENDING' AND NEW.status IN ('READY','FALLBACK') THEN
    INSERT INTO fintrust.lending_preview_events(application_id,package_name,phase,status)
      SELECT s.application_id,v.name,'AI',NEW.status FROM fintrust.lending_application_states s
      JOIN fintrust.package_versions v ON v.id=s.package_version_id WHERE s.application_id=NEW.application_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION fintrust.capture_lending_assessment_ai() FROM PUBLIC;
CREATE TRIGGER capture_lending_assessment_ai AFTER UPDATE OF status ON fintrust.lending_assessment_ai_jobs
  FOR EACH ROW EXECUTE FUNCTION fintrust.capture_lending_assessment_ai();

COMMIT;
