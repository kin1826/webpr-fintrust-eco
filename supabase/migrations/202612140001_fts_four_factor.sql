BEGIN;
SET LOCAL ROLE fintrust_migrator;

INSERT INTO fintrust.fts_models(version,scoring_rules,active)
VALUES ('FTS-DEMO-0.2','{
  "model":"FTS-DEMO-0.2","currency":"VND","months":6,"timezone":"Asia/Ho_Chi_Minh",
  "weights":{"repaymentCapacity":30,"savings":25,"reserve":25,"incomeStability":20},
  "points":[100,85,65,40,0],"dtiMaxPct":[15,25,35,50],"srMinPct":[25,15,5,0],
  "efMinMonths":[6,3,1,0.5],"cvMaxPct":[5,15,30,50],
  "reserveDenominator":"MONTHLY_ESSENTIAL_EXPENSE_EXCLUDING_DEBT","rounding":"HALF_UP"
}',true);

ALTER TABLE fintrust.fts_assessments
  DROP CONSTRAINT scoring_engine_provenance,
  DROP CONSTRAINT fts_component_total_matches,
  ADD COLUMN savings_score smallint CHECK (savings_score IN (0,40,65,85,100)),
  ADD COLUMN reserve_score smallint CHECK (reserve_score IN (0,40,65,85,100)),
  ADD COLUMN income_stability_score smallint CHECK (income_stability_score IN (0,40,65,85,100)),
  ADD COLUMN fts_inputs jsonb,
  ADD COLUMN fts_metrics jsonb,
  ADD CONSTRAINT scoring_engine_provenance CHECK (
    (model_version NOT IN ('FTS-DEMO-5-V1','FTS-DEMO-0.2') AND engine_source IS NULL) OR
    (model_version IN ('FTS-DEMO-5-V1','FTS-DEMO-0.2') AND NOT is_fixture AND engine_source IS NOT NULL
      AND engine_source IN ('backend-local','soroban-local') AND (score IS NULL OR score=trunc(score)))
  ),
  ADD CONSTRAINT fts_assessment_inputs_match_model CHECK (
    CASE WHEN model_version='FTS-DEMO-0.2' THEN fts_inputs IS NOT NULL AND jsonb_typeof(fts_inputs)='object'
      ELSE fts_inputs IS NULL END
  ),
  ADD CONSTRAINT fts_component_total_matches CHECK (
    CASE WHEN model_version='FTS-DEMO-0.2' AND readiness='READY' THEN
      cash_flow_score IS NOT NULL AND repayment_capacity_score IS NOT NULL
      AND repayment_capacity_score IN (0,40,65,85,100)
      AND savings_score IS NOT NULL AND reserve_score IS NOT NULL AND income_stability_score IS NOT NULL
      AND fts_metrics IS NOT NULL AND jsonb_typeof(fts_metrics)='object'
      AND score IS NOT NULL AND score=(30*repayment_capacity_score+25*savings_score+25*reserve_score+20*income_stability_score+50)/100
    ELSE savings_score IS NULL AND reserve_score IS NULL AND income_stability_score IS NULL AND fts_metrics IS NULL
      AND ((cash_flow_score IS NULL AND repayment_capacity_score IS NULL)
        OR (model_version='FTS-DEMO-5-V1' AND readiness='READY'
          AND cash_flow_score IS NOT NULL AND repayment_capacity_score IS NOT NULL
          AND score=(7*cash_flow_score+3*repayment_capacity_score+5)/10))
    END
  );

-- PostgreSQL may name this cross-column check after the table.
DO $migration$
DECLARE old_constraint name;
BEGIN
  SELECT conname INTO STRICT old_constraint FROM pg_constraint
  WHERE conrelid='fintrust.lending_financial_states'::regclass AND contype='c'
    AND pg_get_constraintdef(oid) LIKE '%fts_total%cash_flow_score%repayment_capacity_score%';
  EXECUTE format('ALTER TABLE fintrust.lending_financial_states DROP CONSTRAINT %I',old_constraint);
END;
$migration$;

ALTER TABLE fintrust.lending_financial_states
  ADD COLUMN savings_score smallint CHECK (savings_score IN (0,40,65,85,100)),
  ADD COLUMN reserve_score smallint CHECK (reserve_score IN (0,40,65,85,100)),
  ADD COLUMN income_stability_score smallint CHECK (income_stability_score IN (0,40,65,85,100)),
  ADD COLUMN fts_inputs jsonb,
  ADD COLUMN fts_metrics jsonb,
  ADD CONSTRAINT lending_financial_states_fts_total_check CHECK (
    CASE WHEN model_version='FTS-DEMO-0.2' THEN
      repayment_capacity_score IN (0,40,65,85,100)
      AND savings_score IS NOT NULL AND reserve_score IS NOT NULL AND income_stability_score IS NOT NULL
      AND fts_inputs IS NOT NULL AND jsonb_typeof(fts_inputs)='object'
      AND fts_metrics IS NOT NULL AND jsonb_typeof(fts_metrics)='object'
      AND fts_total=(30*repayment_capacity_score+25*savings_score+25*reserve_score+20*income_stability_score+50)/100
    ELSE savings_score IS NULL AND reserve_score IS NULL AND income_stability_score IS NULL
      AND fts_inputs IS NULL AND fts_metrics IS NULL
      AND fts_total=(7*cash_flow_score+3*repayment_capacity_score+5)/10
    END
  );

ALTER TABLE fintrust.synthetic_financial_scenarios
  ADD COLUMN monthly_expense_excluding_debt_vnd bigint
    CHECK (monthly_expense_excluding_debt_vnd>=monthly_essential_expense_vnd),
  ADD CONSTRAINT fts_demo_income_window CHECK (version<>2 OR cardinality(monthly_income_history_vnd)=6);

-- Version 2 defines a complete synthetic observation window from June to November 2026.
-- VN05 and VN09 intentionally exercise insufficient income and unconfirmed debt.
INSERT INTO fintrust.synthetic_financial_scenarios (
  code,version,source,description,monthly_income_vnd,monthly_income_history_vnd,
  monthly_essential_expense_vnd,monthly_expense_excluding_debt_vnd,available_balance_vnd,monthly_debt_payment_vnd,
  outstanding_debt_vnd,payment_status,payment_history_days_late,source_date,has_debt,remaining_debt_months
)
SELECT code,2,'FINTRUST_SYNTHETIC_VN',description,income,history,essentials,expenses,reserve,debt,
  outstanding,payment_status,late_days,DATE '2026-12-01',has_debt,remaining_months
FROM (VALUES
  ('VN01','Lương ổn định, trả đúng hạn',15000000,ARRAY[15000000,15000000,15000000,15000000,15000000,15000000],6000000,9000000,36000000,3000000,42000000,'ON_TIME',ARRAY[0,0,0],true,14),
  ('VN02','Lương cố định, không có nợ',22000000,ARRAY[22000000,22000000,22000000,22000000,22000000,22000000],9000000,12500000,58000000,0,0,'NO_DEBT',ARRAY[]::integer[],false,0),
  ('VN03','Số dư thấp, chi phí gần bằng thu nhập',11000000,ARRAY[11000000,11000000,11000000,11000000,11000000,11000000],9500000,10000000,700000,900000,7200000,'ON_TIME',ARRAY[0,0,0],true,8),
  ('VN04','Thu nhập tự do biến động',15000000,ARRAY[12000000,18000000,12000000,18000000,12000000,18000000],6000000,7500000,24000000,6000000,60000000,'ON_TIME',ARRAY[0,0,0],true,10),
  ('VN05','Thiếu thông tin thu nhập và số dư',NULL,ARRAY[NULL,12000000,NULL,11000000,NULL,12000000],6500000,8000000,NULL,1000000,8000000,'UNKNOWN',ARRAY[0,NULL,NULL],true,8),
  ('VN06','Đã trả trễ ở hai kỳ gần đây',16000000,ARRAY[16000000,16000000,16000000,16000000,16000000,16000000],8500000,10000000,5500000,3000000,30000000,'LATE',ARRAY[0,12,7],true,10),
  ('VN07','Khoản trả kỳ hiện tại đang quá hạn',12500000,ARRAY[12000000,12500000,13000000,13000000,12500000,12000000],8000000,9000000,1700000,4300000,62000000,'OVERDUE',ARRAY[0,0,23],true,14),
  ('VN08','Thu nhập theo mùa, chưa có nghĩa vụ nợ',14000000,ARRAY[24000000,13000000,5000000,24000000,13000000,5000000],7000000,8500000,16000000,0,0,'NO_DEBT',ARRAY[]::integer[],false,0),
  ('VN09','Thiếu dữ liệu nghĩa vụ và lịch sử nợ',19000000,ARRAY[19000000,19000000,19000000,19000000,19000000,19000000],10000000,12500000,12500000,NULL,NULL,'UNKNOWN',ARRAY[NULL,NULL,NULL]::integer[],NULL,NULL),
  ('VN10','Dư nợ cao, các kỳ đã trả đúng hạn',32000000,ARRAY[31000000,32000000,33000000,31000000,32000000,33000000],11500000,16000000,42000000,12000000,310000000,'ON_TIME',ARRAY[0,0,0],true,25)
) AS scenarios(code,description,income,history,essentials,expenses,reserve,debt,outstanding,payment_status,late_days,has_debt,remaining_months);

ALTER TABLE fintrust.lending_lookup_requests
  ADD COLUMN data_model_version text NOT NULL DEFAULT 'FTS-DEMO-5-V1'
    REFERENCES fintrust.fts_models(version);

ALTER TABLE fintrust.lending_lookup_sandbox_observations
  ADD COLUMN observation_v2 jsonb CHECK (jsonb_typeof(observation_v2)='object');

UPDATE fintrust.lending_lookup_sandbox_observations
SET observation_v2=CASE source_key
  WHEN 'org-hai-dang' THEN
    '{"income":{"windowEndMonth":"2026-11","monthlyIncomeHistoryVnd":[20000000,21000000,22000000,20000000,21000000,22000000]},"reserve":{"reserveBalanceVnd":42000000}}'
  WHEN 'BIDV' THEN '{"savings":{"availableVnd":0},"reserve":{"reserveBalanceVnd":0}}'
  WHEN 'OCB' THEN '{"expenses":{"windowEndMonth":"2026-11","monthlyEssentialExpenseVnd":7500000,"monthlyExpenseExcludingDebtVnd":9000000}}'
  ELSE observation
END;

ALTER TABLE fintrust.financial_snapshots
  DROP CONSTRAINT mock_snapshot_provenance,
  ADD CONSTRAINT mock_snapshot_provenance CHECK (
    (bank_account_id IS NULL AND bank_read_consent_id IS NULL
      AND source_version NOT LIKE 'mock-bank-v1:%' AND source_version NOT LIKE 'demo-bank-v1:%'
      AND source_version NOT LIKE 'demo-bank-v2:%')
    OR (bank_account_id IS NOT NULL AND bank_read_consent_id IS NOT NULL
      AND source_version IN ('mock-bank-v1:' || bank_account_id::text,
        'demo-bank-v1:' || bank_read_consent_id::text,'demo-bank-v2:' || bank_read_consent_id::text))
  );

CREATE OR REPLACE FUNCTION fintrust.require_mock_snapshot_consent() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, fintrust AS $$
BEGIN
  IF NEW.bank_read_consent_id IS NOT NULL THEN
    PERFORM 1 FROM fintrust.consents c JOIN fintrust.bank_accounts a
      ON a.id=NEW.bank_account_id AND a.borrower_id=c.borrower_id
     WHERE c.id=NEW.bank_read_consent_id AND c.borrower_id=NEW.borrower_id AND c.purpose='BANK_READ'
       AND (
         (a.demo_account_ref IS NULL AND c.policy_version='DEMO-1'
           AND c.scopes @> ARRAY['balances','transactions']::text[] AND NEW.source_version LIKE 'mock-bank-v1:%')
         OR (a.demo_account_ref IS NOT NULL AND c.policy_version='FINTRUST-BANK-DEMO-1'
           AND c.scopes @> ARRAY['monthlyEssentialExpenseVnd','hasDebt','outstandingDebtVnd','remainingDebtMonths','monthlyIncomeVnd']::text[]
           AND NEW.source_version LIKE 'demo-bank-v1:%')
         OR (a.demo_account_ref IS NOT NULL AND c.policy_version='FINTRUST-BANK-DEMO-2'
           AND c.scopes @> ARRAY['monthlyEssentialExpenseVnd','hasDebt','outstandingDebtVnd','remainingDebtMonths',
             'monthlyIncomeHistoryVnd','monthlyExpenseExcludingDebtVnd','reserveBalanceVnd','monthlyDebtPaymentVnd']::text[]
           AND NEW.source_version LIKE 'demo-bank-v2:%')
       )
       AND c.revoked_at IS NULL AND c.granted_at<=NEW.captured_at AND c.expires_at>NEW.captured_at
       AND c.granted_at<=statement_timestamp() AND c.expires_at>statement_timestamp()
       FOR SHARE OF c;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Active mock bank consent is required before snapshot' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION fintrust.guard_application_fts_floor() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, fintrust AS $$
DECLARE
  floor_score integer;
  actual_score numeric;
BEGIN
  IF NEW.submitted_at IS NULL OR (TG_OP='UPDATE' AND OLD.submitted_at IS NOT NULL) THEN RETURN NEW; END IF;
  SELECT min_fts INTO floor_score FROM fintrust.package_versions WHERE id=NEW.package_version_id FOR SHARE;

  IF floor_score IS NOT NULL OR EXISTS (
    SELECT 1 FROM fintrust.bank_accounts
     WHERE id=NEW.payout_account_id AND borrower_id=NEW.borrower_id AND demo_account_ref IS NOT NULL
  ) THEN
    SELECT coalesce(current_state.fts_total,f.score) INTO actual_score FROM fintrust.fts_assessments f
    LEFT JOIN LATERAL (
      SELECT fs.fts_total FROM fintrust.lending_financial_states fs
      WHERE fs.borrower_id=f.borrower_id AND fs.assessment_id=f.id AND fs.lookup_request_id IS NULL
        AND EXISTS (SELECT 1 FROM fintrust.lending_policies lp WHERE lp.package_version_id=NEW.package_version_id)
      ORDER BY fs.revision DESC LIMIT 1
    ) current_state ON true
    JOIN fintrust.demo_bank_links l ON l.snapshot_id=f.snapshot_id AND l.borrower_id=f.borrower_id
    JOIN fintrust.financial_snapshots s ON s.id=l.snapshot_id AND s.borrower_id=l.borrower_id
    JOIN fintrust.consents c ON c.id=l.consent_id AND c.borrower_id=l.borrower_id
    JOIN fintrust.bank_accounts a ON a.id=l.account_id AND a.borrower_id=l.borrower_id
    WHERE f.id=NEW.fts_assessment_id AND f.borrower_id=NEW.borrower_id AND f.model_version='FTS-DEMO-0.2'
      AND f.readiness='READY' AND NOT f.is_fixture
      AND a.id=NEW.payout_account_id AND a.linked
      AND c.policy_version='FINTRUST-BANK-DEMO-2' AND c.revoked_at IS NULL
      AND c.granted_at<=statement_timestamp() AND c.expires_at>statement_timestamp()
      AND s.source_version='demo-bank-v2:' || c.id::text
      AND s.synthetic_inputs->>'source'='FINTRUST_SYNTHETIC_VN';
  ELSE
    SELECT f.score INTO actual_score FROM fintrust.fts_assessments f
    JOIN fintrust.fts_models m ON m.version=f.model_version
    WHERE f.id=NEW.fts_assessment_id AND f.borrower_id=NEW.borrower_id
      AND f.readiness='READY' AND f.engine_source IS NULL AND (f.is_fixture OR m.active);
  END IF;
  IF actual_score IS NULL THEN
    RAISE EXCEPTION 'A valid FTS assessment is required' USING ERRCODE='23514';
  END IF;

  NEW.fts_score_at_submission := actual_score;
  NEW.min_fts_at_submission := floor_score;
  NEW.fts_floor_outcome := CASE WHEN floor_score IS NULL THEN 'NO_FLOOR'
    WHEN actual_score < floor_score THEN 'BELOW_FLOOR'
    ELSE 'MEETS_FLOOR' END;
  RETURN NEW;
END $$;

COMMIT;
