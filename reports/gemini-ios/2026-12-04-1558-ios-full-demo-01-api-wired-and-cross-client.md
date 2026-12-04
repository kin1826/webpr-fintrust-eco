# Báo cáo Antigravity iOS — fintrust-full-demo-01 (Đấu nối API full-loan-demo-v1 & Kiểm thử Phase 01–15)

- **Ngày/giờ**: 2026-12-04 15:58 (+07)
- **Workspace**: `fintrust-worktree-gemini-ios`
- **Nhánh hiện tại / HEAD**: `feat/demo-gemini-ios` @ `5ccfd53edd4b11d2c7ce906b07b21240094cb3ba` (giữ nguyên toàn bộ diff cục bộ; không commit/stash/reset/rebase/push/merge)
- **Checkpoint hợp đồng API đã đấu nối**: `develop` `c86bc19` (`full-loan-demo-v1`)
- **API cục bộ đã kiểm thử trực tiếp**: `http://127.0.0.1:4051/api/v1/` (tiến trình API `full-loan-demo-v1` tại máy local)
- **Mặc định cấu hình trong `DemoAPI`**: đọc biến môi trường `FINTRUST_API_BASE_URL` nếu có, mặc định `http://127.0.0.1:4010/api/v1/`

---

## 1. Tóm tắt thay đổi theo Phase 01–13 trên hợp đồng `full-loan-demo-v1`

1. **`DemoAPI.swift`**
   - Bổ sung `DemoAPI.defaultBaseURL()` hỗ trợ override qua biến môi trường `FINTRUST_API_BASE_URL` (mặc định `http://127.0.0.1:4010/api/v1/`), đồng bộ được giữa môi trường dev chuẩn (4010) và API full-demo kiểm thử cách ly (4051).
2. **`FinTrustModels.swift` & `PreviewFixtures.swift`**
   - Bổ sung DTO đúng với `openapi.yaml` (`full-loan-demo-v1`): `BorrowerProfileDTO`, `IdentityVerificationDTO`, `DemoBankAccountDTO`, `BankDataConsentDTO`, `BankAccountLinkResultDTO`, `BankAccountUnlinkResultDTO`, `BorrowerScoreDTO` (`fhs`, `readinessStatus`), `FinTrustDecisionType` (`APPROVE`, `DECLINE`, `NEEDS_MORE_INFO`), `BorrowerApplicationOutcomeDTO` (`decision`, `disbursement`, `receipt`, `balanceVnd`), `FinTrustNotification`.
   - Bổ sung `DemoBankAccount.hasKnownBalance` & `isLinked` để phân biệt chính xác trạng thái chưa có biến động số dư vs số dư sau khi giải ngân mô phỏng từ API `/outcome`.
   - Chuẩn hóa SĐT fixture theo regex API `^\+?[0-9]{8,15}$` (`0900000101`).
3. **`AppState.swift`**
   - Đấu nối luồng API thật (khi `!isPreview`):
     - `POST /auth/register` (ràng buộc mật khẩu 8–128 ký tự, email `@example.invalid`) & `POST /auth/login` (`client: "ios"`) -> tự gọi `hydrateBorrowerSessionData(...)`.
     - `POST /demo/sessions` -> đồng bộ `/borrower/profile`, `/borrower/identity`, `/borrower/bank-accounts`, `/borrower/score`, `/borrower/applications` (+ `/outcome`), `/notifications`.
     - `PUT /borrower/profile` (`fullName`, `phone`).
     - `POST /borrower/identity/verify` hỗ trợ cả `ID-DEMO-001` (`VERIFIED`) và `ID-DEMO-RETRY` (`RETRY_REQUIRED`).
     - `POST /borrower/bank-consents` (`purpose: LOAN_APPLICATION_ASSESSMENT`, `scope: [ACCOUNT_BALANCE, TRANSACTION_HISTORY]`, `version: demo-v1`) trước khi `POST /borrower/bank-accounts/link`, và `POST /borrower/bank-accounts/unlink`.
     - `GET /borrower/score`: **chỉ đọc và hiển thị điểm tổng `fhs` và `readinessStatus`**; không hiển thị hay đọc điểm thành phần ở UI người vay.
     - `POST /borrower/applications` giữ nguyên `requestId` idempotent, tự đồng bộ `GET /borrower/applications/{id}/outcome` và `GET /notifications`.
4. **Các màn hình SwiftUI (`AuthAndProfileView`, `KycVerificationView`, `BankLinkView`, `DemoAccountView`, `FinancialHealthView`, `ApplicationDetailView`)**
   - Chuyển các nút hành động onboarding/profile/KYC/bank sang `async/await` kèm trạng thái loading/lỗi.
   - Đổi mã thử nhánh lỗi xác minh căn cước sang `ID-DEMO-RETRY` đúng theo API contract.
   - Bổ sung picker chọn tài khoản ngân hàng khi có nhiều tài khoản demo, trạng thái thông báo từ `GET /notifications` trên `DemoAccountView`, và `.task` / `.refreshable` tự tải `/borrower/applications/{id}/outcome` trên `ApplicationDetailView` (hiển thị quyết định Admin FinTrust, trạng thái ngân hàng từ chối `BANK_DECLINED`, hoặc biên nhận `SIM-CREDIT-...` + số dư mới khi `DISBURSED`).
   - Giữ nguyên hai nhánh Liquid Glass (`if #available(iOS 26.0, *)`) và fallback native SwiftUI + `@Environment(\.accessibilityReduceTransparency)` cho iOS 17–18.

---

## 2. Kết quả kiểm thử (Lệnh chạy & Kết quả thực tế)

### 2.1. Runtime Simulator khả dụng
Kiểm tra bằng `xcrun simctl list runtimes`:
- Chỉ có **`iOS 26.5 (26.5 - 23F77)`** được cài trên máy.
- **Không có runtime iOS 17.x hoặc iOS 18.x** trên máy, vì vậy **chưa thể chạy kiểm thử thực thi trực tiếp trên Simulator iOS 17–18** (chỉ xác minh được biên dịch `IPHONEOS_DEPLOYMENT_TARGET = 17.0` và nhánh Reduce Transparency / fallback trên iOS 26.5).

### 2.2. Unit Test & Preview UI Test (16/16 PASSED)
- **Lệnh**:
  ```bash
  cd apps/ios && xcodebuild test -project FinTrust.xcodeproj -scheme FinTrust \
    -destination 'platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5' \
    -only-testing:FinTrustTests -only-testing:FinTrustUITests \
    -resultBundlePath /tmp/fintrust-full-demo-preview.xcresult
  ```
- **Kết quả**: `** TEST SUCCEEDED **` (`16 passed, 0 failed, 0 skipped`):
  - `FinTrustTests` (12/12 pass): gồm `estimatorZeroRateMatchesT09`, `estimatorStandardRateMatchesT09`, `validateTermsBoundaries`, `vietnameseSearchNormalizationHandlesDiacriticsAndD`, `selectDemoAccountAndFilterPackages`, `submitApplicationIdempotentAndErrorHandling`, `assessmentPreviewScoredMissingAndErrorStates`, `assessmentAPIDecodesScoreNullDataAndNetworkErrors` (kiểm `/borrower/score`), `contractPackagesAndApplicationSubmitPreservesRequestId`, `onboardingRegistrationKycBankLinkAndSubmissionGate`, `applicationLifecycleBankDeclineVsDisbursementReceiptAndBalance`, `fullDemoContractOnboardingProfileConsentAndOutcomeSync`.
  - `FinTrustUITests` Preview (4/4 pass): `testFHSSelectPackageSubmitAndApplicationsFlow`, `testAccessibilityDynamicTypeOnFHSAndPackageDetail`, `testPreviewIdempotentRetryAndReduceTransparency`, `testFullOnboardingKYCBankLinkAndDisbursementLifecycle`.

### 2.3. Release Build (PASSED)
- **Lệnh**:
  ```bash
  cd apps/ios && xcodebuild build -project FinTrust.xcodeproj -scheme FinTrust \
    -configuration Release -destination 'generic/platform=iOS Simulator'
  ```
- **Kết quả**: `** BUILD SUCCEEDED **`.

### 2.4. Live API UI Smoke trên `iPhone 17 Pro (iOS 26.5)` (PASSED)
- **Lệnh**:
  ```bash
  cd apps/ios && TEST_RUNNER_FINTRUST_UI_LIVE_API=1 \
    TEST_RUNNER_FINTRUST_API_BASE_URL=http://127.0.0.1:4051/api/v1/ \
    xcodebuild test -project FinTrust.xcodeproj -scheme FinTrust \
    -destination 'platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5' \
    -only-testing:FinTrustUITests/FinTrustUITests/testFHSSelectPackageSubmitAndApplicationsFlow \
    -resultBundlePath /tmp/fintrust-live-api-ui.xcresult
  ```
- **Kết quả**: `** TEST SUCCEEDED **` (`1 passed, 0 failed`).
- **Mã hồ sơ thật tạo từ iOS Simulator**: **`app-3d4fd76c`** (hiển thị thành công màn xác nhận & danh sách `Hồ sơ của tôi`, đồng thời kiểm tài khoản thiếu điểm `user-borrower-2`).

### 2.5. Accessibility / Dynamic Type trên màn nhỏ `iPhone 17e (iOS 26.5)` (PASSED)
- **Lệnh**:
  ```bash
  cd apps/ios && xcodebuild test -project FinTrust.xcodeproj -scheme FinTrust \
    -destination 'platform=iOS Simulator,name=iPhone 17e,OS=26.5' \
    -only-testing:FinTrustUITests/FinTrustUITests/testAccessibilityDynamicTypeOnFHSAndPackageDetail \
    -resultBundlePath /tmp/fintrust-small-screen.xcresult
  ```
- **Kết quả**: `** TEST SUCCEEDED **` (`1 passed, 0 failed`).

### 2.6. Kiểm thử đối chiếu đa nền tảng Phase 14–15 trên API `http://127.0.0.1:4051/api/v1/` (PASSED)
1. Đối chiếu hồ sơ **`app-3d4fd76c`** vừa nộp từ iOS Simulator UI:
   - Có mặt trong `POST /api/v1/admin/listReviewQueue` (`inAdminQueue: true`) và `POST /api/v1/lender/listApplications` (`WAITING_FINTRUST_ADMIN`, `20.000.000 ₫`, số dư ban đầu `25.000.000 ₫`).
   - Admin FinTrust duyệt (`APPROVE`) -> `FINTRUST_APPROVED`; Lender Owner xác nhận giải ngân (`confirmDemoDisbursement`) -> `DISBURSED`, sinh biên nhận **`SIM-CREDIT-d4b016b0`** (`20.000.000 ₫`), số dư demo tăng lên **`45.000.000 ₫`**, và thông báo `DEMO_DISBURSED` xuất hiện ở `GET /api/v1/notifications`.
2. Kịch bản người dùng iOS đăng ký mới hoàn toàn (`ios.e2e.<ts>@example.invalid`):
   - `PUT /borrower/profile` (`version: 2`) -> `ID-DEMO-RETRY` (`RETRY_REQUIRED`) -> `ID-DEMO-001` (`VERIFIED`) -> `POST /borrower/bank-consents` + `link` (`LINKED`) -> `GET /borrower/score` chỉ trả khóa `["fhs","readinessStatus","recordedAt"]` (`INCOMPLETE`, không có điểm thành phần).
   - Nộp hồ sơ bị Admin FinTrust `DECLINE` -> `FINTRUST_DECLINED`, ngân hàng gọi giải ngân bị chặn `409 Conflict`, `receipt: null`, `balanceVnd: 0`.
   - Nộp hồ sơ được Admin `APPROVE` nhưng ngân hàng `declineDemoDisbursement` -> giữ `FINTRUST_APPROVED`, `disbursement.status: BANK_DECLINED`, `receipt: null`, `balanceVnd: 0`.

---

## 3. Cách mở project, chọn scheme và kiểm thử trong Xcode

1. Mở **`apps/ios/FinTrust.xcodeproj`** bằng Xcode (trên máy Mac).
2. Chọn scheme **`FinTrust`** ở thanh trên cùng và chọn Simulator **iOS 26.5** (ví dụ `iPhone 17 Pro` hoặc `iPhone 17e`).
3. Để chạy chế độ mẫu cục bộ không cần backend: Product → Test (`Cmd+U`), hoặc Product → Scheme → Edit Scheme → Run → Arguments thêm `--preview`.
4. Để chạy nối API cục bộ `full-loan-demo-v1` (mặc định `http://127.0.0.1:4010/api/v1/`, hoặc truyền `FINTRUST_API_BASE_URL=http://127.0.0.1:4051/api/v1/` trong Environment Variables): khởi động API từ worktree backend (`PORT=4051 FINTRUST_DATA_DIR=... npm run dev:api`), bỏ `--preview`, rồi Run (`Cmd+R`).

