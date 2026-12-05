# Báo cáo Web · Khóa bảo mật Dev Autofill trên Localhost & Chặn đọc trực tiếp tệp bí mật

- **Thời điểm:** `2026-12-05 12:04 +07`
- **Worktree:** `/Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini` (nhánh `feat/demo-gemini` @ `12afd34`, đối chiếu baseline `develop` @ `427d290`, giữ nguyên toàn bộ diff worktree cũ; không commit/push/merge)
- **Kiểm tra vai trò theo `../fintrust-pr/AGENTS.md`:** Tiền tố `WEB` khớp phạm vi `Antigravity Web · fintrust-worktree-gemini`.

---

## 1. Phạm vi file đã sửa trong lượt xử lý lỗi nghiệm thu

- `apps/web/scripts/devDemoAccountsPlugin.mjs` — Bổ sung lớp khóa bảo mật đầy đủ cho endpoint dev-only `GET /__fintrust_dev/demo-accounts` và middleware chặn truy cập trực tiếp tệp chứa thông tin đăng nhập:
  - **Tự tắt khi Vite dev mở ra mạng:** kiểm tra đồng thời `server.config.server.host` (chỉ chấp nhận mặc định/`127.0.0.1`/`localhost`/`::1`/`[::1]`; chặn `true`/`--host`, `0.0.0.0`, `::`, IP LAN), `server.httpServer.address()` (chỉ loopback) và `req.socket.remoteAddress` (chỉ loopback).
  - **Giới hạn `Host` / `Origin` / `Referer` / `Sec-Fetch-Site` và chặn proxy chuyển tiếp:** chỉ chấp nhận loopback khớp cổng lắng nghe; chặn `Host` giả mạo (DNS rebinding), `Origin`/`Referer` khác nguồn hoặc khác cổng hoặc `null`, `Sec-Fetch-Site: cross-site`, và bất kỳ header `X-Forwarded-For` / `X-Forwarded-Host` / `Forwarded`.
  - **Chặn Vite phục vụ trực tiếp tệp bí mật:** chặn sớm (trước `/@fs` và static middleware) mọi yêu cầu tới `demo-accounts.md`, `/docs/private/**`, `/.runtime/**`, `.env` / `.env.*` / `*.env`, và đường dẫn tệp tài khoản tùy chỉnh (`FINTRUST_DEMO_ACCOUNTS_FILE`), kể cả khi URL-encoded hoặc gắn `?raw`.
  - **Giữ `Cache-Control: no-store, private` + `Pragma: no-cache` + `Vary: Origin, Host` + `X-Robots-Tag: noindex`** trên cả phản hồi `200` lẫn `403`/`405`.
- `apps/web/scripts/devDemoAccountsPlugin.d.mts` — Khai báo kiểu cho các hàm kiểm tra (`isLoopbackConfigHost`, `isLoopbackAddress`, `evaluateDevDemoAccess`, `isBlockedCredentialFileRequest`).
- `apps/web/vite.config.ts` — Bổ sung cấu hình `server.fs` chặt (`strict: true`, `allow: ['.', '../../node_modules']`, `deny: ['.env', '.env.*', '*.env', '*.pem', '*.key', '**/docs/private/**', '**/demo-accounts.md', '**/.runtime/**']`).
- `apps/web/src/components/__tests__/passwordInput.test.tsx` — Bổ sung ca unit test phủ khóa localhost, `Host`/`Origin`/`Sec-Fetch-Site`/`X-Forwarded-For`, và chặn `/@fs/.../demo-accounts.md` & `/.env*`.
- Hành vi localhost giữ nguyên: bấm ô mẫu điền cả email và mật khẩu (luôn đặt lại `showPassword = false` để che mật khẩu), người dùng tự bấm **Đăng nhập**, giữ nút **Hiện/Ẩn** độc lập ở mọi ô mật khẩu (`LoginPage`, `RegisterOrganizationPage`, `FullDemoHomePage`).

---

## 2. Kết quả từng ca kiểm thử

### A. Kiểm tra các cấu hình truy cập bị chặn bằng **dữ liệu mẫu giả** (tệp tạm trong `os.tmpdir()`, không dùng sổ thật)
Chạy đồng thời 2 phiên Vite dev thật (`--host 0.0.0.0` cổng `5182` và `--host 127.0.0.1` cổng `5183`) với `FINTRUST_DEMO_ACCOUNTS_FILE=<tmp>/fake-demo-accounts.md`:

| Ca kiểm thử | Kết quả HTTP | `Cache-Control: no-store` | Không lộ dữ liệu giả |
|---|---:|---|---|
| Vite dev mở ra mạng (`--host 0.0.0.0`) gọi `/__fintrust_dev/demo-accounts` | **`403`** | Đạt | Đạt |
| Vite dev localhost (`127.0.0.1:5183`) hợp lệ (`Host`/`Origin`/`Sec-Fetch-Site: same-origin`) | **`200`** | Đạt | Trả đúng fake Admin/Owner |
| Giả mạo `Host: evil.example:5183` (DNS rebinding) | **`403`** | — (Vite host-check chặn trước + guard dự phòng) | Đạt |
| Cross-origin `Origin: https://evil.example` | **`403`** | Đạt | Đạt |
| Sai cổng loopback `Origin: http://127.0.0.1:9999` | **`403`** | Đạt | Đạt |
| `Sec-Fetch-Site: cross-site` | **`403`** | Đạt | Đạt |
| Header proxy `X-Forwarded-For: 203.0.113.10` | **`403`** | Đạt | Đạt |
| Truy cập trực tiếp `/@fs/<tmp>/fake-demo-accounts.md` | **`403`** | Đạt | Đạt |
| Truy cập trực tiếp `/@fs/.../docs/private/demo-accounts.md` | **`403`** | Đạt | Đạt |
| Truy cập trực tiếp `/.env.local` | **`403`** | Đạt | Đạt |

### B. Typecheck, Lint, Unit Tests & Production Build (`@fintrust/web`)
Lệnh:
```sh
npm --workspace @fintrust/web run typecheck && \
npm --workspace @fintrust/web run lint && \
npm --workspace @fintrust/web run test && \
VITE_FINTRUST_AUTH_MODE=api npm --workspace @fintrust/web run build
```
- `typecheck` (`tsc -b --noEmit`): **PASS (`0` lỗi)**.
- `lint` (`eslint .`): **PASS (`0` lỗi)**.
- `test` (`vitest run`): **PASS — 9/9 file test, 30/30 ca test đạt** (gồm 4 ca trong `passwordInput.test.tsx`).
- `build` (`VITE_FINTRUST_AUTH_MODE=api`): **PASS (`1689 modules`, `dist/assets/index-DxdF8WIS.js 465.01 kB`)**; plugin `apply: 'serve'` và guard `import.meta.env.DEV` không đưa thông tin demo vào bản build production.

### C. Smoke đăng nhập Supabase thật qua API `4421` trên localhost
Lệnh:
```sh
npm --workspace @fintrust/web run smoke:auth:v2 -- \
  --api-target http://127.0.0.1:4421 \
  --web-port 5179 \
  --use-dev-autofill
```
- `GET /api/v2/health`: **HTTP `200`** (`mode: "postgres"`, `contractVersion: "fintrust-v0.2-auth.1"`).
- `devAutofillSwitchVerified`: `configured: true`, `webAccountCount: 7`, `distinctEmailAndPasswordPairs: 4` (Admin/Owner/Manager/Staff có 4 cặp email & mật khẩu riêng biệt, loại trừ Borrower).
- `user-admin` (`PLATFORM_ADMIN`), `user-hd-owner` (`LENDER_OWNER`), `user-hd-manager` (`LENDER_MANAGER`), `user-hd-staff` (`LENDER_STAFF`): cả 4 vai trò đều **PASS** (`wrongPassword: 401`, `login: 200`, `session: 200` khớp DB, chặn sai vai trò đúng ma trận, `logout: 200`, `revokedReplay: 401`), tự đăng ký `PLATFORM_ADMIN` bị chặn **`422`**.
