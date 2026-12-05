BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.audit_events ADD COLUMN organization_review_note text;
CREATE INDEX audit_events_organization_review ON fintrust.audit_events
  (target_id, created_at DESC)
  WHERE action = 'ORGANIZATION_SUBMITTED';

COMMIT;
