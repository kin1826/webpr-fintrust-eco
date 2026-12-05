# Phase 03 · Auth trên Supabase demo

Project `nzvzkjerttdafymokdpu`, worktree `fintrust-worktree-codex`. API dùng role `fintrust_runtime` và xác minh TLS PostgreSQL. Base URL trên máy chạy API cho Web và iOS Simulator là `http://127.0.0.1:4420/api/v2`. Contract `fintrust-v0.2-auth.1`. [OpenAPI](../../packages/contracts/v0.2/openapi.yaml).

## Provision và smoke thật

| Ca | Kết quả |
|---|---|
| Provision lần 1 | 10/10 Auth identity gắn đúng fixture key, email và hồ sơ FinTrust |
| Provision lần 2 | 10/10, đối chiếu trong bộ nhớ xác nhận Auth subject, hồ sơ và hash mật khẩu giữ nguyên |
| Phân quyền chạy provision | Role riêng được cấp LOGIN trong lần chạy rồi trở về NOLOGIN, mật khẩu tạm đã xóa |
| Health trước và sau restart | HTTP 200, `mode=postgres`, contract `fintrust-v0.2-auth.1` |
| Login thật và session | 10/10, gồm 4 Owner, 1 Manager, 1 Staff, 1 Admin và 3 Borrower. Session khớp user, role và tổ chức trong DB |
| Logout và token cũ | 20/20 lượt theo hai vòng smoke. Token đã thu hồi trả 401 sau restart |
| Login và session sau restart | 10/10 |
| Kiểm kê sau provision | 10 Auth users, 10 hồ sơ đã gắn, 20 phiên và cả 20 đã thu hồi |
| Đăng ký Gmail mới | Sau khi Bằng tắt Confirm Email, Supabase trả `mailer_autoconfirm=true`. Đăng ký bằng Gmail `+tag` từ tài khoản borrower trong sổ demo trả HTTP 201 |
| Smoke tài khoản mới trước restart | Login 200, session 200 đúng Borrower, logout 200, token cũ trả 401 |
| Smoke tài khoản mới sau restart | Health 200 ở mode postgres, token cũ vẫn trả 401, login 200, session 200, logout 200 |
| Kiểm kê sau smoke đăng ký | Giữ 10 fixture đã gắn, thêm 1 hồ sơ smoke đã gắn Auth. Cả 2 phiên smoke đã thu hồi |

Provisioner và smoke chỉ xuất số lượng và kết quả. Tài khoản smoke dùng địa chỉ biến thể của hộp thư do đội kiểm soát và một mật khẩu FinTrust dùng riêng cho lần kiểm thử.

**READY cho Web và iOS Simulator kiểm thử với Supabase thật.** API chạy tại base URL đã nêu trên máy này. Thiết bị iOS vật lý cần địa chỉ API có thể truy cập từ thiết bị.
