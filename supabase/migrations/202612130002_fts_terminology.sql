BEGIN;
SET LOCAL ROLE fintrust_migrator;
SET LOCAL search_path = fintrust, pg_catalog;

ALTER TABLE fhs_models RENAME TO fts_models;
ALTER TABLE fhs_assessments RENAME TO fts_assessments;
ALTER TABLE package_versions RENAME COLUMN min_fhs TO min_fts;
ALTER TABLE applications RENAME COLUMN fhs_assessment_id TO fts_assessment_id;
ALTER TABLE applications RENAME COLUMN fhs_score_at_submission TO fts_score_at_submission;
ALTER TABLE applications RENAME COLUMN min_fhs_at_submission TO min_fts_at_submission;
ALTER TABLE applications RENAME COLUMN fhs_floor_outcome TO fts_floor_outcome;
ALTER TABLE lending_policies RENAME COLUMN min_fhs TO min_fts;
ALTER TABLE lending_financial_states RENAME COLUMN fhs_total TO fts_total;

ALTER FUNCTION guard_application_fhs_floor() RENAME TO guard_application_fts_floor;
ALTER TRIGGER check_application_fhs_floor ON applications RENAME TO check_application_fts_floor;

-- PostgreSQL tracks renamed columns in expressions, but SQL inside function
-- bodies and legacy model identifiers in constraints require an explicit update.
DO $rename$
DECLARE
  item record;
  model_checks text[] := ARRAY[]::text[];
  statement text;
BEGIN
  FOR item IN SELECT c.conname, c.conrelid::regclass AS relation,
                    pg_get_constraintdef(c.oid) AS definition
      FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid
      WHERE r.relnamespace='fintrust'::regnamespace
        AND (c.conname LIKE '%fhs%' OR (r.relname='fts_assessments' AND pg_get_constraintdef(c.oid) LIKE '%FHS-DEMO-%'))
  LOOP
    IF item.definition LIKE '%FHS-DEMO-%' THEN
      EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',item.relation,item.conname);
      model_checks := array_append(model_checks, format('ALTER TABLE %s ADD CONSTRAINT %I %s',
        item.relation,replace(item.conname,'fhs','fts'),replace(item.definition,'FHS','FTS')));
    ELSE
      EXECUTE format('ALTER TABLE %s RENAME CONSTRAINT %I TO %I',
        item.relation,item.conname,replace(item.conname,'fhs','fts'));
    END IF;
  END LOOP;

  FOR item IN SELECT indexname FROM pg_indexes WHERE schemaname='fintrust' AND indexname LIKE '%fhs%'
  LOOP
    EXECUTE format('ALTER INDEX fintrust.%I RENAME TO %I',item.indexname,replace(item.indexname,'fhs','fts'));
  END LOOP;

  INSERT INTO fts_models(version,scoring_rules,active)
  SELECT replace(version,'FHS-DEMO-','FTS-DEMO-'),
    CASE WHEN scoring_rules->>'model'=version
      THEN jsonb_set(scoring_rules,'{model}',to_jsonb(replace(version,'FHS-DEMO-','FTS-DEMO-')))
      ELSE scoring_rules END,active
  FROM fts_models WHERE version LIKE 'FHS-DEMO-%';

  UPDATE fts_assessments SET model_version=replace(model_version,'FHS-DEMO-','FTS-DEMO-')
  WHERE model_version LIKE 'FHS-DEMO-%';
  UPDATE lending_financial_states SET model_version=replace(model_version,'FHS-DEMO-','FTS-DEMO-')
  WHERE model_version LIKE 'FHS-DEMO-%';
  DELETE FROM fts_models WHERE version LIKE 'FHS-DEMO-%';

  FOREACH statement IN ARRAY model_checks LOOP
    EXECUTE statement;
  END LOOP;

  FOR item IN SELECT pg_get_functiondef(oid) AS definition FROM pg_proc
    WHERE pronamespace='fintrust'::regnamespace AND prosrc ~ 'fhs|FHS'
  LOOP
    EXECUTE replace(replace(item.definition,'fhs','fts'),'FHS','FTS');
  END LOOP;
END;
$rename$;

UPDATE consents SET scopes=array_replace(scopes,'fhs','fts') WHERE 'fhs'=ANY(scopes);
UPDATE lending_application_states SET reason_codes=array_replace(reason_codes,'FHS_FLOOR','FTS_FLOOR')
WHERE 'FHS_FLOOR'=ANY(reason_codes);
UPDATE lending_report_inputs SET facts=
  (CASE WHEN facts ? 'minFhs' THEN (facts-'minFhs')||jsonb_build_object('minFts',facts->'minFhs') ELSE facts END)
  || CASE WHEN facts->>'modelVersion' LIKE 'FHS-DEMO-%'
    THEN jsonb_build_object('modelVersion',replace(facts->>'modelVersion','FHS-DEMO-','FTS-DEMO-')) ELSE '{}'::jsonb END
  || CASE WHEN facts->'reasonCodes' @> '["FHS_FLOOR"]'
    THEN jsonb_build_object('reasonCodes',replace((facts->'reasonCodes')::text,'"FHS_FLOOR"','"FTS_FLOOR"')::jsonb)
    ELSE '{}'::jsonb END
WHERE facts ? 'minFhs' OR facts->>'modelVersion' LIKE 'FHS-DEMO-%' OR facts->'reasonCodes' @> '["FHS_FLOOR"]';

UPDATE lending_preview_events SET checks=replace(checks::text,'"FHS_FLOOR"','"FTS_FLOOR"')::jsonb
WHERE checks @> '[{"code":"FHS_FLOOR"}]';

-- Only the JSON projection changes. The encoded request and its fingerprint
-- retain the v1 wire field names and XDR bytes.
UPDATE lending_evaluation_attempts
SET request=jsonb_set(request,'{snapshot}',((request->'snapshot')-'fhs_total') ||
  jsonb_build_object('fts_total',request->'snapshot'->'fhs_total'))
WHERE request->'snapshot' ? 'fhs_total';

CREATE FUNCTION pg_temp.rename_fts_draft_keys(value jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE jsonb_typeof(value)
    WHEN 'object' THEN (SELECT coalesce(jsonb_object_agg(
      replace(replace(key,'Fhs','Fts'),'fhs','fts'),pg_temp.rename_fts_draft_keys(item)), '{}'::jsonb)
      FROM jsonb_each(value) AS entry(key,item))
    WHEN 'array' THEN (SELECT coalesce(jsonb_agg(pg_temp.rename_fts_draft_keys(item) ORDER BY ord), '[]'::jsonb)
      FROM jsonb_array_elements(value) WITH ORDINALITY AS entry(item,ord))
    ELSE value
  END;
$$;
UPDATE wizard_drafts SET payload=pg_temp.rename_fts_draft_keys(payload)
WHERE scope='LENDER_PACKAGE' AND payload::text ~ 'Fhs|fhs';
DROP FUNCTION pg_temp.rename_fts_draft_keys(jsonb);

UPDATE idempotency_requests
SET response=(response-'fhsFloorAssessment') ||
  jsonb_build_object('ftsFloorAssessment',
    CASE WHEN jsonb_typeof(response->'fhsFloorAssessment')='object'
      THEN ((response->'fhsFloorAssessment')-'minFhs') ||
        jsonb_build_object('minFts',response->'fhsFloorAssessment'->'minFhs')
      ELSE response->'fhsFloorAssessment' END)
WHERE response ? 'fhsFloorAssessment';

UPDATE idempotency_requests
SET response=(response-'minFhs') || jsonb_build_object('minFts',response->'minFhs')
WHERE response ? 'minFhs';

UPDATE idempotency_requests
SET response=jsonb_set(response,'{policy}',((response->'policy')-'minFhs') ||
  jsonb_build_object('minFts',response->'policy'->'minFhs'))
WHERE response->'policy' ? 'minFhs';

COMMIT;
