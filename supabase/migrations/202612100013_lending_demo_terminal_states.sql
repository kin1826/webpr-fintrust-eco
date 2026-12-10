BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.lending_application_states
  DROP CONSTRAINT lending_application_states_check3,
  ADD CONSTRAINT lending_application_closed_status CHECK (
    closed_at IS NULL OR status IN
      ('FINTRUST_DECLINED','BANK_DECLINED','TERMS_EXPIRED','PAYOUT_FAILED','DISBURSED','CANCELLED')
  );

CREATE UNIQUE INDEX lending_one_live_or_paid_autopay_fee ON fintrust.lending_payments(loan_id)
  WHERE kind='AUTOPAY_FEE' AND status IN ('PENDING','UNKNOWN','SUCCESS');

WITH closed AS (
  UPDATE fintrust.lending_application_states s
  SET closed_at=clock_timestamp(),updated_at=clock_timestamp()
  FROM fintrust.lending_payouts p
  WHERE p.application_id=s.application_id AND p.status='FAILED'
    AND s.status='PAYOUT_FAILED' AND s.closed_at IS NULL
  RETURNING s.application_id
)
INSERT INTO fintrust.audit_events(organization_id,action,target_id)
SELECT a.organization_id,'LENDING_PAYOUT_FAILED',a.id
FROM closed JOIN fintrust.applications a ON a.id=closed.application_id;

COMMIT;
