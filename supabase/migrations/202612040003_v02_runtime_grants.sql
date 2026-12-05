BEGIN;
SET LOCAL ROLE fintrust_migrator;
-- A database administrator provisions fintrust_runtime before these migrations.
-- Run all migrations as a separate schema owner, never as fintrust_runtime.
DO $$
BEGIN
  IF current_user='fintrust_runtime' THEN
    RAISE EXCEPTION 'Migration owner and runtime must be separate roles';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='fintrust_runtime'
     AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls)) THEN
    RAISE EXCEPTION 'Runtime must have no administrative role attributes';
  END IF;
  IF pg_has_role('fintrust_runtime',current_user,'MEMBER') THEN
    RAISE EXCEPTION 'Runtime must not inherit the migration owner';
  END IF;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA fintrust FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA fintrust FROM PUBLIC;
GRANT USAGE ON SCHEMA fintrust TO fintrust_runtime;
GRANT SELECT ON ALL TABLES IN SCHEMA fintrust TO fintrust_runtime;

-- Auth identity writes are reserved for the Phase 03 adapter and provisioner.
GRANT INSERT ON fintrust.borrowers, fintrust.organizations,
  fintrust.members, fintrust.invitations, fintrust.consents, fintrust.bank_accounts,
  fintrust.financial_snapshots, fintrust.fhs_assessments, fintrust.packages,
  fintrust.package_versions, fintrust.applications, fintrust.assignments,
  fintrust.assessment_reports, fintrust.admin_review_scopes, fintrust.admin_decisions,
  fintrust.bank_decisions, fintrust.terms_versions, fintrust.terms_acceptances,
  fintrust.payouts, fintrust.notifications, fintrust.audit_events,
  fintrust.idempotency_requests, fintrust.outbox_jobs TO fintrust_runtime;
GRANT UPDATE ON fintrust.organizations, fintrust.members, fintrust.invitations,
  fintrust.borrowers, fintrust.bank_accounts, fintrust.package_versions,
  fintrust.applications, fintrust.assignments, fintrust.outbox_jobs TO fintrust_runtime;
GRANT UPDATE (revoked_at) ON fintrust.consents TO fintrust_runtime;
GRANT UPDATE (status, provider_reference, reconciliation_reference, confirmed_at) ON fintrust.payouts TO fintrust_runtime;
GRANT UPDATE (read_at) ON fintrust.notifications TO fintrust_runtime;
GRANT DELETE ON fintrust.assignments TO fintrust_runtime;
COMMIT;
