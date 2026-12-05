# Đăng nhập demo v0.2

Nhánh `feat/demo-login-source-v02` tại `/private/tmp/fintrust-demo-login-source-v02`, tạo từ `fintrust-pr/develop` commit `427d290`. API đã kiểm là `http://127.0.0.1:4421/api/v2`, mode `postgres`, contract `fintrust-v0.2-auth.1`.

## Kết quả API

| Fixture ID | Vai trò | Kết quả |
|---|---|---|
| `user-borrower-1` | Borrower | PASS |
| `user-borrower-2` | Borrower | PASS, UUID khác Borrower 1 |
| `user-hd-owner` | Lender Owner | PASS |
| `user-hd-manager` | Lender Manager | PASS |
| `user-hd-staff` | Lender Staff | PASS |
| `user-admin` | Platform Admin | PASS |
| `user-ma-owner` | Lender Owner | PASS |
| `user-vs-owner` | Lender Owner | PASS |
| `user-bm-owner` | Lender Owner | PASS |
| `user-borrower-missing` | Borrower | PASS |

Cả 10 email và mật khẩu trong sổ đều đăng nhập được vào đúng UUID đã đối chiếu với seed và đúng vai trò. Login, session và logout trả HTTP 200. Token cũ trả 401 trước khi chuyển người. Đây là kết quả qua API, chưa chạy thao tác đổi tài khoản trong ứng dụng iOS.

## Cấu hình cục bộ

Từ worktree mới, đặt `FINTRUST_DEMO_LEDGER` bằng đường dẫn tuyệt đối đến `fintrust-pr/docs/private/demo-accounts.md` rồi chạy:

```sh
node scripts/demo-login-config-v02.mjs export "$FINTRUST_DEMO_LEDGER"
node scripts/demo-login-config-v02.mjs verify "$FINTRUST_DEMO_LEDGER"
```

| Client | File cục bộ | Số lượng |
|---|---|---:|
| Web dev | `apps/web/.local/demo-accounts.v02.json` | 7 |
| iOS Debug | `apps/ios/.local/demo-accounts.v02.json` | 3 |

Hai file là mảng `[{id,label,role,email,password}]`, với `id` là fixture ID, quyền `0600` và được Git bỏ qua. Web dev và iOS Debug có thể đọc chúng từ máy phát triển. Chúng nằm ngoài thư mục public của Web và ngoài tài nguyên iOS. Các màn hình Web/iOS hiện có chưa nạp danh sách này tự động.

## Đích API cho hai client

- Web ở commit gốc mặc định proxy v0.2 tới cổng `4420`. Chạy dev với `FINTRUST_V2_API_TARGET=http://127.0.0.1:4421 npm run dev:web`. Vite tự giữ tiền tố `/api/v2`.
- iOS ở commit gốc mặc định dùng `4420` cả trong code lẫn scheme. Đặt biến Run/Debug `FINTRUST_API_BASE_URL=http://127.0.0.1:4421/api/v2/`. Scheme đang sửa ở worktree `fintrust-pr` đã có giá trị này. Kiểm tra runtime smoke ở trên thực hiện qua API trực tiếp.
