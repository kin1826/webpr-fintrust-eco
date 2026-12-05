# Báo cáo iOS · FinTrust v0.2 Phase 05 — Onboarding CCCD, Consent, Ngân hàng mô phỏng & FHS tổng

- **Ngày/giờ cập nhật**: 2026-12-05 18:33 (+07:00)
- **Vai trò**: `IOS` · `fintrust-worktree-gemini-ios` (nhánh `feat/demo-gemini-ios`, HEAD `20f7601`, giữ nguyên diff cục bộ; chỉ sửa `apps/ios/` và `reports/gemini-ios/`, không commit/push/merge)
- **Baseline đối chiếu**: `develop` `0317d6c` (`fintrust-pr`)
- **Contract đã đối chiếu**: `fintrust-v0.2-phase05.1` (`/private/tmp/fintrust-backend-phase05/packages/contracts/v0.2/PHASE05.md`, `openapi.yaml`, `phase05.fixture.json`)
- **Runtime Simulator đã chạy**: `iPhone 17 Pro — iOS 26.5 (build 23F77)`
- **Phiên bản chưa test thực tế**: **iOS 17 và iOS 18** (`xcrun simctl list runtimes` chỉ cài `iOS 26.5 (23F77)`). Fallback iOS 17–18 xác minh qua `IPHONEOS_DEPLOYMENT_TARGET = 17.0`, `#available(iOS 26.0, *)` và biên dịch Debug/Release.
- **Trạng thái tích hợp Backend Phase 05**: **PASSED trên DB PostgreSQL 17.4 tạm** (`http://127.0.0.1:4455/api/v2/`, `--preview` tắt, chạy từ nguồn Backend Phase 05 tại `/private/tmp/fintrust-backend-phase05`).

---

## 1. Các thay đổi theo contract `fintrust-v0.2-phase05.1` (`apps/ios/`)

### A. Consent payload & re-consent khi hết hạn / bị thu hồi
- [AppState.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/App/AppState.swift):
  - `POST /api/v2/borrower/consents` gửi chính xác payload hợp đồng:
    ```json
    {
      "purpose": "BANK_READ",
      "recipientOrganizationId": null,
      "policyVersion": "DEMO-1",
      "scopes": ["balances", "transactions"]
    }
    ```
    kèm header `Idempotency-Key`.
  - Khi `GET /api/v2/borrower/onboarding` trả `consentStatus == "EXPIRED"` hoặc `"REVOKED"`, hoặc khi `POST /api/v2/borrower/bank-accounts/{id}/link` trả `422 PRECONDITION_FAILED`:
    - Xóa `bankLinkState.consentAccepted = false`, `bankLinkState.consentId = nil`, và xóa `consentIdempotencyKey = nil` để lần đồng ý lại bắt buộc tạo **`Idempotency-Key` mới** và yêu cầu người dùng xác nhận đồng ý lại.
  - Bổ sung đồng bộ `syncStatus` (`NOT_SYNCED` / `SYNCED`) từ `V2OnboardingDTO`.
- [FinTrustModels.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Models/FinTrustModels.swift):
  - Bổ sung `OnboardingSyncStatus` (`NOT_SYNCED`, `SYNCED`), `ConsentStatus` (`MISSING`, `ACTIVE`, `EXPIRED`, `REVOKED`), `V2BankAccountDTO`, `V2OnboardingDTO`, `V2ConsentCreatedDTO`, `ScoreReadinessStatus.pending`, và `BorrowerScoreDTO` hỗ trợ `{ score, readiness, assessedAt }`.
- [DemoAPI.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/App/DemoAPI.swift): hỗ trợ `headers: [String: String]` cho `Idempotency-Key`.

### B. Giao diện CCCD, Đồng ý & Ngân hàng, Tiến độ và FHS
- [KycVerificationView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Onboarding/KycVerificationView.swift): tải lại `refreshOnboarding()` mỗi khi mở màn hình ở chế độ API thật; hỗ trợ kịch bản lỗi `ID-DEMO-RETRY` (`RETRY` → `RETRY_REQUIRED`) và thử lại `ID-DEMO-001` (`PASS` → `VERIFIED`).
- [BankLinkView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Onboarding/BankLinkView.swift): hiển thị `Trạng thái đồng ý dữ liệu` (`consentStatus`) và `Trạng thái đồng bộ` (`onboardingSyncStatus`); khi `EXPIRED` hoặc `REVOKED` tự động bỏ chọn toggle và hiển thị biểu mẫu yêu cầu người dùng đồng ý lại.
- [DemoAccountView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/DemoAccount/DemoAccountView.swift) & [FinancialHealthView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/FHS/FinancialHealthView.swift): hiển thị tiến độ `X/3`, chỉ hiển thị điểm tổng FHS hoặc trạng thái `PENDING` / `INSUFFICIENT_DATA` từ API (không tự tính điểm cục bộ).

---

## 2. Kết quả XCTest thực tế (Simulator `--preview` tắt + Backend Phase 05 DB tạm)

- **Thiết bị / Runtime**: `iPhone 17 Pro — iOS 26.5 (23F77)`
- **Môi trường Backend Phase 05**: PostgreSQL 17.4 tạm (chạy đủ `bootstrap_demo_roles.sql`, toàn bộ migrations `*_v02_*.sql` và `seed.sql` từ `/private/tmp/fintrust-backend-phase05`), fake Supabase Auth (`mailer_autoconfirm: true`) và `services/api/src/v02-server.mjs` tại `http://127.0.0.1:4455/api/v2/` (tự dọn sau khi chạy xong).
- **Kết quả XCTest**: **`XCODEBUILD_EXIT=0` — 25/25 PASSED** (`failedTests: 0`, `skippedTests: 0`):
  - **24/24 `FinTrustTests`** PASSED, gồm:
    - `v02Phase05OnboardingRetryIdempotentLinkPendingScoreAndSwitchIsolation`: kiểm tra chính xác payload `POST /api/v2/borrower/consents` (`purpose: "BANK_READ"`, `policyVersion: "DEMO-1"`, `scopes: ["balances", "transactions"]`, `recipientOrganizationId: null`), kiểm tra CCCD `RETRY` → `PASS`, kiểm tra tái sử dụng `Idempotency-Key` khi retry link, kiểm tra `syncStatus == .synced`, và cô lập dữ liệu khi đổi borrower.
    - `v02Phase05ExpiredAndRevokedConsentRequiresReconsentWithNewIdempotencyKey`: xác nhận khi server trả `EXPIRED` rồi `REVOKED`, iOS xóa `consentAccepted`/`consentId`, yêu cầu đồng ý lại và gửi **`Idempotency-Key` mới** khác key cũ ở mỗi lần cấp lại consent.
  - **1/1 `FinTrustUITests/testPhase05LiveTempDBNewBorrowerFullOnboardingRelaunchAndInsufficientFHS`** (`--preview` tắt, API `http://127.0.0.1:4455/api/v2/`) **PASSED**:
    1. Đăng ký Borrower mới (`Nguyễn Phase05 Demo`) qua `POST /api/v2/auth/register` + `POST /api/v2/auth/login` → xác nhận `Đã lưu trong Keychain`.
    2. CCCD lỗi (`ID-DEMO-RETRY` → `{"scenario":"RETRY"}`) → nhận `RETRY_REQUIRED` (`Cần thử lại`).
    3. Thử lại CCCD đạt (`ID-DEMO-001` → `{"scenario":"PASS"}`) → nhận `VERIFIED` (`Đã xác minh`) kèm tài khoản ngân hàng mock từ Backend.
    4. Đồng ý dữ liệu (`DEMO-1`, `["balances","transactions"]`, `recipientOrganizationId: null`) → Liên kết tài khoản chính (`primary: true`) → xác nhận `Đã đồng ý`, `Đã đồng bộ dữ liệu mô phỏng` (`SYNCED`), và `Tài khoản chính`.
    5. Mở tab `Sức khỏe` → xác nhận `GET /api/v2/borrower/score` trả `Thiếu thông tin điểm FHS` và `Chưa đủ dữ liệu mô phỏng` (`INSUFFICIENT_DATA`).
    6. **Đóng & mở lại app (`terminate` → `launch`)** → xác nhận Keychain khôi phục đúng `Nguyễn Phase05 Demo`, `GET /api/v2/borrower/onboarding` giữ nguyên **`Hoàn tất (3/3)`**, và tab `Sức khỏe` vẫn hiển thị `Thiếu thông tin điểm FHS`.
    7. Đăng xuất sạch → trở về `Chưa đăng nhập tài khoản Borrower`.

### Kiểm thử hồi quy đã chạy trước đó trong cùng phiên (iOS 26.5)
- `testPhase05OnboardingRetryRelaunchPersistenceAndSwitchBorrowerIsolation` (đổi borrower không lẫn dữ liệu): **PASSED**
- `testPhase04CatalogBrowseFilterDetailAndSelectAsGuestFixture` (sàn gói vay Phase 04): **PASSED**
- `Release` build (`-configuration Release -destination 'generic/platform=iOS Simulator'`): **`RELEASE_BUILD_EXIT=0`** (không chứa `LocalDemoBorrowers.debug.json`).
