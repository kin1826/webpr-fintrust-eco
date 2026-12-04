# Báo cáo phiên làm việc — Gemini Antigravity Web (Phần Web P1 còn lại của Mốc C)

- **Ngày giờ (UTC+7):** 2026-12-04 10:58
- **Worktree:** `fintrust-worktree-gemini`
- **Nhánh & HEAD giữ nguyên:** `feat/demo-gemini` tại `5593727d513fb7845c205b1127b4206fedd5a8bc` (`5593727`)
- **Đối chiếu `develop` (`d40457c`):** Giữ nguyên nhánh và HEAD `5593727` theo yêu cầu chạy thử; không `git switch --detach`, không stash/reset, không ghi đè hai thay đổi cục bộ có sẵn (`apps/web/src/services/__tests__/apiClient.test.ts` và `reports/gemini-web/2026-12-03-1701-lender-application-detail.md`), và không sửa `apps/web/src/pages/lender/LenderApplicationDetailPage.tsx` (file đã được cập nhật ở `d40457c`).
- **Trạng thái Git:** Dừng ở diff cục bộ để Leader review (chưa commit, push, merge hay deploy).

## 1. Đối chiếu tương thích `5593727` vs `d40457c`

- **Phần tương thích hoàn toàn (đã triển khai & nối API):**
  - Public Marketplace / Organization API (`GET /api/v1/public/packages`, `/public/organizations`, `/public/organizations/:id`) trên `5593727` và `d40457c` giống nhau.
  - Admin Monitoring API (`POST /api/v1/admin/listMembers`, `listPackages`, `listTransactions`, `listAuditLogs`) trên `5593727` và `d40457c` giống nhau.
  - Trong `apps/web/src/services/apiClient.ts`, chỉ bổ sung method ở nhóm `public` (`getOrganization`) và `admin` (`listMembers`, `listTransactions`, `listAuditLogs`), giữ nguyên nhóm `lender` để tránh xung đột với phần `assignApplication` / `updateProgress` / `getApplicationAssignees` ở `d40457c`.
- **Phần lệch baseline / chờ contract:**
  - Nút thao tác `assignApplication`, `updateProgress`, `getApplicationAssignees` nằm ở `develop` `d40457c` (không kéo vào nhánh `5593727` trong lần chạy thử này do giữ nguyên HEAD).
  - Các endpoint cho `/lender/staff` (`listStaff`, `invite`, `acceptDemoInvitation`, `setMemberRole`, `revokeMember`) và `/lender/activity` (`listLoans`, `listNotifications`) trên cả `5593727` và `d40457c` hiện đều trả `501 NOT_IMPLEMENTED` (*"Chức năng chưa sẵn sàng."*). Chỉ dựng khung bố cục độc lập và trạng thái chờ checkpoint Codex.

## 2. File thay đổi (trong phiên này)

- `apps/web/src/types/contracts.ts` — thêm `AdminPackageView` (kèm `organization?: PublicOrganization`).
- `apps/web/src/services/apiClient.ts` — thêm `public.getOrganization`, `admin.listMembers`, `admin.listTransactions`, `admin.listAuditLogs`, cập nhật kiểu trả về của `admin.listPackagesSummary`.
- `apps/web/src/context/CompareContext.tsx` — thêm `pruneToValidIds` để loại bỏ đồng bộ các gói không còn công khai khỏi danh sách so sánh và `sessionStorage`.
- `apps/web/src/utils/compare.ts` — helper `filterComparePackages` lọc giữ thứ tự gói công khai và tách danh sách gói bị ẩn.
- `apps/web/src/layouts/PublicLayout.tsx` — bổ sung điều hướng `/lenders` (desktop & mobile) và `/loans/compare` (mobile & footer).
- `apps/web/src/pages/public/MarketplacePage.tsx` — cập nhật thông báo khay so sánh cho màn hình `/loans/compare`.
- `apps/web/src/pages/public/ComparePackagesPage.tsx` — màn hình `/loans/compare` (so sánh 2–3 gói, loại bỏ gói bị ẩn khi nạp lại, hướng dẫn thêm gói khi còn dưới 2 gói, bảng cuộn ngang `tabIndex={0}`).
- `apps/web/src/pages/public/LenderDirectoryPage.tsx` — màn hình `/lenders` (chỉ hiển thị tổ chức `ACTIVE`, tìm kiếm không dấu, lọc loại hình, đếm gói đang mở).
- `apps/web/src/pages/public/LenderPublicDetailPage.tsx` — màn hình `/lenders/:orgId` (hồ sơ công khai mẫu và danh sách gói đang mở của tổ chức; trả lỗi `NOT_FOUND` nếu tổ chức bị khóa/chưa duyệt).
- `apps/web/src/pages/admin/AdminMonitoringPage.tsx` — màn hình `/admin/monitoring` chỉ đọc với 4 tab (`Thành viên mẫu`, `Giám sát gói vay`, `Chứng cứ SIM-*`, `Nhật ký kiểm toán`), hỗ trợ bàn phím `ArrowLeft`/`ArrowRight` trên `tablist`, lọc audit theo `orgId` và `action`, chỉ hiển thị trường thuộc Admin DTO.
- `apps/web/src/pages/lender/LenderStaffPage.tsx` — khung độc lập cho `/lender/staff` (kiểm quyền Owner/Manager/Staff, form & bảng chờ API checkpoint từ Codex).
- `apps/web/src/pages/lender/LenderActivityPage.tsx` — khung độc lập 2 khu vực chỉ đọc cho `/lender/activity` (Khoản vay/kỳ trả và Thông báo của phiên hiện tại, chờ API checkpoint từ Codex).
- `apps/web/src/App.tsx` — gắn các route mới thay cho `P1PlaceholderPage`.
- `apps/web/src/utils/__tests__/compare.test.ts`, `apps/web/src/services/__tests__/p1ApiClient.test.ts` — unit test mới (không đụng `apiClient.test.ts`).

## 3. Màn hình đã nối API và bằng chứng kiểm tra

### Kiểm tra tĩnh, build và unit test (`apps/web/`)

| Lệnh | Kết quả | Chi tiết |
|---|---|---|
| `npm run typecheck` (`tsc -b --noEmit`) | Đạt (exit 0) | Không có lỗi TypeScript |
| `npm run lint` (`eslint .`) | Đạt (exit 0) | Không có lỗi hoặc cảnh báo ESLint |
| `npm run test` (`vitest run`) | Đạt (5 files, 15/15 tests) | `compare.test.ts` (2 tests), `p1ApiClient.test.ts` (2 tests), `apiClient.test.ts` (1 test), `estimator.test.ts` (6 tests), `previewStore.test.ts` (4 tests) |
| `npm run build` (`tsc -b && vite build`) | Đạt (exit 0) | Build production thành công (`dist/index.html`, `dist/assets/*.css`, `dist/assets/*.js`) |

### Kiểm tra qua Vite proxy (`http://127.0.0.1:5175` → API local `http://127.0.0.1:4010`)

- **SPA routes (`200` HTML):** `/loans/compare`, `/lenders`, `/lenders/org-hai-dang`, `/admin/monitoring`, `/lender/staff`, `/lender/activity`.
- **Danh bạ & Gói công khai:**
  - `GET /api/v1/public/organizations` trả `200` gồm các tổ chức `ACTIVE` (`org-hai-dang`, `org-moc-anh`, `org-vuon-sang`).
  - `GET /api/v1/public/organizations/org-hai-dang` trả `200`; `GET /api/v1/public/organizations/org-doi-gio` (tổ chức đang `SUSPENDED`) trả `404 NOT_FOUND`.
  - `GET /api/v1/public/packages?orgId=org-hai-dang` trả `200` chỉ gồm các gói công khai (`pkg-hd-flex`, `pkg-hd-quick`), ẩn gói `PAUSED`, `EXPIRED`, `CLOSED`, `DRAFT`.
- **Admin Monitoring & Phân quyền:**
  - Chưa có token gọi `/admin/listAuditLogs`: trả `401 UNAUTHENTICATED`.
  - Phiên `LENDER_OWNER` (`user-hd-owner`) gọi `/admin/listAuditLogs`: trả `403 FORBIDDEN`.
  - Phiên `PLATFORM_ADMIN` (`user-admin`):
    - `admin/listMembers`: `200` (6 thành viên, không chứa trường `fhs`).
    - `admin/listPackages`: `200` (9 gói, kèm `organization`).
    - `admin/listTransactions`: `200` (`SIM-TRANSFER-001:CONFIRMED`, `SIM-TRANSFER-002:PENDING`, `SIM-TRANSFER-003:FAILED`).
    - `admin/listAuditLogs`: `200` (17 bản ghi tổng, lọc `orgId: "org-hai-dang"` còn 11 bản ghi, lọc `action: "NON_EXISTENT_ACTION"` trả `200` với mảng rỗng `0`).
- **Xác nhận hồ sơ iOS vẫn mở được trên Web:**
  - Phiên Owner (`user-hd-owner`) gọi `lender/listApplications` và `lender/getApplication` qua proxy `/api/v1`: mở thành công `app-72712131` (20.000.000 VND, `pkg-hd-flex`, `SUBMITTED`) cùng các hồ sơ iOS khác (`app-e721cae5`, `app-59ecb53e`, `app-6b635888`, `app-d7ac2d08`, `app-10aa4ae2`, `app-94135796`).
- **Màn hình chờ contract:**
  - `lender/listStaff`, `lender/listLoans`, `lender/listNotifications` trên API local đều trả `501 NOT_IMPLEMENTED`.
- **Responsive & Bàn phím (390 / 768 / 1440 px):**
  - Kiểm tra cấu trúc CSS & DOM: `body { overflow-x: hidden }`, `.ft-container` responsive padding (`16px` / `24px`, `max-width: 1200px`), `.ft-grid-*` xếp 1 cột ở 390 px, `.ft-table-wrap` cuộn ngang có `tabIndex={0}` trên bảng so sánh và `DataTable`, tablist Admin hỗ trợ `ArrowLeft`/`ArrowRight` + `:focus-visible`. *Lưu ý trung thực:* chưa chạy chụp viewport trực quan bằng Playwright hoặc Chrome DevTools MCP trong phiên này do môi trường không cài Playwright và không bật remote debugging trên Chrome.

## 4. Cách test (các màn hình đã hoàn thành)

1. **Khởi động server local (trong worktree `fintrust-worktree-gemini` hoặc sau khi tích hợp):**
   - Đảm bảo API local chạy ở cổng `4010` (`npm run dev:api`).
   - Chạy Web ở cổng `5173` (`npm run dev:web`) hoặc cổng khác nếu cổng 5173 đang bận (`cd apps/web && npx vite --port 5175 --strictPort`).
2. **Test `/loans/compare` (So sánh 2–3 gói và loại gói bị ẩn):**
   - Mở `/loans`, chọn 2–3 gói vào khay so sánh, bấm **Xem so sánh**. Xác nhận hiển thị bảng so sánh lãi suất năm, hạn mức VND, kỳ hạn, FHS tối thiểu và điều kiện.
   - Thử chọn thêm gói thứ 4: hệ thống báo tối đa 3 gói.
   - Đổi sang Admin/Owner tạm dừng hoặc khóa tổ chức của 1 gói đã chọn, sau đó reload `/loans/compare`: gói bị ẩn tự động bị loại, xuất hiện cảnh báo gói bị loại và nếu còn dưới 2 gói thì hiện nút **Thêm gói từ Marketplace**.
3. **Test `/lenders` và `/lenders/:orgId` (Danh bạ tổ chức):**
   - Mở `/lenders`: kiểm tra chỉ có tổ chức `ACTIVE` (không có Đồi Gió Demo đang tạm khóa), thử lọc theo tên không dấu và loại hình.
   - Mở `/lenders/org-hai-dang`: xem hồ sơ công khai và các gói đang mở.
   - Truy cập `/lenders/org-doi-gio`: xác nhận hiển thị trạng thái không khả dụng (`404 NOT_FOUND`).
4. **Test `/admin/monitoring` (Chỉ đọc & Kiểm quyền):**
   - Truy cập `/admin/monitoring` bằng phiên Guest → chuyển về `/demo`; bằng phiên Owner/Manager/Staff → hiển thị `ForbiddenState`.
   - Chọn phiên **Platform Admin** tại `/demo`, vào `/admin/monitoring`:
     - Duyệt 4 tab bằng chuột hoặc phím `Tab` + `ArrowLeft`/`ArrowRight`: **Thành viên mẫu**, **Giám sát gói vay**, **Chứng cứ SIM-***, **Nhật ký kiểm toán**.
     - Ở tab **Nhật ký kiểm toán**, lọc theo `orgId` và `action` bất kỳ (và thử action không tồn tại để kiểm empty state).
5. **Test hồ sơ iOS trên Web:**
   - Chọn **Owner Hải Đăng Demo** ở `/demo`, vào `/lender/applications`, mở mã `app-72712131` (hoặc mã mới tạo từ iOS Simulator) để xác nhận `getApplication` vẫn hiển thị đầy đủ.

