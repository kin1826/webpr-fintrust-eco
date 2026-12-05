# Phase 03 · Supabase demo

Bằng xác nhận project `nzvzkjerttdafymokdpu`. Worktree `fintrust-worktree-codex`, HEAD `c86bc19`. Contract `fintrust-v0.2-auth.1`.

## PostgreSQL đã áp dụng

Preflight dùng CA Supabase Root 2021 từ kho tải chính thức và xác minh cả chứng chỉ lẫn hostname pooler. Transaction `READ ONLY` xác nhận 0 bảng public, 0 Auth user, chưa có schema fintrust, chưa có bảng lịch sử migration và chưa có ba role FinTrust.

Dry-run trên project đích chạy bootstrap, bốn migration và seed hai lần trong một transaction rồi rollback. Sau đó áp cùng trình tự và commit. Kiểm kê lại qua TLS thấy đủ version `202612040001`–`202612040004` trong lịch sử, không còn migration chờ. Đăng nhập qua pooler bằng `fintrust_runtime` đạt. Role này không có quyền thực thi binder. Role provisioner tồn tại ở trạng thái NOLOGIN.

| Dữ liệu | Số bản ghi |
|---|---:|
| Lịch sử migration | 4 |
| Marker seed | 1 |
| Hồ sơ người dùng FinTrust | 10 |
| Tổ chức | 5 |
| Thành viên tổ chức | 6 |
| Hồ sơ borrower | 3 |
| Hồ sơ vay | 2 |
| Người dùng đã liên kết Auth | 0 |
| Supabase Auth users | 0 |
| Phiên FinTrust | 0 |
| Bảng public | 0 |

## API và trạng thái Auth

`DATABASE_URL` runtime nằm trong `services/api/.runtime/supabase-v02.env`, file cục bộ quyền 0600 và đã được Git ignore. Chạy bằng:

```sh
FINTRUST_API_V02_PORT=4420 npm run dev:api:v02 -- services/api/.runtime/supabase-v02.env
```

Base URL cùng máy là `http://127.0.0.1:4420/api/v2`. Cổng 4020 đang được sử dụng. `GET /health` trả HTTP 200, `mode=postgres`, `contractVersion=fintrust-v0.2-auth.1`. Health kiểm tra DB độc lập với cấu hình Auth. Endpoint đăng ký kiểm cấu hình trước khi tạo Auth user và hiện trả 503 vì `mailer_autoconfirm=false`. Smoke cục bộ với Auth giả lập đạt sau thay đổi này.

Web/iOS chưa READY cho Auth trên Supabase. Chờ Bằng tắt Confirm Email ở Authentication → Sign In / Providers → Email trên project demo và cung cấp Gmail test do đội kiểm soát. Sau đó kiểm đăng ký, đăng nhập, đăng xuất, token cũ và đăng nhập lại sau restart. Chưa provision tài khoản Gmail.
