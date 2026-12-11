BEGIN;
SET LOCAL ROLE fintrust_migrator;

CREATE TABLE fintrust.loan_application_profiles (
  application_id uuid PRIMARY KEY REFERENCES fintrust.applications(id),
  confirmed_at timestamptz NOT NULL,
  fields jsonb NOT NULL CHECK (jsonb_typeof(fields)='object')
);
REVOKE ALL ON fintrust.loan_application_profiles FROM PUBLIC;
GRANT SELECT, INSERT ON fintrust.loan_application_profiles TO fintrust_runtime;

ALTER TABLE fintrust.report_pdf_versions
  ADD COLUMN operator_pdf_bytes bytea,
  ADD COLUMN narrative_override jsonb;
GRANT INSERT (operator_pdf_bytes,narrative_override) ON fintrust.report_pdf_versions TO fintrust_runtime;

CREATE OR REPLACE FUNCTION fintrust.guard_pdf_publish() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, fintrust AS $$
DECLARE
  previous report_pdf_versions%ROWTYPE;
  decision admin_decisions%ROWTYPE;
BEGIN
  PERFORM 1 FROM applications WHERE id=NEW.application_id FOR UPDATE;
  SELECT * INTO previous FROM report_pdf_versions
    WHERE application_id=NEW.application_id ORDER BY version_no DESC LIMIT 1;
  SELECT * INTO decision FROM admin_decisions WHERE application_id=NEW.application_id;
  IF NEW.version_no<>coalesce(previous.version_no,0)+1 OR
    (decision.application_id IS NOT NULL AND
      (NEW.template_version<>'lending-demo-report-v2' OR previous.template_version<>'lending-demo-report-v2'
       OR decision.pdf_version_id IS DISTINCT FROM previous.id)) THEN
    RAISE EXCEPTION 'PDF version does not follow the review workflow' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

COMMIT;
