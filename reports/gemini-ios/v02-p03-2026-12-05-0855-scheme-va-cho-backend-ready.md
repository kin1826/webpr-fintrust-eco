# FinTrust v0.2 · Phase 03 iOS — Chuẩn bị Scheme nối API 4420 & Kiểm thử chờ Backend READY

- **Thời điểm**: 2026-12-05 08:55 (+07)
- **Worktree**: `fintrust-worktree-gemini-ios`
- **Nhánh / HEAD**: `feat/demo-gemini-ios` @ `20f7601dadcda97838080e8b88d4d90ea60cf943` (chưa commit/push/deploy)
- **Contract**: `fintrust-v0.2-auth.1` (`http://127.0.0.1:4420/api/v2/`)
- **Trạng thái**: **Scheme & bộ test không `--preview` đã sẵn sàng và kết nối thành công tới API dùng chung `http://127.0.0.1:4420/api/v2/`. BLOCKED ở 5 bước Auth thật (đăng nhập / đăng ký / mở lại app kiểm Keychain / đăng xuất / đổi tài khoản)** vì Backend đang trả `503 TEMPORARILY_UNAVAILABLE` do `mailer_autoconfirm=false` trên Supabase demo (theo `../fintrust-worktree-codex/reports/codex/v02-p03-supabase-apply-2026-12-05.md`).

---

## 1. Cấu hình Scheme & Mã nguồn đã cập nhật

1. **`apps/ios/FinTrust.xcodeproj/xcshareddata/xcschemes/FinTrust.xcscheme`**:
   - Đặt biến môi trường trong `LaunchAction`: `FINTRUST_API_BASE_URL = http://127.0.0.1:4420/api/v2/` (`isEnabled = "YES"`).
   - Đặt tham số `--preview` ở trạng thái tắt mặc định (`isEnabled = "NO"`), để mở Xcode nhấn `Cmd+R` là nối thẳng API v0.2 dùng chung (vẫn bật lại dễ dàng khi muốn chạy offline fixture).
   - Không lưu bất kỳ mật khẩu, token hay Gmail cá nhân nào trong scheme.
2. **`apps/ios/FinTrust/App/DemoAPI.swift`**:
   - Đồng bộ fallback mặc định của `DemoAPI.defaultBaseURL()` sang `http://127.0.0.1:4420/api/v2/` (vẫn ưu tiên biến môi trường `FINTRUST_API_BASE_URL`).
3. **`apps/ios/FinTrustUITests/FinTrustUITests.swift`**:
   - Bổ sung `testLiveV02ConnectivityNoPreviewSmoke()`: chạy app **không có `--preview`** nối trực tiếp tới `http://127.0.0.1:4420/api/v2/` để kiểm kết nối localhost/ATS và xác nhận app hiển thị đúng phản hồi `503` từ backend.
   - Bổ sung `testLiveV02AuthLoginRegisterRelaunchKeychainLogoutAndSwitch()`: tự động chạy đủ 5 kịch bản (đăng nhập borrower → tắt/mở lại app kiểm tra Keychain qua `GET /api/v2/auth/session` → đăng xuất & mở lại kiểm tra Keychain sạch → đăng ký borrower mới & mở lại kiểm tra Keychain → đổi tài khoản) ngay khi Backend báo `READY` (nhận email/password thử nghiệm qua biến môi trường runner cục bộ, không nhúng vào code).

---

## 2. Trạng thái API Backend 4420 (đo trực tiếp lúc 08:51)

- `GET http://127.0.0.1:4420/api/v2/health` (PID `16118`, `v02-server.mjs`):
  - HTTP `200`: `{"ok":true,"data":{"status":"ok","mode":"postgres","contractVersion":"fintrust-v0.2-auth.1"}}`
- `POST http://127.0.0.1:4420/api/v2/auth/register` (`{}`):
  - HTTP `503 Service Unavailable`: `{"ok":false,"error":{"code":"TEMPORARILY_UNAVAILABLE","message":"Cấu hình đăng ký Supabase Auth demo chưa sẵn sàng."}}`

---

## 3. Phiên bản Simulator & Kết quả Build / Test

### 3.1. Phiên bản Simulator đã kiểm tra (`xcrun simctl list runtimes`)
- Runtime duy nhất cài trên máy: **`iOS 26.5 (26.5 - 23F77) - com.apple.CoreSimulator.SimRuntime.iOS-26-5`**.
- Thiết bị Simulator đã chạy đợt này: **`iPhone 17 Pro` — `iOS 26.5 (23F77)`**.
- **Giới hạn iOS 17–18**: Máy chưa cài runtime Simulator iOS 17.x hoặc iOS 18.x, nên chưa chạy thực thi trên Simulator 17–18 (chỉ xác minh biên dịch `IPHONEOS_DEPLOYMENT_TARGET = 17.0` + availability guard `if #available(iOS 26.0, *)`).

### 3.2. Unit Tests + Live Connectivity Smoke (không `--preview`) + Phase 03 Fixture UI Test
- **Lệnh**:
  ```bash
  cd apps/ios && \
    TEST_RUNNER_FINTRUST_UI_LIVE_CONNECTIVITY_CHECK=1 \
    TEST_RUNNER_FINTRUST_API_BASE_URL=http://127.0.0.1:4420/api/v2/ \
    xcodebuild test -project FinTrust.xcodeproj -scheme FinTrust \
    -destination 'platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5' \
    -only-testing:FinTrustTests \
    -only-testing:FinTrustUITests/FinTrustUITests/testLiveV02ConnectivityNoPreviewSmoke \
    -only-testing:FinTrustUITests/FinTrustUITests/testPhase03AuthSampleTileEmailOnlyRegisterSwitchAndLogoutFixture \
    -resultBundlePath /tmp/fintrust-v02-live-smoke.xcresult
  ```
- **Kết quả**: **`** TEST SUCCEEDED **`** — **`19 passed, 0 failed, 0 skipped`**:
  - `FinTrustTests` (**17/17 pass**): bao gồm `keychainSessionStoreSavesRestoresAndDeletesTokenOnly` (Keychain thật trên Simulator), `v02RegisterBorrowerLoginSessionAndLogoutContract`, `v02AuthRejectsNonBorrowerClears401AndWipesCachesOnSwitchUser`, `v02ErrorEnvelopeDecodesAllContractErrorCodes`.
  - `testLiveV02ConnectivityNoPreviewSmoke` (**PASS**): chạy app **không `--preview`**, gọi thật `POST http://127.0.0.1:4420/api/v2/auth/register` và hiển thị chính xác thông báo `503` từ backend trên giao diện.
  - `testPhase03AuthSampleTileEmailOnlyRegisterSwitchAndLogoutFixture` (**PASS**).

### 3.3. Release Build
- **Lệnh**:
  ```bash
  cd apps/ios && xcodebuild build -project FinTrust.xcodeproj -scheme FinTrust \
    -configuration Release -destination 'generic/platform=iOS Simulator'
  ```
- **Kết quả**: **`** BUILD SUCCEEDED **`**.

---

## 4. Lệnh chạy ngay khi Backend báo `READY`

Khi Supabase đã tắt Confirm Email và tài khoản thử nghiệm được cấp/sẵn sàng trên `http://127.0.0.1:4420/api/v2/`:

1. **Chạy tự động đủ 5 bước (đăng nhập, mở lại app kiểm Keychain, đăng xuất, đăng ký borrower mới + kiểm Keychain, đổi tài khoản)**:
   ```bash
   cd apps/ios && \
     TEST_RUNNER_FINTRUST_UI_LIVE_API=1 \
     TEST_RUNNER_FINTRUST_API_BASE_URL=http://127.0.0.1:4420/api/v2/ \
     TEST_RUNNER_FINTRUST_TEST_EMAIL="<borrower-gmail>" \
     TEST_RUNNER_FINTRUST_TEST_PASSWORD="<fintrust-password-12+>" \
     TEST_RUNNER_FINTRUST_TEST_REGISTER_EMAIL="<new-borrower-gmail>" \
     TEST_RUNNER_FINTRUST_TEST_REGISTER_PASSWORD="<new-fintrust-password-12+>" \
     xcodebuild test -project FinTrust.xcodeproj -scheme FinTrust \
     -destination 'platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5' \
     -only-testing:FinTrustUITests/FinTrustUITests/testLiveV02AuthLoginRegisterRelaunchKeychainLogoutAndSwitch
   ```
2. **Hoặc chạy thủ công bằng Xcode**: mở `apps/ios/FinTrust.xcodeproj` → chọn scheme **`FinTrust`** (đã cấu hình sẵn `FINTRUST_API_BASE_URL=http://127.0.0.1:4420/api/v2/` và tắt `--preview`) → chọn **`iPhone 17 Pro (iOS 26.5)`** → `Cmd+R`.
