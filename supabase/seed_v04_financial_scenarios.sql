BEGIN;
SET LOCAL ROLE fintrust_migrator;

INSERT INTO fintrust.synthetic_financial_scenarios (
  code,version,source,description,monthly_income_vnd,monthly_income_history_vnd,
  monthly_essential_expense_vnd,available_balance_vnd,monthly_debt_payment_vnd,
  outstanding_debt_vnd,payment_status,payment_history_days_late,source_date,has_debt,remaining_debt_months
)
SELECT code,1,'FINTRUST_SYNTHETIC_VN',description,monthly_income_vnd,monthly_income_history_vnd,
       monthly_essential_expense_vnd,available_balance_vnd,monthly_debt_payment_vnd,
       outstanding_debt_vnd,payment_status,payment_history_days_late,DATE '2026-12-09',has_debt,remaining_debt_months
FROM (VALUES
  ('VN01','Lương ổn định, trả đúng hạn',18000000,ARRAY[18000000,18000000,18000000],7500000,28000000,2500000,35000000,'ON_TIME',ARRAY[0,0,0],true,14),
  ('VN02','Lương cố định, không có nợ',22000000,ARRAY[22000000,22000000,22000000],9000000,58000000,0,0,'NO_DEBT',ARRAY[]::integer[],false,0),
  ('VN03','Số dư thấp, chi phí gần bằng thu nhập',11000000,ARRAY[11000000,11000000,11000000],9500000,700000,900000,7200000,'ON_TIME',ARRAY[0,0,0],true,8),
  ('VN04','Thu nhập tự do biến động',15000000,ARRAY[8000000,25000000,12000000],8000000,11000000,1800000,19000000,'ON_TIME',ARRAY[0,0,0],true,10),
  ('VN05','Thiếu thông tin thu nhập và số dư',NULL,ARRAY[NULL,12000000,NULL]::bigint[],6500000,NULL,1000000,8000000,'UNKNOWN',ARRAY[0,NULL,NULL],true,8),
  ('VN06','Đã trả trễ ở hai kỳ gần đây',16000000,ARRAY[16000000,16000000,16000000],8500000,5500000,3000000,30000000,'LATE',ARRAY[0,12,7],true,10),
  ('VN07','Khoản trả kỳ hiện tại đang quá hạn',12500000,ARRAY[13000000,12500000,12000000],8000000,1700000,4300000,62000000,'OVERDUE',ARRAY[0,0,23],true,14),
  ('VN08','Thu nhập theo mùa, chưa có nghĩa vụ nợ',14000000,ARRAY[24000000,13000000,5000000],7000000,16000000,0,0,'NO_DEBT',ARRAY[]::integer[],false,0),
  ('VN09','Thiếu dữ liệu nghĩa vụ và lịch sử nợ',19000000,ARRAY[19000000,19000000,19000000],10000000,12500000,NULL,NULL,'UNKNOWN',ARRAY[NULL,NULL,NULL]::integer[],NULL,NULL),
  ('VN10','Dư nợ cao, các kỳ đã trả đúng hạn',32000000,ARRAY[31000000,32000000,33000000],11500000,42000000,12000000,310000000,'ON_TIME',ARRAY[0,0,0],true,25)
) AS scenario (
  code,description,monthly_income_vnd,monthly_income_history_vnd,monthly_essential_expense_vnd,
  available_balance_vnd,monthly_debt_payment_vnd,outstanding_debt_vnd,payment_status,payment_history_days_late,has_debt,remaining_debt_months
)
ON CONFLICT (code,version) DO UPDATE SET
  source=EXCLUDED.source,
  description=EXCLUDED.description,
  monthly_income_vnd=EXCLUDED.monthly_income_vnd,
  monthly_income_history_vnd=EXCLUDED.monthly_income_history_vnd,
  monthly_essential_expense_vnd=EXCLUDED.monthly_essential_expense_vnd,
  available_balance_vnd=EXCLUDED.available_balance_vnd,
  monthly_debt_payment_vnd=EXCLUDED.monthly_debt_payment_vnd,
  outstanding_debt_vnd=EXCLUDED.outstanding_debt_vnd,
  payment_status=EXCLUDED.payment_status,
  payment_history_days_late=EXCLUDED.payment_history_days_late,
  source_date=EXCLUDED.source_date,
  has_debt=EXCLUDED.has_debt,
  remaining_debt_months=EXCLUDED.remaining_debt_months;

ALTER TABLE fintrust.synthetic_financial_scenarios VALIDATE CONSTRAINT synthetic_debt_consistency;

INSERT INTO fintrust.demo_banks(code,name,display_order) VALUES
  ('BIDV','BIDV',1),('OCB','OCB',2),('VPBANK','VPBank',3)
ON CONFLICT (code) DO UPDATE SET name=EXCLUDED.name,display_order=EXCLUDED.display_order;

INSERT INTO fintrust.demo_bank_accounts(ref,bank_code,account_number,scenario_code,dataset_version,label) VALUES
  ('BIDV-VN01-V1','BIDV','0000000001','VN01',1,'Thu nhập ổn định'),
  ('BIDV-VN02-V1','BIDV','0000000002','VN02',1,'Không có nợ'),
  ('BIDV-VN03-V1','BIDV','0000000003','VN03',1,'Dòng tiền thấp'),
  ('OCB-VN04-V1','OCB','0000000004','VN04',1,'Thu nhập biến động'),
  ('OCB-VN05-V1','OCB','0000000005','VN05',1,'Thiếu dữ liệu'),
  ('OCB-VN06-V1','OCB','0000000006','VN06',1,'Đã trả trễ'),
  ('VPBANK-VN07-V1','VPBANK','0000000007','VN07',1,'Đang quá hạn'),
  ('VPBANK-VN08-V1','VPBANK','0000000008','VN08',1,'Thu nhập theo mùa'),
  ('VPBANK-VN09-V1','VPBANK','0000000009','VN09',1,'Thiếu dữ liệu nợ'),
  ('VPBANK-VN10-V1','VPBANK','0000000010','VN10',1,'Dư nợ cao')
ON CONFLICT (ref) DO UPDATE SET label=EXCLUDED.label;

COMMIT;
