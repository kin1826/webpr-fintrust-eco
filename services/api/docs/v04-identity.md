# FinTrust v0.4 · Bàn giao Backend cho iOS

Hợp đồng `fintrust-identity-v1` dùng tiền tố `/api/v2`. [Request, response, mã lỗi và ví dụ](../../../packages/contracts/v0.2/IDENTITY-API.md) · [OpenAPI](../../../packages/contracts/v0.2/openapi.yaml).

## Migration và seed

Trên database demo đã có schema FinTrust v0.3, áp dụng hai migration bằng kết nối của `fintrust_migrator` theo thứ tự dưới đây. Với database demo mới, chạy `supabase/bootstrap_demo_roles.sql` bằng tài khoản quản trị database, cấu hình login cho runtime và chạy toàn bộ `supabase/migrations/*.sql` theo thứ tự tên file. Supabase CLI dùng danh sách seed trong `supabase/config.toml` khi reset một database local.

```sh
psql "$MIGRATION_DATABASE_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/migrations/202612090001_v02_borrower_identity_first.sql \
  -f supabase/migrations/202612090002_v04_financial_scenarios.sql

psql "$MIGRATION_DATABASE_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/seed_v04_financial_scenarios.sql

psql "$MIGRATION_DATABASE_URL" -X -v ON_ERROR_STOP=1 -c \
  "SELECT code, version, source, monthly_income_vnd, monthly_essential_expense_vnd,
          available_balance_vnd, monthly_debt_payment_vnd, outstanding_debt_vnd,
          payment_status, payment_history_days_late
     FROM fintrust.synthetic_financial_scenarios
    ORDER BY code, version"
```

Kết quả seed là 10 mã `VN01`–`VN10`, phiên bản `1`, nguồn `FINTRUST_SYNTHETIC_VN`. Chạy lại cập nhật theo `(code, version)`. Các số tiền tính bằng VND. Lịch sử ghi theo tháng từ cũ đến mới. `NULL` biểu thị dữ liệu thiếu, `0` ngày trả trễ biểu thị đúng hạn. `VN04` và `VN08` có thu nhập biến động, `VN05` và `VN09` có dữ liệu thiếu, `VN06` có kỳ trả trễ và `VN07` đang quá hạn. Bảng seed độc lập với tài khoản và phiên xác minh.

## Chạy API và kiểm tra

Khởi động API với file cấu hình demo chứa URL database của `fintrust_runtime`, URL và publishable key của Supabase Auth. Cấu hình Auth demo cho phép đăng ký email/password và auto-confirm.

```sh
npm run dev:api:v02 -- ../fintrust-pr/.env
```

Đặt base URL iOS Simulator thành `http://127.0.0.1:4020/api/v2` qua biến `FINTRUST_API_BASE_URL`. Khi dùng thiết bị thật, trỏ ứng dụng vào địa chỉ API demo mà thiết bị truy cập được.

1. Đăng ký một người vay mới, đăng nhập và lưu họ tên, ngày sinh, số di động, nghề nghiệp. Mở lại hồ sơ để kiểm tra bốn giá trị.
2. Bắt đầu phiên. Ghi nhận mặt trước và kiểm tra chưa thể hoàn tất. Ghi nhận mặt sau, chụp lại một mặt, đối chiếu họ tên/ngày sinh và số mẫu 12 chữ số đầu `04`.
3. Xác nhận, đăng xuất rồi đăng nhập lại. Màn Tài khoản đọc `GET /borrower/identity/status` và hiển thị **Đã xác minh mô phỏng**.
4. Đổi tên hoặc ngày sinh để kiểm tra trạng thái trở về chưa xác minh. Tạo phiên mới, hủy rồi tạo lại. Đổi điện thoại hoặc nghề nghiệp để kiểm tra kết quả xác minh hiện tại vẫn có hiệu lực.

Có thể tái hiện bằng smoke HTTP trên môi trường demo kiểm thử với ba địa chỉ Gmail riêng, chưa đăng ký. Khi dùng Auth mô phỏng local, smoke tự sinh ba địa chỉ nếu bỏ qua các biến email.

```sh
FINTRUST_IDENTITY_API_URL=http://127.0.0.1:4020/api/v2 \
FINTRUST_IDENTITY_BORROWER_EMAIL='<gmail thử nghiệm người vay>' \
FINTRUST_IDENTITY_OTHER_EMAIL='<gmail thử nghiệm người vay thứ hai>' \
FINTRUST_IDENTITY_LENDER_EMAIL='<gmail thử nghiệm đối tác>' \
node services/api/test/smoke-identity-v04.mjs
```

Smoke cũ `smoke:auth:v02` có ca Phase 05 gửi `PASS` thẳng qua endpoint cũ cho tài khoản đăng ký mới. Quy tắc hiện tại trả `409 INVALID_STATE` cho ca đó. Smoke nhận dạng v0.4 kiểm cả phản hồi lỗi này và luồng thay thế đầy đủ.
