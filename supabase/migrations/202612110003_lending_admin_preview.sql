BEGIN;
SET LOCAL ROLE fintrust_migrator;

CREATE OR REPLACE FUNCTION fintrust.pin_lending_review_snapshot() RETURNS trigger
LANGUAGE plpgsql SET search_path = fintrust, pg_catalog AS $$
DECLARE
  source_expires timestamptz;
BEGIN
  IF NEW.outcome IS NOT NULL OR NEW.status <> 'ANALYZING' OR NEW.processing_status <> 'QUEUED' THEN
    RAISE EXCEPTION 'New lending applications must be queued for evaluation' USING ERRCODE='23514';
  END IF;
  SELECT least(c.expires_at,ac.expires_at,sc.expires_at)
    INTO STRICT source_expires
    FROM lending_financial_states f JOIN financial_snapshots s ON s.id=f.bank_snapshot_id
    JOIN consents c ON c.id=s.bank_read_consent_id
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
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION fintrust.enqueue_lending_review() RETURNS trigger
LANGUAGE plpgsql SET search_path = fintrust, pg_catalog AS $$
BEGIN
  INSERT INTO lending_review_jobs(application_id,kind) VALUES(NEW.application_id,'EVALUATE');
  RETURN NEW;
END $$;

-- The old CHECK still admits existing FLOOR_NOT_MET rows and their later reviews.
CREATE FUNCTION fintrust.guard_legacy_lending_outcome() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.outcome='FLOOR_NOT_MET' AND OLD.outcome IS DISTINCT FROM NEW.outcome THEN
    RAISE EXCEPTION 'Legacy lending outcome is read-only' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION fintrust.guard_legacy_lending_outcome() FROM PUBLIC;
CREATE TRIGGER guard_legacy_lending_outcome BEFORE UPDATE OF outcome ON fintrust.lending_application_states
  FOR EACH ROW EXECUTE FUNCTION fintrust.guard_legacy_lending_outcome();

CREATE TABLE fintrust.lending_preview_events (
  queued_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  stream_id bigint UNIQUE,
  application_id uuid NOT NULL REFERENCES fintrust.lending_application_states,
  package_name text NOT NULL,
  phase text NOT NULL,
  status text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  checks jsonb
);
CREATE INDEX lending_preview_unpublished ON fintrust.lending_preview_events(queued_id) WHERE stream_id IS NULL;
CREATE UNIQUE INDEX lending_preview_contract_result ON fintrust.lending_preview_events(application_id)
  WHERE phase='CONTRACT_RESULT';
CREATE SEQUENCE fintrust.lending_preview_stream_ids AS bigint;

CREATE FUNCTION fintrust.capture_lending_preview() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, fintrust AS $$
DECLARE
  event_phase text;
  version_name text;
  rule_checks jsonb;
  policy_rules jsonb;
  has_receipt boolean;
BEGIN
  IF TG_TABLE_NAME='lending_review_jobs' THEN
    IF NEW.kind<>'REPORT' OR NEW.last_error IS DISTINCT FROM 'REPORT_PENDING'
      OR OLD.last_error IS NOT DISTINCT FROM NEW.last_error THEN
      RETURN NEW;
    END IF;
    SELECT v.name INTO STRICT version_name FROM lending_application_states s
      JOIN package_versions v ON v.id=s.package_version_id WHERE s.application_id=NEW.application_id;
    INSERT INTO lending_preview_events(application_id,package_name,phase,status)
      VALUES (NEW.application_id,version_name,'EVALUATING','REPORT_RETRY');
    RETURN NEW;
  END IF;

  SELECT name INTO STRICT version_name FROM package_versions WHERE id=NEW.package_version_id;
  IF TG_OP='INSERT' THEN
    INSERT INTO lending_preview_events(application_id,package_name,phase,status)
      VALUES (NEW.application_id,version_name,'SUBMITTED','ANALYZING');
    RETURN NEW;
  END IF;

  IF NEW.processing_status IS DISTINCT FROM OLD.processing_status
    AND NEW.processing_status IN ('EVALUATING','RPC_RETRY','DATA_REQUIRED') THEN
    INSERT INTO lending_preview_events(application_id,package_name,phase,status)
      VALUES (NEW.application_id,version_name,'EVALUATING',NEW.processing_status);
  END IF;

  IF NEW.outcome IN ('CONTRACT_PASS','CONTRACT_FAIL')
    AND (NEW.outcome IS DISTINCT FROM OLD.outcome OR NEW.status IS DISTINCT FROM OLD.status) THEN
    SELECT e.checks INTO rule_checks FROM lending_preview_events e
      WHERE e.application_id=NEW.application_id AND e.phase='CONTRACT_RESULT';
  END IF;
  IF rule_checks IS NULL AND NEW.outcome IN ('CONTRACT_PASS','CONTRACT_FAIL')
    AND (NEW.outcome IS DISTINCT FROM OLD.outcome OR NEW.status IS DISTINCT FROM OLD.status) THEN
    SELECT p.rules, EXISTS (
      SELECT 1 FROM lending_evaluation_attempts e WHERE e.application_id=NEW.application_id
        AND e.decision->>'fingerprint'=e.fingerprint
        AND (e.decision->>'outcome')=CASE NEW.outcome WHEN 'CONTRACT_PASS' THEN '1' ELSE '2' END
    ) INTO STRICT policy_rules,has_receipt FROM lending_policies p WHERE p.id=NEW.policy_id;
    SELECT jsonb_agg(jsonb_build_object('code',code,'status',CASE
      WHEN NOT has_receipt THEN 'UNKNOWN'
      WHEN code=ANY(NEW.reason_codes) THEN 'FAIL'
      WHEN optional_rule IS NOT NULL AND policy_rules->>optional_rule IS NULL THEN 'SKIPPED'
      ELSE 'PASS' END) ORDER BY position)
    INTO rule_checks FROM (VALUES
      (1,'FHS_FLOOR',NULL),(2,'CASH_FLOW','minCashFlow'),(3,'REPAYMENT_CAPACITY','minRepaymentCapacity'),
      (4,'SAVINGS','minSavings'),(5,'RESERVE','minReserve'),(6,'INCOME_STABILITY','minIncomeStability'),
      (7,'PROJECTED_OBLIGATION',NULL),(8,'ACTIVE_OVERDUE','maxActiveOverdueDays'),
      (9,'LATE_HISTORY','maxLateInstallments'),(10,'AMOUNT',NULL),(11,'TERM',NULL)
    ) AS rules(position,code,optional_rule);
  END IF;
  IF NEW.outcome IS DISTINCT FROM OLD.outcome AND rule_checks IS NOT NULL THEN
    INSERT INTO lending_preview_events(application_id,package_name,phase,status,checks)
      VALUES (NEW.application_id,version_name,'CONTRACT_RESULT',NEW.outcome,rule_checks);
  END IF;

  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  CASE NEW.status
    WHEN 'WAITING_FINTRUST_ADMIN', 'FINTRUST_DECLINED' THEN event_phase := 'ADMIN_REVIEW';
    WHEN 'PENDING_BANK_CONFIRMATION', 'BANK_DECLINED' THEN event_phase := 'BANK_REVIEW';
    WHEN 'AWAITING_TERMS_ACCEPTANCE', 'TERMS_EXPIRED' THEN event_phase := 'TERMS';
    WHEN 'PAYOUT_PENDING', 'PAYOUT_UNKNOWN', 'PAYOUT_FAILED', 'DISBURSED' THEN event_phase := 'PAYOUT';
    WHEN 'CANCELLED' THEN event_phase := 'EVALUATING';
    ELSE RETURN NEW;
  END CASE;
  IF OLD.status='WAITING_FINTRUST_ADMIN' AND NEW.status='PENDING_BANK_CONFIRMATION' THEN
    INSERT INTO lending_preview_events(application_id,package_name,phase,status,checks)
      VALUES (NEW.application_id,version_name,'ADMIN_REVIEW','FINTRUST_APPROVED',rule_checks);
  END IF;
  IF OLD.status='AWAITING_TERMS_ACCEPTANCE' AND NEW.status='PAYOUT_PENDING' AND EXISTS (
    SELECT 1 FROM lending_terms_acceptances WHERE application_id=NEW.application_id
  ) THEN
    INSERT INTO lending_preview_events(application_id,package_name,phase,status,checks)
      VALUES (NEW.application_id,version_name,'TERMS','ACCEPTED',rule_checks);
  END IF;
  INSERT INTO lending_preview_events(application_id,package_name,phase,status,checks)
    VALUES (NEW.application_id,version_name,event_phase,NEW.status,rule_checks);
  RETURN NEW;
END $$;

CREATE TRIGGER capture_lending_preview AFTER INSERT OR UPDATE OF status,processing_status,outcome
  ON fintrust.lending_application_states FOR EACH ROW EXECUTE FUNCTION fintrust.capture_lending_preview();
CREATE TRIGGER capture_lending_report_retry AFTER UPDATE OF last_error
  ON fintrust.lending_review_jobs FOR EACH ROW EXECUTE FUNCTION fintrust.capture_lending_preview();

-- Allocate cursors only after the domain transactions become visible. This prevents
-- dropping an event when two applications commit out of queued_id order.
CREATE FUNCTION fintrust.read_lending_preview(after_id bigint)
RETURNS TABLE(id bigint,application_id uuid,package_name text,phase text,status text,occurred_at timestamptz,checks jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, fintrust AS $$
DECLARE
  pending_id bigint;
BEGIN
  IF pg_try_advisory_xact_lock(20261211, 3) THEN
    FOR pending_id IN SELECT e.queued_id FROM lending_preview_events e
      WHERE e.stream_id IS NULL ORDER BY e.queued_id LIMIT 500
    LOOP
      UPDATE lending_preview_events e SET stream_id=nextval('fintrust.lending_preview_stream_ids')
        WHERE e.queued_id=pending_id;
    END LOOP;
  END IF;
  RETURN QUERY SELECT e.stream_id,e.application_id,e.package_name,e.phase,e.status,e.occurred_at,e.checks
    FROM lending_preview_events e WHERE e.stream_id>after_id ORDER BY e.stream_id LIMIT 100;
END $$;

REVOKE ALL ON TABLE fintrust.lending_preview_events FROM PUBLIC;
REVOKE ALL ON FUNCTION fintrust.capture_lending_preview(), fintrust.read_lending_preview(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fintrust.read_lending_preview(bigint) TO fintrust_runtime;

COMMIT;
