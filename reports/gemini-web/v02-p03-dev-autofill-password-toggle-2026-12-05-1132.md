# Báo cáo Web · Dev Autofill tài khoản mẫu & Nút Hiện/Ẩn toàn bộ ô mật khẩu

- **Thời điểm:** `2026-12-05 11:32 +07`
- **Worktree:** `/Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini` (nhánh `feat/demo-gemini` @ `12afd34`, đối chiếu baseline `develop` @ `427d290`, giữ nguyên toàn bộ diff worktree cũ, không reset/stash/commit/push)
- **API xác nhận trực tiếp:** `http://127.0.0.1:4421/api/v2` (Supabase Auth & PostgreSQL thật — contract `fintrust-v0.2-auth.1`)

---

## 1. Thay đổi đã thực hiện

### A. Điền sẵn Email + Mật khẩu mẫu chỉ trong Web Dev (tuyệt đối không vào production build)
- `apps/web/scripts/devDemoAccountsPlugin.mjs` & `apps/web/scripts/devDemoAccountsPlugin.d.mts`:
  - Vite plugin có `apply: 'serve'` (chỉ chạy trong `vite` dev server, bị bỏ qua hoàn toàn khi `vite build` và `vite preview`).
  - Cung cấp endpoint nội bộ `GET /__fintrust_dev/demo-accounts` (`Cache-Control: no-store, private`) đọc tài khoản Web (`user-admin`, `user-hd-owner`, `user-hd-manager`, `user-hd-staff`, `user-ma-owner`, `user-vs-owner`, `user-bm-owner`, loại trừ Borrower iOS) từ `FINTRUST_DEV_DEMO_ACCOUNTS_JSON`, `FINTRUST_DEMO_ACCOUNTS_FILE` hoặc tự phát hiện `docs/private/demo-accounts.md` cục bộ.
- `apps/web/vite.config.ts` & `apps/web/.env.example`:
  - Gắn `devDemoAccountsPlugin(...)` vào Vite dev server và đặt target proxy mặc định `/api/v2` trỏ `FINTRUST_V2_API_TARGET || 'http://127.0.0.1:4421'`.
- `apps/web/src/services/v2DevDemoAutofill.ts`:
  - Guard `if (!import.meta.env.DEV)` giúp Rollup loại bỏ hoàn toàn mã tải cấu hình dev khỏi bản build production.
  - Hàm `applySampleAccountSelection(tile, devAccounts)` luôn thay đồng thời cả `email` lẫn `password` khi chọn tài khoản mẫu khác (và xóa sạch `password` về rỗng nếu ở bản build production / không có cấu hình dev).
- `apps/web/src/pages/auth/LoginPage.tsx`:
  - Bấm ô Admin / Owner / Manager / Staff trong Web dev điền đúng `email` và `password` cục bộ, **luôn đặt lại `showPassword = false` để mật khẩu được che sau khi điền**, và **không tự submit** — giữ nút **Đăng nhập** cho người dùng chủ động gửi (chuyển focus tới nút Đăng nhập khi đã điền đủ).

### B. Đồng bộ nút Hiện/Ẩn cho toàn bộ 5 ô mật khẩu trong Web
- Tạo component dùng chung `apps/web/src/components/PasswordInput.tsx`:
  - Nút `<button type="button">` (`min-width/height: 44px`, dùng được bằng `Tab` + `Enter`/`Space`, có `aria-pressed`, `aria-controls` gắn với `id` ô input, `aria-label` rõ ràng cho trình đọc màn hình).
- Rà và áp dụng cho toàn bộ 5 ô mật khẩu trong `apps/web/src/`:
  1. `apps/web/src/pages/auth/LoginPage.tsx` — Ô **Mật khẩu FinTrust** (`Hiện/Ẩn mật khẩu FinTrust`, tự che lại mỗi khi chọn ô mẫu mới).
  2. `apps/web/src/pages/auth/RegisterOrganizationPage.tsx` — Ô **Mật khẩu FinTrust** (`Hiện/Ẩn mật khẩu FinTrust`, trạng thái `showPassword` độc lập).
  3. `apps/web/src/pages/auth/RegisterOrganizationPage.tsx` — Ô **Xác nhận mật khẩu** (`Hiện/Ẩn mật khẩu xác nhận`, trạng thái `showConfirmPassword` **độc lập hoàn toàn** với ô mật khẩu chính).
  4. `apps/web/src/full-demo/pages/FullDemoHomePage.tsx` — Ô **Mật khẩu đăng ký demo** (`Hiện/Ẩn mật khẩu đăng ký demo`, trạng thái độc lập).
  5. `apps/web/src/full-demo/pages/FullDemoHomePage.tsx` — Ô **Mật khẩu đăng nhập demo** (`Hiện/Ẩn mật khẩu đăng nhập demo`, trạng thái độc lập).

---

## 2. Kết quả kiểm thử

### A. Typecheck, Lint, Unit/Component Tests & Production Build (`@fintrust/web`)
Lệnh:
```sh
npm --workspace @fintrust/web run typecheck && \
npm --workspace @fintrust/web run lint && \
npm --workspace @fintrust/web run test && \
VITE_FINTRUST_AUTH_MODE=api npm --workspace @fintrust/web run build
```
- `typecheck` (`tsc -b --noEmit`): **PASS (`0` lỗi)**.
- `lint` (`eslint .`): **PASS (`0` lỗi)**.
- `test` (`vitest run`): **PASS — 9/9 file test, 29/29 ca test đạt** (trong đó `src/components/__tests__/passwordInput.test.tsx` gồm 3 ca mới kiểm `<PasswordInput />`, 2 nút Hiện/Ẩn độc lập trên `/register` với 2 `aria-controls` khác nhau, 2 nút độc lập trên `/full-demo`, nút trên `/login`, chọn 2 tài khoản liên tiếp thay cả email lẫn mật khẩu, và `plugin.apply === 'serve'`).
- `build` (`VITE_FINTRUST_AUTH_MODE=api`): **PASS (`1689 modules`, `dist/assets/index-DxdF8WIS.js 465.01 kB`)**.

### B. Test chọn tài khoản liên tiếp & Đăng nhập Supabase thật qua API `4421` (`--use-dev-autofill`)
Lệnh:
```sh
npm --workspace @fintrust/web run smoke:auth:v2 -- \
  --api-target http://127.0.0.1:4421 \
  --web-port 5179 \
  --use-dev-autofill
```
Kết quả (**exit code `0`**, không in bí mật ra log):
- **Dev autofill (`GET /__fintrust_dev/demo-accounts` trên Vite dev server):** `configured: true`, nạp đủ `7` tài khoản Web (loại trừ Borrower); kiểm chọn liên tiếp **Admin -> Owner -> Manager -> Staff** xác nhận `4/4` cặp có cả `email` lẫn `password` khác nhau (`distinctEmailAndPasswordPairs: 4`).
- **Đăng nhập Supabase thật qua API `4421`, kiểm quyền, đăng xuất & đổi vai trò:**
  - `user-admin` (`PLATFORM_ADMIN`, `org: null`): sai mật khẩu **`401`**, login **`200`**, session **`200`**, guard cho `/admin` & chặn `/lender`, logout **`200`**, phát lại token cũ **`401`**.
  - `user-hd-owner` (`LENDER_OWNER`, `org: 08ee7e70-941f-55d6-89c9-1f0ae7eb62f6`): sai mật khẩu **`401`**, login **`200`**, session **`200`**, guard cho `/lender` & `/lender/staff`, chặn `/admin`, logout **`200`**, phát lại token cũ **`401`**.
  - `user-hd-manager` (`LENDER_MANAGER`, `org: 08ee7e70-941f-55d6-89c9-1f0ae7eb62f6`): sai mật khẩu **`401`**, login **`200`**, session **`200`**, guard cho `/lender` & `/lender/staff`, chặn `/admin`, logout **`200`**, phát lại token cũ **`401`**.
  - `user-hd-staff` (`LENDER_STAFF`, `org: 08ee7e70-941f-55d6-89c9-1f0ae7eb62f6`): sai mật khẩu **`401`**, login **`200`**, session **`200`**, guard cho `/lender/applications`, chặn `/lender/staff`, `/lender/organization`, `/admin`, logout **`200`**, phát lại token cũ **`401`**.
  - Chặn tự đăng ký `PLATFORM_ADMIN`: **`422`**.

### C. Kiểm tra Production Build & `vite preview` không chứa thông tin đăng nhập demo
- Quét toàn bộ `3` file trong `apps/web/dist/` với `30` chuỗi email/mật khẩu từ `docs/private/demo-accounts.md` và `5` dấu hiệu cấm (`__fintrust_dev/demo-accounts`, `SUPABASE_SECRET_KEY`, `MIGRATION_DATABASE_URL`, `DATABASE_URL`, `eyJhbGci`): **PASS — 0 rò rỉ**.
- Chạy `vite preview` (cổng `4179`) và gọi `GET /__fintrust_dev/demo-accounts`: **PASS (`previewContainsCredentials: false`)** — bản production không phục vụ endpoint dev autofill.

---

## 3. Cách chạy

```sh
# 1. Chạy Web dev nối API Supabase thật trên cổng 4421 (tự đọc sổ tài khoản demo cục bộ khi bấm ô mẫu)
FINTRUST_V2_API_TARGET=http://127.0.0.1:4421 npm --workspace @fintrust/web run dev:api

# (Tùy chọn) Chỉ định đường dẫn sổ tài khoản khác nếu đặt ngoài vị trí mặc định:
FINTRUST_DEMO_ACCOUNTS_FILE=/duong/dan/demo-accounts.md \
FINTRUST_V2_API_TARGET=http://127.0.0.1:4421 \
npm --workspace @fintrust/web run dev:api

# 2. Chạy smoke tự động với dev autofill + API 4421:
npm --workspace @fintrust/web run smoke:auth:v2 -- \
  --api-target http://127.0.0.1:4421 \
  --use-dev-autofill

# 3. Build production (không chứa thông tin đăng nhập demo):
VITE_FINTRUST_AUTH_MODE=api npm --workspace @fintrust/web run build
```
Mở `http://127.0.0.1:5173/login`: bấm lần lượt ô **Admin**, **Owner**, **Manager**, **Staff** -> cả Gmail và mật khẩu đều đổi theo tài khoản vừa chọn và mật khẩu vẫn được che; bấm nút **Hiện/Ẩn** (chuột hoặc `Tab` + `Enter`/`Space`) để kiểm tra bật/tắt; bấm **Đăng nhập** để submit chủ động, sau đó bấm **Đăng xuất** và đổi vai trò.
