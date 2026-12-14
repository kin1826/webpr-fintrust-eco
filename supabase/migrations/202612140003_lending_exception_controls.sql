BEGIN;
SET LOCAL ROLE fintrust_migrator;

CREATE FUNCTION fintrust.valid_exception_limits(limits jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT CASE WHEN limits IS NULL THEN true WHEN jsonb_typeof(limits)<>'object' THEN false
    ELSE NOT EXISTS (
      SELECT 1 FROM jsonb_each(limits) entry WHERE NOT CASE
        WHEN jsonb_typeof(value)<>'number' OR value::text !~ '^(0|[1-9][0-9]*)$' THEN false
        WHEN key='FTS_FLOOR' THEN value::numeric BETWEEN 0 AND 100
        WHEN key='PROJECTED_DTI' THEN value::numeric BETWEEN 0 AND 10000
        WHEN key='PROJECTED_OBLIGATION' THEN value::numeric BETWEEN 0 AND 9007199254740991
        WHEN key='LATE_HISTORY' THEN value::numeric BETWEEN 0 AND 4294967295
        ELSE false END
    ) END
$$;

ALTER FUNCTION fintrust.valid_lending_rules(jsonb) RENAME TO valid_base_lending_rules;
CREATE FUNCTION fintrust.valid_lending_rules(rules jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT fintrust.valid_base_lending_rules(rules-'exceptionLimits')
    AND fintrust.valid_exception_limits(rules->'exceptionLimits')
$$;
ALTER TABLE fintrust.lending_policies DROP CONSTRAINT lending_policies_rules_check,
  ADD CONSTRAINT lending_policies_rules_check CHECK (fintrust.valid_lending_rules(rules));
ALTER TABLE fintrust.lending_package_drafts DROP CONSTRAINT lending_package_drafts_rules_check,
  ADD CONSTRAINT lending_package_drafts_rules_check CHECK (fintrust.valid_lending_rules(rules));

ALTER TABLE fintrust.lending_application_states DROP CONSTRAINT lending_application_states_outcome_check,
  ADD CONSTRAINT lending_application_states_outcome_check CHECK (
    outcome IN ('CONTRACT_PASS','CONTRACT_FAIL','FLOOR_NOT_MET','DATA_REQUIRED')
  );

CREATE TABLE fintrust.lending_exception_decisions (
  application_id uuid PRIMARY KEY REFERENCES fintrust.admin_decisions(application_id),
  policy_id uuid NOT NULL REFERENCES fintrust.lending_policies(id),
  borrower_revision bigint NOT NULL,
  failed_rules text[] NOT NULL CHECK (cardinality(failed_rules)>0)
);
GRANT SELECT ON fintrust.lending_exception_decisions TO fintrust_runtime;

CREATE FUNCTION fintrust.enforce_lending_exception() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,fintrust AS $$
DECLARE
  app lending_application_states;
  rules jsonb;
  snap jsonb;
  receipt_codes text[];
  code text;
  limit_value numeric;
  obligation numeric;
  income numeric;
  allowed boolean;
BEGIN
  IF NEW.decision<>'APPROVE' THEN RETURN NEW; END IF;
  SELECT * INTO app FROM lending_application_states WHERE application_id=NEW.application_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NEW; END IF;

  SELECT p.rules INTO STRICT rules FROM lending_policies p WHERE p.id=app.policy_id;
  SELECT e.request, ARRAY(SELECT
      (ARRAY['FTS_FLOOR','CASH_FLOW','REPAYMENT_CAPACITY','SAVINGS','RESERVE','INCOME_STABILITY',
        'PROJECTED_OBLIGATION','ACTIVE_OVERDUE','LATE_HISTORY','AMOUNT','TERM','PROJECTED_DTI'])[r::integer]
      FROM jsonb_array_elements_text(e.decision->'reasons') r)
    INTO snap,receipt_codes FROM lending_evaluation_attempts e
    WHERE e.application_id=app.application_id AND e.decision->>'fingerprint'=e.fingerprint
      AND e.decision->>'outcome'='2' AND e.decision->'policy_ref'=e.request->'policy_ref'
      AND e.decision->>'borrower_revision'=app.borrower_revision::text
    ORDER BY e.attempt DESC LIMIT 1;
  IF app.outcome IS DISTINCT FROM 'CONTRACT_FAIL' OR snap IS NULL OR receipt_codes IS DISTINCT FROM app.reason_codes OR coalesce(cardinality(app.reason_codes),0)=0 THEN
    RAISE EXCEPTION 'EXCEPTION_NOT_PERMITTED' USING ERRCODE='23514';
  END IF;
  obligation := (snap->'snapshot'->>'current_monthly_obligation_vnd')::numeric
    + (snap->'snapshot'->>'proposed_monthly_payment_vnd')::numeric;
  income := (snap->>'verified_income_six_month_total_vnd')::numeric;
  FOREACH code IN ARRAY app.reason_codes LOOP
    limit_value := (rules->'exceptionLimits'->>code)::numeric;
    allowed := CASE code
      WHEN 'FTS_FLOOR' THEN (snap->'snapshot'->>'fts_total')::numeric>=limit_value
      WHEN 'LATE_HISTORY' THEN (snap->'snapshot'->>'late_installments')::numeric<=limit_value
      WHEN 'PROJECTED_OBLIGATION' THEN obligation<=limit_value
      WHEN 'PROJECTED_DTI' THEN income>0 AND obligation*60000<=income*limit_value
      ELSE false END;
    IF allowed IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'EXCEPTION_NOT_PERMITTED' USING ERRCODE='23514';
    END IF;
  END LOOP;

  INSERT INTO lending_exception_decisions VALUES (app.application_id,app.policy_id,app.borrower_revision,app.reason_codes);
  RETURN NEW;
END $$;
CREATE TRIGGER enforce_lending_exception AFTER INSERT ON fintrust.admin_decisions
  FOR EACH ROW EXECUTE FUNCTION fintrust.enforce_lending_exception();
REVOKE ALL ON FUNCTION fintrust.valid_lending_rules(jsonb),fintrust.valid_exception_limits(jsonb),
  fintrust.enforce_lending_exception() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fintrust.valid_lending_rules(jsonb),fintrust.valid_exception_limits(jsonb) TO fintrust_runtime;

COMMIT;
