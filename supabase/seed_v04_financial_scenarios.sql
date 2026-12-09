BEGIN;
SET LOCAL ROLE fintrust_migrator;

INSERT INTO fintrust.synthetic_financial_scenarios (
  code,version,source,description,monthly_income_vnd,monthly_income_history_vnd,
  monthly_essential_expense_vnd,available_balance_vnd,monthly_debt_payment_vnd,
  outstanding_debt_vnd,payment_status,payment_history_days_late
)
SELECT code,1,'FINTRUST_SYNTHETIC_VN',description,monthly_income_vnd,monthly_income_history_vnd,
       monthly_essential_expense_vnd,available_balance_vnd,monthly_debt_payment_vnd,
       outstanding_debt_vnd,payment_status,payment_history_days_late
FROM (VALUES
  ('VN01','Lương ổn định, trả đúng hạn',18000000,ARRAY[18000000,18000000,18000000],7500000,28000000,2500000,35000000,'ON_TIME',ARRAY[0,0,0]),
  ('VN02','Lương cố định, không có nợ',22000000,ARRAY[22000000,22000000,22000000],9000000,58000000,0,0,'NO_DEBT',ARRAY[]::integer[]),
  ('VN03','Số dư thấp, chi phí gần bằng thu nhập',11000000,ARRAY[11000000,11000000,11000000],9500000,700000,900000,7200000,'ON_TIME',ARRAY[0,0,0]),
  ('VN04','Thu nhập tự do biến động',15000000,ARRAY[8000000,25000000,12000000],8000000,11000000,1800000,19000000,'ON_TIME',ARRAY[0,0,0]),
  ('VN05','Thiếu thông tin thu nhập và số dư',NULL,ARRAY[NULL,12000000,NULL]::bigint[],6500000,NULL,1000000,8000000,'UNKNOWN',ARRAY[0,NULL,NULL]),
  ('VN06','Đã trả trễ ở hai kỳ gần đây',16000000,ARRAY[16000000,16000000,16000000],8500000,5500000,3000000,30000000,'LATE',ARRAY[0,12,7]),
  ('VN07','Khoản trả kỳ hiện tại đang quá hạn',12500000,ARRAY[13000000,12500000,12000000],8000000,1700000,4300000,62000000,'OVERDUE',ARRAY[0,0,23]),
  ('VN08','Thu nhập theo mùa, chưa có nghĩa vụ nợ',14000000,ARRAY[24000000,13000000,5000000],7000000,16000000,0,0,'NO_DEBT',ARRAY[]::integer[]),
  ('VN09','Thiếu dữ liệu nghĩa vụ và lịch sử nợ',19000000,ARRAY[19000000,19000000,19000000],10000000,12500000,NULL,NULL,'UNKNOWN',ARRAY[NULL,NULL,NULL]::integer[]),
  ('VN10','Dư nợ cao, các kỳ đã trả đúng hạn',32000000,ARRAY[31000000,32000000,33000000],11500000,42000000,12000000,310000000,'ON_TIME',ARRAY[0,0,0])
) AS scenario (
  code,description,monthly_income_vnd,monthly_income_history_vnd,monthly_essential_expense_vnd,
  available_balance_vnd,monthly_debt_payment_vnd,outstanding_debt_vnd,payment_status,payment_history_days_late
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
  payment_history_days_late=EXCLUDED.payment_history_days_late;

COMMIT;
