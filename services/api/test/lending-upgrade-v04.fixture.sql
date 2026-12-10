-- Historical v0.4 Bank Link and score fixture. Apply before lending migrations
-- in a fresh disposable database that already has seed.sql and the v0.4 seed.
BEGIN;
SET LOCAL ROLE fintrust_migrator;

INSERT INTO fintrust.consents(id,borrower_id,purpose,scopes,policy_version,granted_at,expires_at)
VALUES ('b0000000-0000-4000-8000-0000000000a1','3992cd65-f6f0-5782-8f79-9b3f20709580','BANK_READ',
  ARRAY['monthlyEssentialExpenseVnd','hasDebt','outstandingDebtVnd','remainingDebtMonths','monthlyIncomeVnd'],
  'FINTRUST-BANK-DEMO-1',statement_timestamp(),statement_timestamp()+interval '30 days');

INSERT INTO fintrust.bank_accounts(id,borrower_id,account_mask,linked,demo_account_ref)
VALUES ('b0000000-0000-4000-8000-0000000000a2','3992cd65-f6f0-5782-8f79-9b3f20709580','****0001',true,'BIDV-VN01-V1');

INSERT INTO fintrust.financial_snapshots(id,borrower_id,source_version,captured_at,synthetic_inputs,bank_account_id,bank_read_consent_id)
VALUES ('b0000000-0000-4000-8000-0000000000a3','3992cd65-f6f0-5782-8f79-9b3f20709580',
  'demo-bank-v1:b0000000-0000-4000-8000-0000000000a1',statement_timestamp(),
  '{"source":"FINTRUST_SYNTHETIC_VN","sourceDate":"2026-12-09","scenarioCode":"VN01","datasetVersion":1,
    "monthlyEssentialExpenseVnd":"7500000","hasDebt":true,"outstandingDebtVnd":"35000000",
    "remainingDebtMonths":14,"monthlyIncomeVnd":"18000000"}',
  'b0000000-0000-4000-8000-0000000000a2','b0000000-0000-4000-8000-0000000000a1');

INSERT INTO fintrust.demo_bank_links(borrower_id,account_id,consent_id,snapshot_id)
VALUES ('3992cd65-f6f0-5782-8f79-9b3f20709580','b0000000-0000-4000-8000-0000000000a2',
  'b0000000-0000-4000-8000-0000000000a1','b0000000-0000-4000-8000-0000000000a3');

INSERT INTO fintrust.fhs_assessments(id,borrower_id,snapshot_id,model_version,readiness,score,assessed_at,engine_source)
VALUES ('b0000000-0000-4000-8000-0000000000a4','3992cd65-f6f0-5782-8f79-9b3f20709580',
  'b0000000-0000-4000-8000-0000000000a3','FHS-DEMO-5-V1','READY',84,statement_timestamp(),'backend-local');

COMMIT;
