# Báo cáo Web FinTrust (`fintrust-full-demo-01`) — Nối API thật `full-loan-demo-v1`

- **Thời điểm:** `2026-12-04 15:41 +07`
- **Worktree:** `/Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini`
- **Nhánh / HEAD:** `feat/demo-gemini` @ `5593727d513fb7845c205b1127b4206fedd5a8bc` (giữ nguyên toàn bộ diff P1 trước đó; không commit, push, reset, stash hay rebase)
- **Contract / Backend kiểm chứng:** `full-loan-demo-v1` tại `http://127.0.0.1:4051/api/v1` (theo checkpoint `../fintrust-worktree-codex/reports/codex/2026-12-04-full-demo-01.md`)

## 1. Tóm tắt thay đổi và file liên quan

### Đã sửa
- `apps/web/src/types/contracts.ts` — Bổ sung trạng thái và DTO của `full-loan-demo-v1` (`IdentityVerificationStatus`, `BorrowerReadinessStatus`, `FinTrustDecisionType`, `DemoDisbursementStatus`, `LenderStaffList`, `AuthRegistrationInput`, `AuthLoginInput`, `AuthSessionResponse`, `BorrowerScore`, `AssessmentReport`, `FinTrustAdminDecision`, `DemoReceipt`, `DemoDisbursement`, `LenderAssessmentReportView`, `AdminAssessmentReportView`, `AdminReviewQueueItem`, `DemoDisbursementResult`, cập nhật `ApplicationStatus`, `LoanApplication`, `Notification`).
- `apps/web/src/services/apiClient.ts` — Nối `auth.register`, `auth.login`, `lender.getApplicationAssignees`, `lender.assignApplication`, `lender.updateProgress`, `lender.listStaff`, `lender.invite`, `lender.acceptDemoInvitation`, `lender.setMemberRole`, `lender.revokeMember`, `lender.listLoans`, `lender.listNotifications`, `lender.getAssessmentReport`, `lender.confirmDemoDisbursement`, `lender.declineDemoDisbursement`, `admin.listReviewQueue`, `admin.getAssessmentReport`, `admin.getFinTrustDecision`, `admin.recordFinTrustAdminDecision`, `admin.listNotifications`, `notifications.list`, `borrower.getScore`.
- `apps/web/src/utils/format.ts` & `apps/web/src/components/StatusBadge.tsx` — Nhãn và màu badge cho `ANALYZING`, `WAITING_FINTRUST_ADMIN`, `FINTRUST_APPROVED`, `FINTRUST_DECLINED`, `NEEDS_MORE_INFO`.
- `apps/web/vite.config.ts` — Dùng `loadEnv(mode, '.', '')` để hỗ trợ `FINTRUST_API_TARGET` (mặc định `http://127.0.0.1:4010`, cho phép trỏ sang `http://127.0.0.1:4051` khi chạy cục bộ cùng Codex) mà không cần `@types/node`.

### Đã tạo / hoàn thiện qua API thật
- `apps/web/src/pages/lender/LenderStaffPage.tsx` — Thay màn chờ bằng giao diện nối `lender.listStaff`, `lender.invite`, `lender.acceptDemoInvitation`, `lender.setMemberRole`, `lender.revokeMember` kèm kiểm soát quyền Owner/Manager vs Staff.
- `apps/web/src/pages/lender/LenderActivityPage.tsx` — Nối `lender.listLoans`, `lender.listNotifications`, lọc phạm vi Staff và không hiển thị nút duyệt/từ chối hồ sơ vay phía Lender.
- `apps/web/src/full-demo/labels.tsx`
- `apps/web/src/full-demo/components/AiReportCard.tsx`
- `apps/web/src/full-demo/FullDemoShell.tsx`
- `apps/web/src/full-demo/FullDemoRoutes.tsx`
- `apps/web/src/full-demo/pages/FullDemoHomePage.tsx`
- `apps/web/src/full-demo/pages/FullDemoOrgStaffPackagesPage.tsx`
- `apps/web/src/full-demo/pages/FullDemoApplicationsPage.tsx`
- `apps/web/src/full-demo/pages/FullDemoAdminPage.tsx`
- `apps/web/src/full-demo/pages/FullDemoNotificationsPage.tsx`
- `apps/web/src/full-demo/__tests__/fullDemoApiWiring.test.ts`

### Đã gỡ bỏ giả lập trạng thái phía client
- Xóa `apps/web/src/full-demo/store.ts`, `fixtures.ts`, `types.ts`, `FullDemoContext.tsx`, `apps/web/src/full-demo/__tests__/fullDemoStore.test.ts` — mọi chuyển trạng thái tổ chức, nhân viên, gói vay, hồ sơ, quyết định Admin FinTrust, giải ngân/từ chối mô phỏng, và thông báo đều đi qua API cục bộ qua `apiClient` + `SessionContext`.

## 2. Kết quả kiểm tra và bằng chứng

### Kiểm tra tĩnh, unit test và build (`apps/web`)
Lệnh:
```bash
cd apps/web && npm run typecheck && npm run lint && npm run test && npm run build
```
Kết quả (`exit code 0`):
- `typecheck` (`tsc -b --noEmit`): đạt, 0 lỗi.
- `lint` (`eslint .`): đạt, 0 lỗi.
- `test` (`vitest run`): **6/6 test files passed, 18/18 tests passed**:
  - `src/utils/__tests__/compare.test.ts` (2 tests)
  - `src/services/__tests__/p1ApiClient.test.ts` (2 tests)
  - `src/services/__tests__/apiClient.test.ts` (1 test)
  - `src/full-demo/__tests__/fullDemoApiWiring.test.ts` (3 tests)
  - `src/utils/__tests__/estimator.test.ts` (6 tests)
  - `src/services/__tests__/previewStore.test.ts` (4 tests)
- `build` (`tsc -b && vite build`): đạt (`1691 modules transformed`, `dist/assets/index-DivPK0vW.js 500.35 kB`).

### Smoke API → Web qua Vite Dev Proxy (`http://127.0.0.1:5177` → `http://127.0.0.1:4051`)
Chạy tạm `FINTRUST_API_TARGET=http://127.0.0.1:4051 npx vite --port 5177 --strictPort --host 127.0.0.1` (đã tắt ngay sau kiểm tra) và chạy kịch bản Node gọi trực tiếp qua Vite `/api/v1`:
1. Các route HTML (`/lender/staff`, `/lender/activity`, `/full-demo`, `/full-demo/lender/applications`, `/full-demo/admin/queue`, `/full-demo/notifications`) đều trả `200` với `#root`.
2. `/auth/register` (`LENDER`, `@example.invalid`) + `/auth/login` tạo tổ chức `org-371b272f`; Owner `submitOrganization` và Admin (`PLATFORM_ADMIN`) duyệt `ACTIVE`.
3. `/lender/listStaff`, `/lender/invite`, `/lender/acceptDemoInvitation`, `/lender/setMemberRole`, `/lender/revokeMember`: Staff gọi `invite` bị `403`, token thành viên bị thu hồi nhận `401` khi gọi `listStaff`.
4. Tạo & công bố gói `pkg-190655a5`; đăng ký Borrower mới (`@example.invalid`), `ID-DEMO-001`, đồng ý chia sẻ dữ liệu ngân hàng (`LOAN_APPLICATION_ASSESSMENT`), liên kết tài khoản, kiểm tra `GET /api/v1/borrower/score` chỉ trả tổng (`{"fhs":null,"readinessStatus":"INCOMPLETE","recordedAt":...}`, không có `components` hay `report`), nộp 2 hồ sơ `app-811dfff2` và `app-c6608b59`.
5. `LENDER_STAFF` chưa được phân công gọi `lender/getAssessmentReport` bị `404`; sau khi Owner phân công `app-811dfff2`, cả Admin (`admin/getAssessmentReport`) và Bank (`lender/getAssessmentReport`) xem cùng báo cáo `report-4e5e1778`.
6. Bank Owner gọi `admin/recordFinTrustAdminDecision` bị `403`; gọi `confirmDemoDisbursement` trước khi Admin duyệt bị từ chối; Staff gọi `confirmDemoDisbursement` sau khi Admin duyệt vẫn bị `403`; Bank tổ chức khác bị `404`.
7. Admin (`PLATFORM_ADMIN`) gọi `admin/recordFinTrustAdminDecision` `APPROVE` cho 2 hồ sơ -> `FINTRUST_APPROVED`.
8. Bank Owner gọi `lender/confirmDemoDisbursement` cho `app-811dfff2` -> `disbursement.status = DISBURSED`, biên nhận `SIM-CREDIT-4cda2a21`, `balanceAfterVnd = 20000000`; gọi lặp lại cùng `requestId` hoặc khác `requestId` (`duplicate: true`) đều giữ nguyên `receipt.id`.
9. Bank Owner gọi `lender/declineDemoDisbursement` cho `app-c6608b59` -> `disbursement.status = BANK_DECLINED`.
10. `lender/listLoans` (Owner thấy 1 khoản giải ngân mới, Staff thấy 0) và `GET /api/v1/notifications` (Borrower `4`, Bank Owner `4`, Admin `10`) hoạt động đúng phạm vi.

## 3. Khoảng trống / lưu ý còn mở (Chưa đánh dấu DONE)
- **Biến môi trường proxy khi chạy dev cục bộ:** Nếu backend `full-loan-demo-v1` chạy ở cổng `4051` (thay vì mặc định `4010`), cần khởi động Vite với `FINTRUST_API_TARGET=http://127.0.0.1:4051`.
- **Phase 14–15 chưa hoàn tất:** Chưa kiểm tra trực quan giao diện trình duyệt end-to-end đầy đủ và chưa đối chiếu chéo mã hồ sơ mới tạo từ iOS sang Web theo phiên tích hợp cuối; do đó mới phát sự kiện `READY`, chưa đánh dấu `DONE`.

## 4. Cách test

```bash
# 1. Chạy bộ kiểm tra tự động của Web
cd apps/web
npm run typecheck
npm run lint
npm run test
npm run build

# 2. Chạy Web cục bộ nối vào API full-loan-demo-v1 (cổng 4051)
FINTRUST_API_TARGET=http://127.0.0.1:4051 npm run dev
```
Sau đó mở `http://127.0.0.1:5173/full-demo`, `/lender/staff`, `/lender/activity`:
1. Đăng ký tổ chức mới hoặc chọn `user-hd-owner` / `user-admin` để kiểm tra xác minh tổ chức, mời/đổi vai trò/thu hồi nhân viên, và công bố gói vay.
2. Nộp hồ sơ từ tài khoản Borrower (hoặc từ iOS dùng chung API), vào `/full-demo/admin/queue` bằng tài khoản `PLATFORM_ADMIN` để xem báo cáo AI và bấm **Duyệt** / **Từ chối** / **Yêu cầu bổ sung**.
3. Quay lại Bank Owner ở `/full-demo/lender/applications` để xem cùng báo cáo `AssessmentReport` và bấm **Đồng ý giải ngân mô phỏng** (nhận mã `SIM-CREDIT-*`) hoặc **Từ chối giải ngân**, rồi kiểm tra `/lender/activity` và `/full-demo/notifications`.

