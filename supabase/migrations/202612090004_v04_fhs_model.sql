BEGIN;
SET LOCAL ROLE fintrust_migrator;

INSERT INTO fintrust.fhs_models(version,scoring_rules,active)
VALUES ('FHS-DEMO-5-V1','{"currency":"VND","cashWeight":70,"debtWeight":30,"model":"FHS-DEMO-5-V1"}',true);

ALTER TABLE fintrust.fhs_assessments
  ADD COLUMN engine_source text,
  ADD CONSTRAINT scoring_engine_provenance CHECK (
    (model_version <> 'FHS-DEMO-5-V1' AND engine_source IS NULL) OR
    (model_version = 'FHS-DEMO-5-V1' AND NOT is_fixture AND engine_source IS NOT NULL
      AND engine_source IN ('backend-local','soroban-local') AND (score IS NULL OR score=trunc(score)))
  );

COMMIT;
