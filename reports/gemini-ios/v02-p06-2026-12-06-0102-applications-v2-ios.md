# Báo cáo iOS · FinTrust v0.2 Phase 06 — Nộp hồ sơ vay, Khóa chống trùng & Theo dõi quyết định

- **Ngày/giờ**: 2026-12-06 01:02 (+07:00)
- **Vai trò**: `IOS` · `fintrust-worktree-gemini-ios` (nhánh `feat/demo-gemini-ios`, HEAD `20f7601`, giữ nguyên diff cũ; chỉ sửa `apps/ios/` và `reports/gemini-ios/`, không commit/push/merge)
- **Baseline đối chiếu**: `develop` `e321280` (`fintrust-pr`)
- **Contract đã đối chiếu**: `fintrust-v0.2-phase06.1` (`/private/tmp/fintrust-backend-phase06/packages/contracts/v0.2/PHASE06.md`, `openapi.yaml`, `phase06.fixture.json`)
- **Runtime Simulator đã chạy**: `iPhone 17 Pro — iOS 26.5 (build 23F77)`
- **Phiên bản chưa test thực tế**: **iOS 17 và iOS 18** (`xcrun simctl list runtimes` chỉ cài `iOS 26.5 (23F77)`). Fallback iOS 17–18 xác minh qua `IPHONEOS_DEPLOYMENT_TARGET = 17.0`, `#available(iOS 26.0, *)` và biên dịch Debug/Release.
- **Trạng thái tích hợp Backend Phase 06**: **PASSED trên Backend Phase 06 DB PostgreSQL 17.4 tạm** (`http://127.0.0.1:4466/api/v2/`, `--preview` tắt, chạy từ `/private/tmp/fintrust-backend-phase06`).

---

## 1. Các thay đổi Phase 06 trong `apps/ios/`

### A. Mô hình hồ sơ v0.2, khóa chống nộp trùng & kiểm tra điều kiện
- [FinTrustModels.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Models/FinTrustModels.swift):
  - Bổ sung đủ trạng thái `ApplicationStatus` theo v0.2 OpenAPI với nhãn tiếng Việt chuẩn: `SUBMITTED` (**Đã nộp**), `ANALYZING` (**Đang phân tích**), `WAITING_FINTRUST_ADMIN` (**Chờ FinTrust xét duyệt**), `FINTRUST_DECLINED` (**FinTrust từ chối**), `PENDING_BANK_CONFIRMATION` (**Chờ ngân hàng xác nhận**), cùng các trạng thái Phase 07 (`BANK_DECLINED`, `AWAITING_TERMS_ACCEPTANCE`, `TERMS_EXPIRED`, `PAYOUT_PENDING`, `PAYOUT_UNKNOWN`, `PAYOUT_FAILED`, `DISBURSED`).
  - Bổ sung `V2ApplicationDTO`, `V2ReceiptDTO`, `V2ApplicationDetailDTO`, `packageVersionId` và `publicReason` lên `BorrowerApplication`.
- [StatusBadge.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/DesignSystem/StatusBadge.swift): cập nhật màu & biểu tượng cho toàn bộ trạng thái v0.2.
- [AppState.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/App/AppState.swift):
  - `submitApplication(package:amountVnd:termMonths:requestId:payoutAccountId:)`:
    - Kiểm tra điều kiện: đã đăng nhập Borrower, CCCD `VERIFIED`, consent không `EXPIRED`/`REVOKED`, có ít nhất một tài khoản ngân hàng đã liên kết, số tiền & kỳ hạn nằm trong biên gói.
    - Gọi `POST /api/v2/borrower/applications` với header `Idempotency-Key: <requestId>` và body `{ packageVersionId, amountVnd, termMonths, payoutAccountId }`.
    - Gửi lại cùng yêu cầu giữ nguyên `Idempotency-Key` để tránh tạo hồ sơ trùng; đổi số tiền/kỳ hạn/tài khoản trên form sinh `Idempotency-Key` mới.
  - `refreshApplications()` gọi `GET /api/v2/borrower/applications`; `refreshApplicationDetail(id:)` gọi `GET /api/v2/borrower/applications/{id}`.
  - Chỉ ánh xạ thông tin Backend cho phép Borrower xem (`id`, `packageId`, `packageVersionId`, `amountVnd`, `termMonths`, `status`, `submittedAt`, `publicReason`, `receipt`); **không** hiển thị điểm thành phần hay panel PDF xét duyệt (thuộc Web).
  - Xóa sạch `allApplications` và trạng thái người dùng khi đăng xuất/đổi borrower.

### B. Giao diện Nộp hồ sơ, Danh sách & Chi tiết Hồ sơ của tôi
- [PackageDetailView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Packages/PackageDetailView.swift): bật CTA `Nộp hồ sơ vay` (`apply-package-cta`) cho gói công bố, kiểm tra điều kiện tiên quyết trước khi mở form.
- [ApplicationFormView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/ApplicationFormView.swift) & [ApplicationConfirmationView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/ApplicationConfirmationView.swift):
  - Cho chọn số tiền, kỳ hạn, và **tài khoản nhận đã liên kết** (`payout-account-picker`).
  - Hiển thị `packageVersionId` cố định và khóa chống trùng; sau khi nộp hiển thị mã hồ sơ (`submitted-application-id`) và nút chuyển tới `Hồ sơ của tôi`.
- [MyApplicationsView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/MyApplicationsView.swift) & [ApplicationDetailView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/ApplicationDetailView.swift):
  - Hiển thị mã hồ sơ, `packageVersionId`, bộ lọc trạng thái v0.2, `publicReason` (nếu có), hỗ trợ cả kéo để làm mới (`.refreshable`) và nút thanh công cụ **Làm mới** (`refresh-application-detail`).
- [DemoAccountView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/DemoAccount/DemoAccountView.swift): tự động đồng bộ `refreshOnboarding()` ngay khi phiên `currentSession?.userId` thay đổi.

---

## 2. Kết quả Build & XCTest thực tế

- **Thiết bị / Runtime**: `iPhone 17 Pro — iOS 26.5 (23F77)`

### A. Kiểm thử thực tế trên Backend Phase 06 DB tạm (`--preview` tắt)
- **Môi trường**: PostgreSQL 17.4 tạm + migrations `*_v02_*.sql` + seed + fake Auth + `/private/tmp/fintrust-backend-phase06/services/api/src/v02-server.mjs` tại `http://127.0.0.1:4466/api/v2/` (tự dọn sau khi test).
- **Kết quả**: **`XCODEBUILD_EXIT=0` — 26/26 PASSED** (`failedTests: 0`, `skippedTests: 0`):
  - **25/25 `FinTrustTests`** PASSED — gồm `v02Phase06SubmitPinVersionIdempotentRetryStatusRefreshAndBorrowerIsolation` và `contractPackagesAndApplicationSubmitPreservesRequestId` xác nhận:
    - Chặn nộp khi thiếu điều kiện onboarding.
    - Pin đúng `packageVersionId` và `payoutAccountId`, gửi header `Idempotency-Key`; gửi lại cùng `Idempotency-Key` không tạo trùng.
    - Làm mới chi tiết hiển thị đúng `WAITING_FINTRUST_ADMIN` (`Chờ FinTrust xét duyệt`), `PENDING_BANK_CONFIRMATION` (`Chờ ngân hàng xác nhận`) và `FINTRUST_DECLINED` (`FinTrust từ chối`) kèm `publicReason`.
    - Đổi borrower xóa sạch `allApplications`, không lẫn dữ liệu.
  - **1/1 `FinTrustUITests/testPhase06LiveTempDBSubmitRefreshAdminDecisionAndSwitchBorrower`** (`--preview` tắt) **PASSED**:
    - Đăng nhập Borrower 1 (Keychain + đồng bộ onboarding `Đã xác minh`) → chọn gói công bố Hải Đăng (`338324da-1140-5df7-90bb-cd6813217676`) → nộp hồ sơ qua `POST /api/v2/borrower/applications` → nhận mã hồ sơ UUID **`0d18d807-f09a-4fbf-8703-58e9b321a94d`**, trạng thái **`Chờ FinTrust xét duyệt`**.
    - Đối chiếu cùng mã **`0d18d807-f09a-4fbf-8703-58e9b321a94d`** trên cả API Web Admin (`/admin/review-queue`) và API Web Ngân hàng (`/lender/applications`); Admin xác nhận xem PDF (`PUT /viewed`) và duyệt (`POST /decision` → `PENDING_BANK_CONFIRMATION`).
    - Trên iOS, bấm **Làm mới** trong `Chi tiết hồ sơ` → trạng thái cập nhật ngay sang **`Chờ ngân hàng xác nhận`**.
    - Đăng xuất → đăng nhập Borrower 2 → mở `Hồ sơ của tôi` xác nhận không thấy hồ sơ của Borrower 1 → đăng xuất sạch.

### B. Kiểm thử UI fixture & hồi quy
- `testPhase06SubmitPinVersionStatusAndSwitchBorrowerIsolationFixture`: **PASSED**
- `testPhase06LiveNoPreviewApplicationsAndAuthRegressionOn4421`: **PASSED**
- `testFHSSelectPackageSubmitAndApplicationsFlow`: **PASSED**

### C. Release Build
- `xcodebuild build -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -configuration Release -destination 'generic/platform=iOS Simulator' -derivedDataPath /tmp/ft-p06-release-dd` → **`RELEASE_BUILD_EXIT=0`** (bundle `Release-iphonesimulator/FinTrust.app` không chứa `LocalDemoBorrowers.debug.json`).
