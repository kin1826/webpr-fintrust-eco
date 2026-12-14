BEGIN;
SET LOCAL ROLE fintrust_migrator;

CREATE OR REPLACE FUNCTION fintrust.valid_lending_rules(rules jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE WHEN jsonb_typeof(rules) <> 'object' THEN false ELSE
    rules ?& ARRAY['minCashFlow','minRepaymentCapacity','minSavings','minReserve','minIncomeStability',
                   'maxMonthlyObligationVnd','maxActiveOverdueDays','maxLateInstallments']
    AND rules - ARRAY['minCashFlow','minRepaymentCapacity','minSavings','minReserve','minIncomeStability',
                      'maxMonthlyObligationVnd','maxActiveOverdueDays','maxLateInstallments','maxProjectedDtiBps'] = '{}'::jsonb
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_each(rules) r
       WHERE NOT CASE
         WHEN r.value='null'::jsonb THEN r.key<>'maxMonthlyObligationVnd'
         WHEN jsonb_typeof(r.value)<>'number' OR r.value::text !~ '^(0|[1-9][0-9]*)$' THEN false
         WHEN r.key='maxProjectedDtiBps' THEN r.value::numeric BETWEEN 0 AND 10000
         WHEN r.key='maxMonthlyObligationVnd' THEN r.value::numeric BETWEEN 0 AND 9007199254740991
         WHEN r.key IN ('maxActiveOverdueDays','maxLateInstallments') THEN r.value::numeric BETWEEN 0 AND 4294967295
         ELSE r.value::numeric BETWEEN 0 AND 100
       END
    )
  END
$$;

CREATE OR REPLACE FUNCTION fintrust.capture_lending_preview() RETURNS trigger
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
        AND (p.rules->>'maxProjectedDtiBps' IS NULL OR (
          e.request ? 'verified_income_six_month_total_vnd'
          AND e.request->'snapshot'->>'borrower_revision'=NEW.borrower_revision::text))
        AND (e.decision->>'outcome')=CASE NEW.outcome WHEN 'CONTRACT_PASS' THEN '1' ELSE '2' END
    ) INTO STRICT policy_rules,has_receipt FROM lending_policies p WHERE p.id=NEW.policy_id;
    SELECT jsonb_agg(jsonb_build_object('code',code,'status',CASE
      WHEN code='PROJECTED_DTI' AND 'DATA_REQUIRED'=ANY(NEW.reason_codes) AND EXISTS (
        SELECT 1 FROM lending_evaluation_attempts e WHERE e.application_id=NEW.application_id
          AND e.request->'snapshot'->>'borrower_revision'=NEW.borrower_revision::text
          AND e.request ? 'verified_income_six_month_total_vnd'
          AND coalesce(e.request->>'verified_income_six_month_total_vnd','0')='0'
      ) THEN 'DATA_REQUIRED'
      WHEN NOT has_receipt THEN 'UNKNOWN'
      WHEN code=ANY(NEW.reason_codes) THEN 'FAIL'
      WHEN optional_rule IS NOT NULL AND policy_rules->>optional_rule IS NULL THEN 'SKIPPED'
      ELSE 'PASS' END) ORDER BY position)
    INTO rule_checks FROM (VALUES
      (1,'FTS_FLOOR',NULL),(2,'CASH_FLOW','minCashFlow'),(3,'REPAYMENT_CAPACITY','minRepaymentCapacity'),
      (4,'SAVINGS','minSavings'),(5,'RESERVE','minReserve'),(6,'INCOME_STABILITY','minIncomeStability'),
      (7,'PROJECTED_OBLIGATION',NULL),(8,'ACTIVE_OVERDUE','maxActiveOverdueDays'),
      (9,'LATE_HISTORY','maxLateInstallments'),(10,'AMOUNT',NULL),(11,'TERM',NULL),(12,'PROJECTED_DTI','maxProjectedDtiBps')
    ) AS rules(position,code,optional_rule)
    WHERE code<>'PROJECTED_DTI' OR policy_rules->>'maxProjectedDtiBps' IS NOT NULL;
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

COMMIT;
