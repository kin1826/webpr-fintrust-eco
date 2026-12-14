BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.synthetic_financial_scenarios
  DROP CONSTRAINT synthetic_financial_scenarios_code_check,
  ADD CONSTRAINT synthetic_financial_scenarios_code_check
    CHECK (code ~ '^VN(0[1-9]|1[0-5])$');

INSERT INTO fintrust.synthetic_financial_scenarios (
  code,version,source,description,monthly_income_vnd,monthly_income_history_vnd,
  monthly_essential_expense_vnd,monthly_expense_excluding_debt_vnd,available_balance_vnd,
  monthly_debt_payment_vnd,outstanding_debt_vnd,payment_status,payment_history_days_late,source_date,
  has_debt,remaining_debt_months
)
SELECT code,2,'FINTRUST_SYNTHETIC_VN',label,income,history,essentials,expenses,reserve,
  0,0,'NO_DEBT',ARRAY[]::integer[],DATE '2026-12-01',false,0
FROM (VALUES
  ('VN11','Thu nhập cao ổn định 01',32000000,ARRAY[32000000,32000000,32000000,32000000,32000000,32000000],10500000,18700000,72000000),
  ('VN12','Thu nhập cao ổn định 02',36000000,ARRAY[35000000,36000000,36000000,37000000,36000000,36000000],12000000,21700000,82000000),
  ('VN13','Thu nhập cao ổn định 03',40000000,ARRAY[40000000,39000000,41000000,40000000,40000000,40000000],13500000,24500000,90000000),
  ('VN14','Thu nhập cao ổn định 04',45000000,ARRAY[44000000,45000000,46000000,44000000,45000000,46000000],15000000,27900000,97000000),
  ('VN15','Thu nhập cao ổn định 05',52000000,ARRAY[51000000,52000000,53000000,52000000,52000000,52000000],17500000,32500000,110000000)
) AS fixtures(code,label,income,history,essentials,expenses,reserve);

-- A fresh database runs migrations before the optional development seed.
INSERT INTO fintrust.demo_banks(code,name,display_order) VALUES
  ('BIDV','BIDV',1),('OCB','OCB',2),('VPBANK','VPBank',3)
ON CONFLICT (code) DO NOTHING;

INSERT INTO fintrust.demo_bank_accounts(ref,bank_code,account_number,scenario_code,dataset_version,label)
VALUES
  ('BIDV-VN11-V2','BIDV','0000000011','VN11',2,'Thu nhập cao ổn định 01'),
  ('BIDV-VN12-V2','BIDV','0000000012','VN12',2,'Thu nhập cao ổn định 02'),
  ('OCB-VN13-V2','OCB','0000000013','VN13',2,'Thu nhập cao ổn định 03'),
  ('OCB-VN14-V2','OCB','0000000014','VN14',2,'Thu nhập cao ổn định 04'),
  ('VPBANK-VN15-V2','VPBANK','0000000015','VN15',2,'Thu nhập cao ổn định 05');

WITH fixtures AS (
  INSERT INTO fintrust.users(email,display_name,kind,fixture_key)
  SELECT 'clean-' || n || '@example.invalid','Người vay demo sạch ' || n,'BORROWER','user-borrower-clean-' || n
  FROM generate_series(11,15) n
  RETURNING id
)
INSERT INTO fintrust.borrowers(user_id,identity_status,identity_verified_at)
SELECT id,'VERIFIED',statement_timestamp() FROM fixtures;

COMMIT;
