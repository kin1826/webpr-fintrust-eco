# Báo cáo phiên làm việc — Gemini Antigravity Web (Chi tiết hồ sơ P1 & Đồng bộ P0)

- **Ngày giờ (UTC+7):** 2026-12-03 17:01
- **Worktree:** `fintrust-worktree-gemini`
- **Nhánh:** `feat/demo-gemini`
- **Baseline đồng bộ từ `develop`:** `3448958` (`feat: connect FinTrust web and iOS to shared demo API`)
- **Phạm vi sở hữu đã sửa:** `apps/web/`, `reports/gemini-web/`

## 1. Xử lý thay đổi chưa commit trước khi đồng bộ

- Trước khi đồng bộ với `develop` (`3448958`), kiểm tra `git diff` ghi nhận 41 file trong `apps/web/` chỉ có 1 dòng trống cuối file chưa commit.
- Đã lưu tạm bằng `git stash`, chạy `git merge --ff-only develop` để cập nhật `feat/demo-gemini` lên `3448958`, xóa stash trống và chạy `npm ci` ở root.

## 2. Các mục đã hoàn thành

1. **Ưu tiên 1 — Thay trang chờ ở `/lender/applications/:applicationId` bằng chi tiết hồ sơ dùng API:**
   - Bổ sung `apiClient.lender.getApplication(id)` gọi `POST /api/v1/lender/getApplication` tại `apps/web/src/services/apiClient.ts`.
   - Bổ sung formatter & badge cho `CheckOutcome` (`PASS`/`FAIL`/`UNKNOWN`) và `MockTransactionStatus` (`PENDING`/`CONFIRMED`/`FAILED`) trong `apps/web/src/utils/format.ts` và `apps/web/src/components/StatusBadge.tsx`.
   - Tạo trang `apps/web/src/pages/lender/LenderApplicationDetailPage.tsx` và gắn vào route `/lender/applications/:applicationId` trong `apps/web/src/App.tsx` (thay cho `P1PlaceholderPage`).
   - Trang chi tiết hiển thị đầy đủ:
     - Thông tin chung hồ sơ: mã hồ sơ, người vay giả lập, gói vay, số tiền, kỳ hạn, trạng thái xét duyệt, tiến độ nội bộ, người phụ trách, ngày gửi.
     - **Điều khoản tại thời điểm nộp (`termsSnapshot`):** lãi suất năm, phương thức trả, hạn mức, kỳ hạn cho phép, FHS tối thiểu và danh sách điều kiện.
     - **Kết quả đánh giá giả lập (`assessment`):** điểm FHS thang 0–1.000 (so với ngưỡng `minFhs` nếu có), nhận xét minh họa, thời điểm ghi nhận, bảng tiêu chí `checks` (`Đạt` / `Chưa đạt` / `Thiếu / Chưa rõ`), kèm trạng thái thiếu dữ liệu khi `assessment === null` hoặc `assessment.fhs === null`.
     - **Chứng cứ mô phỏng (`transaction`):** mã tham chiếu `SIM-*`, trạng thái độc lập (`CONFIRMED`/`PENDING`/`FAILED`), thời điểm ghi nhận và trạng thái thiếu dữ liệu khi `transaction === null`.
     - Trạng thái loading, error/not-found kèm nút thử lại và lối quay về `/lender/applications`.
   - Truyền `packageName` qua route state từ `apps/web/src/pages/lender/LenderApplicationsPage.tsx` (khi reload trực tiếp URL, Owner/Manager tải bổ sung tên gói qua `getPackage`, còn Staff fallback về `packageId` để không vượt quyền).

2. **Ưu tiên 2 — Kiểm tra điều kiện nối thao tác phân công và cập nhật tiến độ:**
   - Kiểm tra trực tiếp `services/api/src/server.mjs` (commit `3448958`) và gọi thử qua HTTP xác nhận `assignApplication` và `updateProgress` hiện đều trả HTTP `501 NOT_IMPLEMENTED` (*"Chức năng chưa sẵn sàng."*).
   - Vì chưa có API P1 cho hai thao tác này, đã giữ nguyên hiển thị người phụ trách/tiến độ hiện tại cùng thông báo chờ API P1 trên trang chi tiết hồ sơ và **dừng sau Ưu tiên 1** đúng yêu cầu.

## 3. Kiểm tra đã thực hiện và kết quả

### Kiểm tra tĩnh, build và unit test (`apps/web/`)

| Lệnh | Kết quả | Chi tiết |
|---|---|---|
| `npm run typecheck` (`tsc -b --noEmit`) | Đạt (exit 0) | Không có lỗi TypeScript |
| `npm run lint` (`eslint .`) | Đạt (exit 0) | Không có lỗi hoặc cảnh báo ESLint |
| `npm run test` (`vitest run`) | Đạt (3 files, 11/11 tests) | `estimator.test.ts` (6 tests), `previewStore.test.ts` (4 tests), `apiClient.test.ts` (1 test xác minh payload và bearer token của `apiClient.lender.getApplication`) |
| `npm run build` (`tsc -b && vite build`) | Đạt (exit 0) | Build production thành công (`dist/index.html`, `dist/assets/*.css`, `dist/assets/*.js`) |

### Kiểm tra tích hợp API sống qua Vite proxy (`http://127.0.0.1:5174` → `http://127.0.0.1:4010`)

- **Ghi chú môi trường trình duyệt:** Công cụ browser subagent (Chrome DevTools MCP) không kết nối được Chrome do thiếu `DevToolsActivePort` (`chrome://inspect/#remote-debugging` chưa bật), nên chưa chụp/thao tác trực tiếp trên giao diện Chrome trong phiên này. Đã kiểm tra SPA route `GET http://127.0.0.1:5174/lender/applications/app-10aa4ae2` trả `200` HTML và xác minh trực tiếp qua proxy `/api/v1` tới API đang chạy (`revision: 22`):
  - **Owner (`user-hd-owner`):** `listApplications` trả `200` gồm 5 hồ sơ thuộc `org-hai-dang`: `app-10aa4ae2` (80.000.000 VND, `SUBMITTED`, hồ sơ gửi từ iOS), `app-94135796` (10.000.000 VND, `SUBMITTED`, hồ sơ gửi từ iOS), `app-demo-001`, `app-demo-002`, `app-demo-003`. `getApplication` trên cả 5 mã đều trả `200 ok: true`:
    - `app-10aa4ae2` và `app-94135796`: có `termsSnapshot`, `assessment === null`, `transaction === null`.
    - `app-demo-001`: `fhs = 720`, 2 `checks`, `SIM-TRANSFER-001` (`CONFIRMED`).
    - `app-demo-002`: `fhs = 430`, 1 `check`, `SIM-TRANSFER-002` (`PENDING`).
    - `app-demo-003`: `fhs = null`, 1 `check` (`UNKNOWN`), `transaction = null`.
  - **Manager (`user-hd-manager`):** `listApplications` trả 5 hồ sơ; `getApplication('app-demo-002')` trả `200 ok: true` (`fhs = 430`).
  - **Staff (`user-hd-staff`):** `listApplications` chỉ trả `['app-demo-001']`; `getApplication('app-demo-001')` trả `200 ok: true`; `getApplication('app-demo-002')` trả `404 NOT_FOUND` (*"Không tìm thấy hồ sơ trong phạm vi phiên hiện tại."*).
  - **API P1 bị chặn:** `POST /api/v1/lender/assignApplication` và `POST /api/v1/lender/updateProgress` đều trả `501 NOT_IMPLEMENTED`.

## 4. Điểm dừng, Blocker và Điều kiện để tiếp tục

- **Đang dừng sau:** Ưu tiên 1 (hoàn thiện `/lender/applications/:applicationId` chỉ đọc qua API).
- **Mục bị chặn:** **Ưu tiên 2** — Nối thao tác phân công (`assignApplication`) và cập nhật tiến độ (`updateProgress`), cùng các màn hình P1 khác còn stub (`compare`, `staff`, `activity`, `admin/monitoring`).
- **Đầu vào còn thiếu & người phụ trách:** **Codex** cần hiện thực `assignApplication` và `updateProgress` (và phần API P1 còn lại) trong `services/api/src/server.mjs`; **Leader** hợp nhất vào `develop` trước khi Web nối tiếp.

## 5. Cách test (phần UI P0 và Chi tiết hồ sơ `/lender/applications/:applicationId` đã hoàn thành)

1. **Khởi động hệ thống tại thư mục repo (sau khi cài `npm ci`):**
   - Terminal 1 (API cổng `4010`): `npm run dev:api`
   - Terminal 2 (Web cổng `5173`, dùng proxy `/api/v1` → `127.0.0.1:4010`): `npm run dev:web`
   - Mở trình duyệt tới `http://127.0.0.1:5173`.
2. **Kiểm tra với Owner và hồ sơ gửi từ iOS:**
   - Vào `http://127.0.0.1:5173/demo`, chọn **Nguyễn Hải Đăng (Owner — Hải Đăng Demo)**.
   - Vào **Hồ sơ vay** (`/lender/applications`), bấm mở mã hồ sơ `app-demo-001` (kiểm tra đủ FHS `720`, các tiêu chí đạt/thiếu, chứng cứ `SIM-TRANSFER-001`, nhấn Reload trình duyệt để xác nhận nạp lại qua URL trực tiếp).
   - Mở `app-demo-003` để kiểm tra hiển thị thiếu điểm FHS (`Chưa có điểm FHS`) và thiếu chứng cứ (`Chưa có chứng cứ mô phỏng`).
   - Mở hồ sơ mới gửi từ iOS (ví dụ `app-94135796` hoặc mã mới tạo từ iOS Simulator trên gói `Hải Đăng Linh Hoạt`, trạng thái `Mới gửi`): xác nhận hiển thị đúng `termsSnapshot` lúc nộp và trạng thái chưa có đánh giá/chứng cứ mô phỏng.
3. **Kiểm tra với Manager:**
   - Vào `/demo`, chuyển sang **Trần Minh Châu (Manager — Hải Đăng Demo)**.
   - Vào `/lender/applications` và mở `app-demo-002` (FHS `430`, check `Chưa đạt`, chứng cứ `SIM-TRANSFER-002` trạng thái `Đang chờ`).
4. **Kiểm tra với Staff (cách ly theo phân công):**
   - Vào `/demo`, chuyển sang **Lê Quốc Bảo (Staff — Hải Đăng Demo)**.
   - Vào `/lender/applications`: xác nhận chỉ hiển thị `app-demo-001`; mở `/lender/applications/app-demo-001` thành công.
   - Truy cập trực tiếp URL `/lender/applications/app-demo-002`: xác nhận bị chặn và hiển thị thông báo không tìm thấy hồ sơ trong phạm vi phiên hiện tại.
5. **Môi trường đã thử:** Node.js `v26.4.0`, Vite `7.3.8`, Vitest `3.2.7`, API local `http://127.0.0.1:4010`. Lưu ý: thao tác kiểm UI trực quan bằng Chrome DevTools MCP trong phiên này chưa chạy được do Chrome chưa bật remote debugging; logic API và build đã được kiểm tra qua Vitest và HTTP proxy thực tế.

