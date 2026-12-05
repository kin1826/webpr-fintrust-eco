# FinTrust v0.2 · Phase 03 iOS — Kết quả kiểm thử Supabase Auth & Keychain thực tế

- **Thời điểm**: 2026-12-05 09:39 (+07)
- **Worktree**: `fintrust-worktree-gemini-ios`
- **Nhánh / HEAD**: `feat/demo-gemini-ios` @ `20f7601dadcda97838080e8b88d4d90ea60cf943` (chưa commit/push/deploy; bảo toàn diff cục bộ)
- **Contract**: `fintrust-v0.2-auth.1`
- **API v0.2 thực tế đã nối**: `http://127.0.0.1:4420/api/v2/` (PostgreSQL + Supabase Auth demo, project `nzvzkjerttdafymokdpu`, không dùng `--preview`)
- **Trạng thái**: **DONE cho phần Phase 03 iOS trên iOS 26.5 Simulator & Supabase thật** (ghi rõ hạn chế thiếu runtime iOS 17–18 trên máy).

---

## 1. Runtime Simulator đã kiểm thử (`xcrun simctl list runtimes`)

- Runtime cài sẵn duy nhất trên máy: **`iOS 26.5 (26.5 - 23F77) - com.apple.CoreSimulator.SimRuntime.iOS-26-5`**.
- Thiết bị Simulator chạy kiểm thử Supabase thật: **`iPhone 17 Pro` — `iOS 26.5 (23F77)`**.
- **Hạn chế fallback iOS 17–18**: Máy không có runtime iOS 17.x hoặc iOS 18.x nên chưa thực thi trực tiếp trên Simulator 17–18; đã xác minh biên dịch `IPHONEOS_DEPLOYMENT_TARGET = 17.0`, guard `if #available(iOS 26.0, *)`, và kiểm thử giao diện fallback Reduce Transparency trên `iOS 26.5`.

---

## 2. Kết quả kiểm thử trên API Supabase thật (`http://127.0.0.1:4420/api/v2/`, bỏ `--preview`)

### 2.1. Kiểm tra sẵn sàng Backend trước khi chạy Simulator
- `GET http://127.0.0.1:4420/api/v2/health` → `200 OK` (`{"ok":true,"data":{"status":"ok","mode":"postgres","contractVersion":"fintrust-v0.2-auth.1"}}`).
- `POST http://127.0.0.1:4420/api/v2/auth/register` (`{}`) → `422 VALIDATION` (xác nhận `mailer_autoconfirm=true` đã bật và Auth sẵn sàng, không còn `503`).

### 2.2. Kịch bản E2E UI Test thật trên `iPhone 17 Pro (iOS 26.5)` — **PASSED**
- **Test chạy**: `FinTrustUITests/FinTrustUITests/testLiveV02AuthLoginRegisterRelaunchKeychainLogoutAndSwitch` (truyền `TEST_RUNNER_FINTRUST_UI_LIVE_API=1`, `TEST_RUNNER_FINTRUST_API_BASE_URL=http://127.0.0.1:4420/api/v2/`, **không có `--preview`**; thông tin tài khoản thử nghiệm nạp động từ sổ cục bộ ngoài Git, không ghi mật khẩu hay email riêng vào mã nguồn/báo cáo).
- **Result bundle**: `/tmp/fintrust-v02-supabase-live.xcresult` — **`1 passed, 0 failed, 0 skipped`** (`XCODEBUILD_EXIT=0`):

| Bước | Kịch bản kiểm thử thực tế với Supabase & Keychain | Kết quả |
|---|---|---|
| 1 | **Đăng nhập borrower đã provision (`user-borrower-1`)** qua `POST /api/v2/auth/login` | **PASS** — đăng nhập thành công, hiển thị `Đăng xuất` và trạng thái `Đã lưu trong Keychain` (`v02-live-01-logged-in`). |
| 2 | **Đóng & mở lại app (`terminate` → `launch`) để kiểm Keychain** qua `GET /api/v2/auth/session` | **PASS** — tự khôi phục phiên từ Keychain mà không phải nhập lại mật khẩu (`v02-live-02-keychain-restored`). |
| 3 | **Đăng xuất (`POST /api/v2/auth/logout`) & mở lại app kiểm tra Keychain sạch** | **PASS** — về màn `Chưa đăng nhập tài khoản Borrower` và sau khi mở lại app vẫn ở trạng thái chưa đăng nhập (`v02-live-03-logged-out-persisted`). |
| 4 | **Đăng ký borrower mới (`+ios144657`, tên `Borrower iOS Live`)** qua `POST /api/v2/auth/register` (`201`) → `POST /api/v2/auth/login` (`200`), sau đó **đóng & mở lại app kiểm Keychain** | **PASS** — tạo hồ sơ + Auth user thật trên Supabase, tự đăng nhập, lưu Keychain (`v02-live-04-registered-borrower`), và mở lại app vẫn giữ đúng `Borrower iOS Live` (`v02-live-05-registered-keychain-restored`). |
| 5 | **Đổi tài khoản (`Đổi tài khoản (Đăng xuất & chọn mẫu)`)** sang borrower thứ hai (`user-borrower-2`) rồi đăng xuất sạch | **PASS** — thu hồi token cũ, xóa dữ liệu `Borrower iOS Live` khỏi màn hình/cache, đăng nhập thành công sang `user-borrower-2` với token mới trong Keychain (`v02-live-06-switched-account`), rồi đăng xuất về sạch. |

### 2.3. Hồi quy Unit Tests & Release Build
- **`FinTrustTests`** trên `iPhone 17 Pro (iOS 26.5)` (`/tmp/fintrust-v02-unit-final.xcresult`): **`17 passed, 0 failed, 0 skipped`** (gồm `KeychainSessionStore` thật trên Simulator & bộ mock contract `fintrust-v0.2-auth.1`).
- **Release build** (`xcodebuild build -project FinTrust.xcodeproj -scheme FinTrust -configuration Release -destination 'generic/platform=iOS Simulator'`): **`** BUILD SUCCEEDED **`**.

---

## 3. Cách mở Xcode và chạy lại với Supabase thật

1. Đảm bảo Backend v0.2 đang chạy tại `http://127.0.0.1:4420/api/v2/`.
2. Mở **`apps/ios/FinTrust.xcodeproj`** bằng Xcode → chọn scheme **`FinTrust`** (đã cài sẵn `FINTRUST_API_BASE_URL=http://127.0.0.1:4420/api/v2/` và tắt `--preview`) → chọn Simulator **`iPhone 17 Pro (iOS 26.5)`** → nhấn `Cmd+R`.
3. Đăng nhập bằng Gmail & mật khẩu FinTrust của tài khoản borrower đã provision (hoặc đăng ký mới với `+tag` của hộp thư kiểm soát), dừng và mở lại app để kiểm chứng khôi phục phiên từ Keychain, sau đó dùng **Đăng xuất** hoặc **Đổi tài khoản** để kiểm tra xóa phiên sạch.
