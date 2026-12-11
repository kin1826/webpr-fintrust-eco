BEGIN;
SET LOCAL ROLE fintrust_migrator;

CREATE TABLE fintrust.lending_revenue (
  source text NOT NULL CHECK (source IN ('COMMISSION','AUTOPAY_FEE')),
  source_id uuid NOT NULL,
  application_id uuid NOT NULL REFERENCES fintrust.applications(id),
  loan_id uuid NOT NULL REFERENCES fintrust.lending_loans(id),
  organization_id uuid NOT NULL,
  amount_vnd bigint NOT NULL CHECK (amount_vnd BETWEEN 0 AND 9007199254740991),
  received_at timestamptz NOT NULL,
  PRIMARY KEY (source, source_id),
  FOREIGN KEY (application_id, organization_id) REFERENCES fintrust.applications(id, organization_id)
);

CREATE INDEX lending_revenue_received_at ON fintrust.lending_revenue(received_at);
CREATE INDEX lending_revenue_org_received_at ON fintrust.lending_revenue(organization_id, received_at);
REVOKE ALL ON fintrust.lending_revenue FROM PUBLIC;
GRANT SELECT ON fintrust.lending_revenue TO fintrust_runtime;

-- Commission ID is its application primary key. Payments have a separate UUID.
-- Trigger ownership lets the runtime write only by settling an original transaction.
CREATE FUNCTION fintrust.capture_lending_revenue() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_TABLE_NAME = 'lending_payments' THEN
    IF NEW.kind = 'AUTOPAY_FEE' AND NEW.status = 'SUCCESS'
      AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
      INSERT INTO fintrust.lending_revenue
        (source,source_id,application_id,loan_id,organization_id,amount_vnd,received_at)
      VALUES ('AUTOPAY_FEE',NEW.id,NEW.application_id,NEW.loan_id,NEW.organization_id,NEW.amount_vnd,NEW.confirmed_at)
      ON CONFLICT (source,source_id) DO NOTHING;
    END IF;
  ELSIF NEW.status = 'RECEIVED' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    INSERT INTO fintrust.lending_revenue
      (source,source_id,application_id,loan_id,organization_id,amount_vnd,received_at)
    VALUES ('COMMISSION',NEW.application_id,NEW.application_id,NEW.loan_id,NEW.organization_id,NEW.amount_vnd,clock_timestamp())
    ON CONFLICT (source,source_id) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION fintrust.capture_lending_revenue() FROM PUBLIC;

CREATE TRIGGER capture_autopay_fee_revenue
  AFTER INSERT OR UPDATE OF status ON fintrust.lending_payments
  FOR EACH ROW EXECUTE FUNCTION fintrust.capture_lending_revenue();
CREATE TRIGGER capture_commission_revenue
  AFTER INSERT OR UPDATE OF status ON fintrust.lending_commissions
  FOR EACH ROW EXECUTE FUNCTION fintrust.capture_lending_revenue();

CREATE FUNCTION fintrust.backfill_lending_revenue() RETURNS bigint
LANGUAGE sql VOLATILE SET search_path = pg_catalog AS $$
  WITH inserted AS (
    INSERT INTO fintrust.lending_revenue
      (source,source_id,application_id,loan_id,organization_id,amount_vnd,received_at)
    SELECT 'AUTOPAY_FEE',p.id,p.application_id,p.loan_id,p.organization_id,p.amount_vnd,p.confirmed_at
      FROM fintrust.lending_payments p WHERE p.kind='AUTOPAY_FEE' AND p.status='SUCCESS'
    UNION ALL
    SELECT 'COMMISSION',c.application_id,c.application_id,c.loan_id,c.organization_id,c.amount_vnd,c.updated_at
      FROM fintrust.lending_commissions c WHERE c.status='RECEIVED'
    ON CONFLICT (source,source_id) DO NOTHING
    RETURNING 1
  )
  SELECT count(*) FROM inserted
$$;
REVOKE ALL ON FUNCTION fintrust.backfill_lending_revenue() FROM PUBLIC;

SELECT fintrust.backfill_lending_revenue();

COMMIT;
