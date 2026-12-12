# Chạy Web và iOS

Từ thư mục gốc FinTrust trên nhánh `develop`, chạy:

```sh
npm run demo:web-ios
```

Web mở ở `http://127.0.0.1:5178/login`, trỏ tới cùng Backend cổng `4427` với iPhone Simulator. Launcher dùng PostgreSQL và Supabase Auth của dự án demo. Nhấn Ctrl+C để dừng Web và Backend. Tài khoản, hồ sơ và dữ liệu mẫu vẫn ở database.

Thẻ đăng nhập nhanh chỉ hiện với tài khoản đã liên kết Supabase Auth, đang hoạt động và có email khớp sổ mật khẩu local `docs/private/demo-accounts.md`. Tên và email người vay được đối chiếu qua PostgreSQL. Mật khẩu được lấy từ cấu hình local của đội demo. Giữ các file cấu hình riêng trên máy.

## Cấu hình một lần

- `.env` chứa URL Supabase và publishable key. Cấu hình `DATABASE_URL` bằng kết nối của vai trò runtime giới hạn quyền. Có thể lưu riêng trong file được Git bỏ qua `.env.fintrust-runtime.local`. Kết nối dùng cùng dự án Supabase với cấu hình Auth.
- Để cập nhật schema, dùng `node --env-file=.env scripts/migrate-persistent-demo.mjs` để chạy thử và rollback. Sau khi kiểm tra đúng dự án, thêm `--apply` để áp dụng các migration còn thiếu.
- Ollama dùng `gemma2:9b` ở cổng 11434. Tải trước bằng `ollama pull gemma2:9b` nếu máy chưa có model.
- Để bật Testnet, đặt `FINTRUST_BLOCKCHAIN_MODE=testnet`, `FINTRUST_STELLAR_CONTRACT_ID=C...` và `FINTRUST_STELLAR_WRITER_ALIAS=fintrust-demo-writer` trong `.env.fintrust-demo.local`. Launcher đọc khóa ký từ Stellar CLI. LendingRules chạy bằng Soroban cục bộ. Testnet chỉ ghi bằng chứng theo cấu hình FinTrust Proof.

Nếu cần phiên thử dùng một lần, chạy `npm run demo:web-ios -- --temporary`. Phiên này tạo database tạm và dọn dữ liệu khi dừng.

Có thể chọn cổng bằng `FINTRUST_DEMO_API_PORT` và `FINTRUST_DEMO_WEB_PORT`. Nếu máy báo thiếu WASM target, chạy `rustup target add wasm32v1-none` một lần.
