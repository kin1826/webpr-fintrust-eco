# FinTrust — 15 bộ hồ sơ vay demo

Dùng với `npm run demo:web-ios` và Supabase demo. Danh mục tài khoản ngân hàng mẫu đã có trong Supabase. Mỗi dòng dùng một tài khoản người vay mới do bạn tự đăng ký, kể cả khi dùng lại cùng số tài khoản ngân hàng mô phỏng. Một số tài khoản mô phỏng có thể dùng cho nhiều người vay demo, và mỗi người có liên kết, điểm và hồ sơ riêng.

**Test nhanh 3 nhánh:** A01, B01, C01. Cả ba dùng chung một gói để tiện đối chiếu.

## Gói vay đã công bố

| Mục | Giá trị |
|---|---|
| Gói vay | **FinTrust Demo - Kiểm thử 15 hồ sơ** |
| Tổ chức cho vay | **Hải Đăng Demo** |
| Gói / phiên bản | `a31ec011-8866-4c63-b25e-f81abc71b676` / `37ea799b-238d-4263-935e-f71a0b02a56d` |
| Policy | `LENDING-DEMO-POLICY-1`, phiên bản 1, đã đồng bộ |
| Số tiền và kỳ hạn | 1–50 triệu đồng, 6–24 tháng |
| Lãi và phương thức trả | 12%/năm, trả gốc đều, lãi giảm dần |
| Điểm sàn và điểm thành phần | FTS ≥ **84**, dòng tiền ≥ **88**, khả năng trả nợ ≥ **70** |
| Giới hạn nghĩa vụ | Tổng trả hàng tháng dự kiến ≤ **5.000.000 đ**, quá hạn hiện tại tối đa **0 ngày**, lịch sử tối đa **1 kỳ trễ** |
| Giải ngân | **Tự động**, sau khi người vay xác nhận điều khoản |

Gói đã được công bố và kiểm tra lại từ danh mục công khai của Backend demo. Kết quả 15 dòng dưới đây đã được đối chiếu bằng bộ tính điểm và lịch trả của Backend, rồi chạy qua **LendingRules trên Soroban cục bộ**. Các hồ sơ thật trong database demo sẽ xuất hiện sau khi bạn nộp từ iOS. Kết quả dưới đây là kết quả xét điều kiện, chưa phải giao dịch của 15 hồ sơ trên Stellar Testnet.

## Cách nhập từ iOS

1. Đăng ký một tài khoản demo riêng cho mỗi mã. Nhập họ tên theo mẫu **FT Demo A01**, **FT Demo B01**, **FT Demo C01**. Dùng Gmail bạn kiểm soát. Có thể dùng chung ngày sinh `15/07/1994`, số điện thoại mô phỏng `0300000000` và nghề nghiệp **Nhân viên demo** cho tất cả.
2. Trong bước xác minh CCCD trên Simulator, chụp hai mặt bằng mẫu của ứng dụng và hoàn tất xác nhận. Hệ thống sinh một **CCCD mẫu riêng** theo tài khoản. Nếu form Giấy đề nghị vay yêu cầu nhập lại, dùng CCCD mẫu hệ thống vừa hiển thị. Chỉ dùng **mã giấy tờ dự phòng** trong bảng nếu cần điền thủ công vào PDF demo và app chưa điền sẵn. Các mã dự phòng là chuỗi giả, chỉ dành cho form demo.
3. Chọn đúng **ngân hàng liên kết** và số tài khoản trong dòng tương ứng, giữ các số 0 đầu. Cấp quyền và bấm tính FTS. Ngân hàng liên kết là nguồn dữ liệu mô phỏng, còn **Hải Đăng Demo** là tổ chức cho vay của cả 15 trường hợp.
4. Mở đúng gói **FinTrust Demo - Kiểm thử 15 hồ sơ**, nhập số tiền và kỳ hạn trong bảng rồi gửi hồ sơ. Nếu form yêu cầu thu nhập, dùng số ở cột **Thu nhập mẫu**. Nếu form yêu cầu địa chỉ và nội dung khoản vay, có thể dùng **Địa chỉ demo** và **Chi tiêu cá nhân demo, trả từ thu nhập hàng tháng**.
5. Với nhóm A, xác nhận điều khoản ở iOS để tiến đến giải ngân tự động. Với nhóm B/C, kiểm tra hồ sơ đã chuyển sang **Chờ FinTrust duyệt** trước khi quyết định thủ công. Để điểm khớp bảng, dùng tài khoản mới chưa có nghĩa vụ vay tại FinTrust.

Điểm trong cột **FTS / Dòng tiền / Trả nợ** là ba điểm riêng. Cột **Nghĩa vụ dự kiến** là nợ trả hàng tháng hiện có cộng kỳ trả đầu của gói đề nghị. Thu nhập, điểm và mã lý do được xác định từ dữ liệu liên kết và policy của gói. Các trường khai thêm trong PDF không quyết định ba nhánh này.

## A — Đạt sàn và đạt Smart Contract

Kết quả dự kiến `CONTRACT_PASS`, không có mã lý do. FinTrust tự duyệt, ngân hàng chấp thuận theo chế độ tự động. Hồ sơ chờ người vay xác nhận điều khoản trước khi xử lý giải ngân.

| Mã | Ngân hàng liên kết | Số tài khoản demo | Mã giấy tờ dự phòng | Thu nhập mẫu đ/tháng | Số tiền vay đ | Kỳ hạn | FTS / Dòng tiền / Trả nợ | Nghĩa vụ dự kiến đ |
|---|---|---|---|---:|---:|---:|---|---:|
| A01 | BIDV · VN01 | `0000000001` | `000000151001` | 18.000.000 | 10.000.000 | 12 tháng | 84 / 88 / 73 | 3.433.334 |
| A02 | BIDV · VN01 | `0000000001` | `000000151002` | 18.000.000 | 12.000.000 | 12 tháng | 84 / 88 / 73 | 3.620.000 |
| A03 | BIDV · VN01 | `0000000001` | `000000151003` | 18.000.000 | 20.000.000 | 12 tháng | 84 / 88 / 73 | 4.366.667 |
| A04 | BIDV · VN02 | `0000000002` | `000000151004` | 22.000.000 | 15.000.000 | 12 tháng | 100 / 100 / 100 | 1.400.000 |
| A05 | VPBank · VN08 | `0000000008` | `000000151005` | 14.000.000 | 18.000.000 | 18 tháng | 100 / 100 / 100 | 1.180.000 |

## B — Đạt sàn, trượt đúng một điều kiện Smart Contract

Kết quả dự kiến `CONTRACT_FAIL`, mã duy nhất **`PROJECTED_OBLIGATION`**. Điểm tổng và các điểm thành phần đều đạt. Tổng nghĩa vụ dự kiến vượt 5.000.000 đ/tháng, nên hồ sơ chuyển Admin FinTrust.

| Mã | Ngân hàng liên kết | Số tài khoản demo | Mã giấy tờ dự phòng | Thu nhập mẫu đ/tháng | Số tiền vay đ | Kỳ hạn | FTS / Dòng tiền / Trả nợ | Nghĩa vụ dự kiến đ |
|---|---|---|---|---:|---:|---:|---|---:|
| B01 | BIDV · VN01 | `0000000001` | `000000152001` | 18.000.000 | 30.000.000 | 12 tháng | 84 / 88 / 73 | 5.300.000 |
| B02 | BIDV · VN01 | `0000000001` | `000000152002` | 18.000.000 | 20.000.000 | 6 tháng | 84 / 88 / 73 | 6.033.334 |
| B03 | BIDV · VN02 | `0000000002` | `000000152003` | 22.000.000 | 35.000.000 | 6 tháng | 100 / 100 / 100 | 6.183.334 |
| B04 | VPBank · VN08 | `0000000008` | `000000152004` | 14.000.000 | 40.000.000 | 6 tháng | 100 / 100 / 100 | 7.066.667 |
| B05 | BIDV · VN01 | `0000000001` | `000000152005` | 18.000.000 | 28.000.000 | 12 tháng | 84 / 88 / 73 | 5.113.334 |

## C — Dưới sàn FTS

Ứng dụng có thể hiện cảnh báo dưới điểm sàn khi nộp. Với policy này, hồ sơ vẫn được chuyển qua Smart Contract. Kết quả dự kiến `CONTRACT_FAIL`, luôn có **`FTS_FLOOR`** và có thể kèm các lý do trong bảng. Sau đó hồ sơ chờ Admin FinTrust.

| Mã | Ngân hàng liên kết | Số tài khoản demo | Mã giấy tờ dự phòng | Thu nhập mẫu đ/tháng | Số tiền vay đ | Kỳ hạn | FTS / Dòng tiền / Trả nợ | Mã lỗi ngoài `FTS_FLOOR` |
|---|---|---|---|---:|---:|---:|---|---|
| C01 | BIDV · VN03 | `0000000003` | `000000153001` | 11.000.000 | 10.000.000 | 12 tháng | 32 / 10 / 84 | `CASH_FLOW` |
| C02 | OCB · VN04 | `0000000004` | `000000153002` | 15.000.000 | 10.000.000 | 12 tháng | 70 / 68 / 75 | `CASH_FLOW` |
| C03 | OCB · VN06 | `0000000006` | `000000153003` | 16.000.000 | 10.000.000 | 12 tháng | 58 / 56 / 63 | `CASH_FLOW`, `REPAYMENT_CAPACITY`, `LATE_HISTORY` |
| C04 | VPBank · VN07 | `0000000007` | `000000153004` | 12.500.000 | 10.000.000 | 12 tháng | 10 / 1 / 30 | `CASH_FLOW`, `REPAYMENT_CAPACITY`, `PROJECTED_OBLIGATION`, `ACTIVE_OVERDUE` |
| C05 | VPBank · VN10 | `0000000010` | `000000153005` | 32.000.000 | 10.000.000 | 12 tháng | 42 / 50 / 23 | `CASH_FLOW`, `REPAYMENT_CAPACITY`, `PROJECTED_OBLIGATION` |

## Xem trên Supabase

Mở đúng dự án Supabase demo → **SQL Editor → New query**. Các truy vấn dưới đây chỉ đọc. Trong **Table Editor**, chọn schema `fintrust` nếu đang ở `public`.

### 1. Xem tài khoản ngân hàng mẫu và chính sách gói đã có

```sql
select d.bank_code, d.account_number, d.scenario_code, d.dataset_version,
       s.monthly_income_vnd, s.monthly_debt_payment_vnd, s.payment_status
from fintrust.demo_bank_accounts d
join fintrust.synthetic_financial_scenarios s
  on (s.code, s.version) = (d.scenario_code, d.dataset_version)
where d.scenario_code in ('VN01','VN02','VN03','VN04','VN06','VN07','VN08','VN10')
order by d.scenario_code;

select v.name, v.status as publication_status, p.version_number,
       p.min_fts, p.rules, p.disbursement_mode, sync.status as policy_sync
from fintrust.package_versions v
join fintrust.lending_policies p on p.package_version_id = v.id
join fintrust.lending_policy_sync sync on sync.policy_id = p.id
where v.id = '37ea799b-238d-4263-935e-f71a0b02a56d';
```

### 2. Xem người vay, liên kết và điểm sau khi làm trên iOS

```sql
select b.full_name, b.identity_status, d.bank_code, d.account_number,
       d.scenario_code, f.score as fts, f.cash_flow_score, f.repayment_capacity_score
from fintrust.borrowers b
left join fintrust.bank_accounts a
  on a.borrower_id = b.user_id and a.linked and a.is_primary
left join fintrust.demo_bank_accounts d on d.ref = a.demo_account_ref
left join lateral (
  select fa.score, fa.cash_flow_score, fa.repayment_capacity_score
  from fintrust.fts_assessments fa
  join fintrust.financial_snapshots fs on fs.id = fa.snapshot_id
  where fa.borrower_id = b.user_id and fs.bank_account_id = a.id
  order by fa.assessed_at desc, fa.id desc
  limit 1
) f on true
where b.full_name ~ '^FT Demo [ABC]0[1-5]$'
order by b.full_name;
```

Dòng xuất hiện sau khi lưu hồ sơ cá nhân với đúng tên demo. Thông tin ngân hàng xuất hiện sau khi liên kết, còn FTS xuất hiện sau khi tính điểm.

### 3. Xem kết quả xét sau khi gửi hồ sơ

```sql
select b.full_name, a.id as application_id, a.submitted_at, a.amount_vnd,
       a.term_months, f.fts_total as fts_luc_nop, p.min_fts as diem_san,
       f.cash_flow_score, f.repayment_capacity_score,
       f.monthly_obligation_vnd + app.proposed_monthly_payment_vnd as nghia_vu_du_kien,
       app.status, app.processing_status, app.outcome, app.reason_codes,
       app.handed_off_at, eva.attempt as lan_xet
from fintrust.applications a
join fintrust.borrowers b on b.user_id = a.borrower_id
join fintrust.lending_application_states app on app.application_id = a.id
join fintrust.lending_policies p on p.id = app.policy_id
join fintrust.lending_financial_states f
  on (f.borrower_id, f.revision) = (app.borrower_id, app.borrower_revision)
left join lateral (
  select e.attempt
  from fintrust.lending_evaluation_attempts e
  where e.application_id = a.id and e.decision is not null
  order by e.attempt desc limit 1
) eva on true
where a.package_version_id = '37ea799b-238d-4263-935e-f71a0b02a56d'
  and b.full_name ~ '^FT Demo [ABC]0[1-5]$'
order by b.full_name, a.submitted_at;
```

Sau khi nộp, hồ sơ có thể hiện `ANALYZING` trước khi có `outcome`. Khi `processing_status = 'COMPLETE'`, đối chiếu `outcome` và `reason_codes` với bảng trên. Nhóm A có thể hiện `AWAITING_TERMS_ACCEPTANCE` trước khi giải ngân. Nhóm B/C dừng ở `WAITING_FINTRUST_ADMIN` cho tới khi Admin quyết định.
