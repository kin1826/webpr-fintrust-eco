BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.synthetic_financial_scenarios
  DROP CONSTRAINT synthetic_financial_scenarios_code_check,
  ADD CONSTRAINT synthetic_financial_scenarios_code_check
    CHECK (code ~ '^VN(0[1-9]|1[0-9]|20)$');

INSERT INTO fintrust.synthetic_financial_scenarios (
  code,version,source,description,monthly_income_vnd,monthly_income_history_vnd,
  monthly_essential_expense_vnd,monthly_expense_excluding_debt_vnd,available_balance_vnd,
  monthly_debt_payment_vnd,outstanding_debt_vnd,payment_status,payment_history_days_late,source_date,
  has_debt,remaining_debt_months
)
SELECT code,2,'FINTRUST_SYNTHETIC_VN',label,income,history,essentials,expenses,reserve,
  0,0,'NO_DEBT',ARRAY[]::integer[],DATE '2026-12-01',false,0
FROM (VALUES
  ('VN16','Thu nhập cao ổn định 06',34000000,ARRAY[33500000,34000000,34500000,34000000,33500000,34500000],10800000,19500000,75000000),
  ('VN17','Thu nhập cao ổn định 07',38000000,ARRAY[37000000,38000000,39000000,38000000,38000000,38000000],12400000,22900000,85000000),
  ('VN18','Thu nhập cao ổn định 08',43000000,ARRAY[42000000,43000000,44000000,43000000,42000000,44000000],14200000,26200000,96000000),
  ('VN19','Thu nhập cao ổn định 09',48000000,ARRAY[47000000,48000000,49000000,48000000,49000000,47000000],15800000,29000000,105000000),
  ('VN20','Thu nhập cao ổn định 10',56000000,ARRAY[55000000,56000000,57000000,56000000,57000000,55000000],17800000,34000000,125000000)
) AS fixtures(code,label,income,history,essentials,expenses,reserve);

INSERT INTO fintrust.demo_bank_accounts(ref,bank_code,account_number,scenario_code,dataset_version,label)
VALUES
  ('BIDV-VN16-V2','BIDV','0000000016','VN16',2,'Thu nhập cao ổn định 06'),
  ('BIDV-VN17-V2','BIDV','0000000017','VN17',2,'Thu nhập cao ổn định 07'),
  ('OCB-VN18-V2','OCB','0000000018','VN18',2,'Thu nhập cao ổn định 08'),
  ('OCB-VN19-V2','OCB','0000000019','VN19',2,'Thu nhập cao ổn định 09'),
  ('VPBANK-VN20-V2','VPBANK','0000000020','VN20',2,'Thu nhập cao ổn định 10');

COMMIT;
