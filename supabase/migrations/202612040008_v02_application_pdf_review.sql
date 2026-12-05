BEGIN;
SET LOCAL ROLE fintrust_migrator;
SET LOCAL search_path = fintrust, pg_catalog;

CREATE TABLE report_pdf_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL,
  application_id uuid NOT NULL,
  version_no integer NOT NULL CHECK (version_no>0),
  template_version text NOT NULL,
  generated_at timestamptz NOT NULL,
  pdf_bytes bytea NOT NULL CHECK (octet_length(pdf_bytes) BETWEEN 64 AND 1048576
    AND substring(pdf_bytes for 5)=decode('255044462d','hex')),
  pdf_checksum bytea GENERATED ALWAYS AS (sha256(pdf_bytes)) STORED,
  FOREIGN KEY (report_id,application_id) REFERENCES assessment_reports(id,application_id),
  UNIQUE (application_id,version_no),
  UNIQUE (id,application_id)
);

CREATE TABLE report_pdf_views (
  pdf_version_id uuid NOT NULL,
  application_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES users,
  actor_role text NOT NULL CHECK (actor_role IN ('PLATFORM_ADMIN','LENDER_OWNER','LENDER_MANAGER','LENDER_STAFF')),
  organization_id uuid,
  scope text GENERATED ALWAYS AS (CASE WHEN actor_role='PLATFORM_ADMIN' THEN 'FINTRUST_ADMIN' ELSE 'LENDER' END) STORED,
  viewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (pdf_version_id,actor_id,actor_role),
  CHECK ((actor_role='PLATFORM_ADMIN') = (organization_id IS NULL)),
  FOREIGN KEY (pdf_version_id,application_id) REFERENCES report_pdf_versions(id,application_id),
  FOREIGN KEY (application_id,organization_id) REFERENCES applications(id,organization_id)
);

ALTER TABLE admin_decisions ADD COLUMN pdf_version_id uuid,
  ADD FOREIGN KEY (pdf_version_id,application_id) REFERENCES report_pdf_versions(id,application_id);

CREATE INDEX application_submit_lookup_v02 ON applications(borrower_id,package_version_id,amount_vnd,term_months,payout_account_id)
  WHERE submitted_at IS NOT NULL;
CREATE INDEX submitted_application_tenant_v02 ON applications(organization_id,submitted_at DESC,id)
  WHERE submitted_at IS NOT NULL;
CREATE INDEX admin_scope_actor_v02 ON admin_review_scopes(admin_id,application_id);
CREATE INDEX assignment_staff_v02 ON assignments(member_id,application_id);
CREATE INDEX notification_actor_v02 ON notifications(user_id,created_at DESC,id);

CREATE FUNCTION guard_pdf_publish() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, fintrust AS $$
BEGIN
  PERFORM 1 FROM applications WHERE id=NEW.application_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM admin_decisions WHERE application_id=NEW.application_id)
     OR NEW.version_no<>(SELECT coalesce(max(version_no),0)+1 FROM report_pdf_versions WHERE application_id=NEW.application_id) THEN
    RAISE EXCEPTION 'PDF versions may only advance before Admin decision' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_pdf_publish BEFORE INSERT ON report_pdf_versions
FOR EACH ROW EXECUTE FUNCTION guard_pdf_publish();

CREATE FUNCTION guard_pdf_view() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, fintrust AS $$
BEGIN
  PERFORM 1 FROM applications WHERE id=NEW.application_id FOR UPDATE;
  IF NEW.pdf_version_id IS DISTINCT FROM
       (SELECT id FROM report_pdf_versions WHERE application_id=NEW.application_id ORDER BY version_no DESC LIMIT 1) THEN
    RAISE EXCEPTION 'PDF version is not current' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users WHERE id=NEW.actor_id AND status='ACTIVE')
     OR (NEW.actor_role='PLATFORM_ADMIN' AND NOT EXISTS (
       SELECT 1 FROM admin_review_scopes WHERE application_id=NEW.application_id AND admin_id=NEW.actor_id
     ))
     OR (NEW.actor_role<>'PLATFORM_ADMIN' AND NOT EXISTS (
       SELECT 1 FROM members m JOIN organizations o ON o.id=m.organization_id
       WHERE m.user_id=NEW.actor_id AND m.organization_id=NEW.organization_id AND m.role=NEW.actor_role
         AND m.status='ACTIVE' AND o.status='ACTIVE'
         AND (m.role<>'LENDER_STAFF' OR EXISTS (
           SELECT 1 FROM assignments WHERE application_id=NEW.application_id AND member_id=m.id
         ))
     )) THEN
    RAISE EXCEPTION 'Current reviewer access required' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_pdf_view BEFORE INSERT ON report_pdf_views
FOR EACH ROW EXECUTE FUNCTION guard_pdf_view();

CREATE FUNCTION guard_admin_pdf_decision() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, fintrust AS $$
BEGIN
  PERFORM 1 FROM applications WHERE id=NEW.application_id FOR UPDATE;
  IF NEW.pdf_version_id IS NULL OR NEW.pdf_version_id IS DISTINCT FROM
      (SELECT id FROM report_pdf_versions WHERE application_id=NEW.application_id ORDER BY version_no DESC LIMIT 1)
    OR NOT EXISTS (
        SELECT 1 FROM report_pdf_views
        WHERE application_id=NEW.application_id AND pdf_version_id=NEW.pdf_version_id
          AND actor_id=NEW.actor_id AND actor_role='PLATFORM_ADMIN' AND scope='FINTRUST_ADMIN'
    ) THEN
    RAISE EXCEPTION 'Admin must acknowledge the current PDF version' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER require_admin_pdf_view BEFORE INSERT ON admin_decisions
FOR EACH ROW EXECUTE FUNCTION guard_admin_pdf_decision();

REVOKE ALL ON report_pdf_versions, report_pdf_views FROM PUBLIC;
REVOKE ALL ON FUNCTION guard_pdf_publish(), guard_pdf_view(), guard_admin_pdf_decision() FROM PUBLIC;
GRANT SELECT ON report_pdf_versions,report_pdf_views TO fintrust_runtime;
GRANT INSERT (id,report_id,application_id,version_no,template_version,generated_at,pdf_bytes)
  ON report_pdf_versions TO fintrust_runtime;
GRANT INSERT (pdf_version_id,application_id,actor_id,actor_role,organization_id)
  ON report_pdf_views TO fintrust_runtime;

COMMIT;
