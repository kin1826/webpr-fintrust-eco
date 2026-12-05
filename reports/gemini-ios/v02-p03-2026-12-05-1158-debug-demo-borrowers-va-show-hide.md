# Báo cáo iOS — Ô Borrower demo Debug cục bộ, Hiện/Ẩn mật khẩu & Kiểm tra Release (API 4421)

- **Ngày/giờ**: 2026-12-05 11:58 (+07:00)
- **Worktree**: `fintrust-worktree-gemini-ios` (nhánh `feat/demo-gemini-ios`, HEAD `20f7601`; giữ nguyên diff cục bộ, đối chiếu đồng bộ từ baseline `develop` `427d290`, không commit/push/stash/reset)
- **API thật đã kiểm thử**: `http://127.0.0.1:4421/api/v2/` (`GET /api/v2/health` → `200 OK`, `mode=postgres`, `contractVersion=fintrust-v0.2-auth.1`)
- **Simulator Runtime đã chạy**: `iPhone 17 Pro — iOS 26.5 (build 23F77)`
- **Giới hạn runtime fallback**: `xcrun simctl list runtimes` chỉ có `iOS 26.5 (26.5 - 23F77)`. **Không có** Simulator runtime iOS 17 hoặc iOS 18 trên máy này nên phần fallback iOS 17–18 chỉ xác minh bằng kiểm tra mã nguồn (`IPHONEOS_DEPLOYMENT_TARGET = 17.0`, `#available(iOS 26.0, *)` + `UITextField` chuẩn UIKit hỗ trợ iOS 17+) và biên dịch thành công; **không** chạy thực tế trên Simulator iOS 17–18.

---

## 1. Các thay đổi đã thực hiện (`apps/ios/`)

### A. Ô Borrower demo chỉ dành cho `Debug`, đọc từ cấu hình cục bộ
- [sync-debug-demo-borrowers.sh](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/Scripts/sync-debug-demo-borrowers.sh): Build phase `Sync Debug Demo Borrowers` trong [project.pbxproj](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust.xcodeproj/project.pbxproj):
  - Khi `CONFIGURATION != Debug` (ví dụ `Release`): thoát ngay ở guard inline (`exit 0`), giữ nguyên `ENABLE_USER_SCRIPT_SANDBOXING = YES` cho Release và không sao chép bất kỳ tệp tài khoản nào vào bundle.
  - Khi `CONFIGURATION == Debug`: đọc từ `apps/ios/LocalConfig/demo-borrowers.local.json` (bị ignore trong [apps/ios/.gitignore](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/.gitignore)) hoặc trích xuất đúng 3 tài khoản Borrower đã provision (`user-borrower-1`, `user-borrower-2`, `user-borrower-missing`) từ `FINTRUST_DEMO_ACCOUNTS_PATH` / `../fintrust-pr/docs/private/demo-accounts.md` vào `$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH/LocalDemoBorrowers.debug.json` (không ghi mật khẩu vào cây mã nguồn).
  - Cung cấp mẫu cấu hình rỗng không bí mật tại [demo-borrowers.example.json](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/LocalConfig/demo-borrowers.example.json).
- [LocalDemoBorrowerConfig.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/App/LocalDemoBorrowerConfig.swift):
  - Trong `#if DEBUG` với `--preview` tắt: nạp `FINTRUST_DEBUG_DEMO_BORROWERS_JSON` (nếu có) hoặc `LocalDemoBorrowers.debug.json` trong bundle. Nếu thiếu (hoặc bật `FINTRUST_DISABLE_DEBUG_DEMO_CONFIG=1`), trả về `.missing(...)` và **không bao giờ fallback sang alias fixture cũ** (`fintrust.demo.minhanh@gmail.com`, v.v.).
  - Trong `#else` (`Release`): luôn trả `.disabledInRelease`.
- [AppState.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/App/AppState.swift), [DemoAccountView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/DemoAccount/DemoAccountView.swift), [AuthAndProfileView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Onboarding/AuthAndProfileView.swift):
  - Bấm ô Borrower demo điền cả **Gmail và mật khẩu đã provision**, giữ mật khẩu ở chế độ **che** (`isPasswordRevealed = false`), không tự động submit để người dùng chủ động bấm **Đăng nhập Borrower**.
  - Khi thiếu cấu hình cục bộ ở chế độ API thật, hiển thị thông báo rõ ràng hướng dẫn người dùng **nhập tay** Gmail & mật khẩu.
  - Xóa ngay mật khẩu tạm (`pendingAuthPrefillPassword`) sau khi đăng nhập, đóng sheet, hoặc đăng xuất; không lưu mật khẩu vào Keychain.
- [FinTrust.xcscheme](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust.xcodeproj/xcshareddata/xcschemes/FinTrust.xcscheme) và [DemoAPI.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/App/DemoAPI.swift): cập nhật `FINTRUST_API_BASE_URL` mặc định sang `http://127.0.0.1:4421/api/v2/` với `--preview` tắt (`isEnabled = "NO"`).

### B. Nút Hiện/Ẩn mật khẩu ở mọi ô mật khẩu (giữ nguyên nội dung và focus)
- [AuthAndProfileView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Onboarding/AuthAndProfileView.swift) (`FinTrustPasswordField` + `FinTrustPasswordInputRepresentable`):
  - Áp dụng cho **tất cả** các ô mật khẩu trong ứng dụng:
    1. Đăng nhập: `Mật khẩu FinTrust` (`toggle-password-visibility`)
    2. Đăng ký: `Mật khẩu FinTrust` (`toggle-password-visibility`)
    3. Đăng ký: `Xác nhận mật khẩu FinTrust` (`toggle-confirm-password-visibility`, kèm kiểm tra khớp mật khẩu trong `V2AuthValidator.validateRegistration`)
  - Dùng một `UITextField` duy nhất đổi `isSecureTextEntry` tại chỗ, tắt `clearsOnInsertion` và khôi phục vùng chọn trong phiên nhập hiện tại để tránh lỗi UIKit xóa trắng ký tự khi bật lại chế độ che; giữ nguyên **cả văn bản đang gõ lẫn focus/bàn phím** theo cả hai chiều `Ẩn → Hiện` và `Hiện → Ẩn`.
  - Hỗ trợ Dynamic Type (`adjustsFontForContentSizeCategory = true`), vùng chạm tối thiểu `44×44pt`, và nhãn VoiceOver tiếng Việt (`Hiện/Ẩn Mật khẩu FinTrust`).
  - Giữ nguyên hiệu ứng Liquid Glass trên iOS 26+ và fallback SwiftUI native trên iOS 17–18.

### C. Loại bỏ hoàn toàn tài khoản demo khỏi bản `Release`
- [FinTrustApp.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/App/FinTrustApp.swift): khóa cờ `--preview` trong `#if DEBUG` (`Release` luôn `isPreview = false`).
- [PreviewFixtures.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Models/PreviewFixtures.swift), [DemoAccountView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/DemoAccount/DemoAccountView.swift), [AuthAndProfileView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Onboarding/AuthAndProfileView.swift): khóa toàn bộ fixture mẫu, ô Borrower demo và công cụ Preview trong `#if DEBUG`.

---

## 2. Kết quả kiểm thử thực tế trên Simulator & Audit bản Release

### A. Bộ Unit Test + UI Test đầy đủ (gồm API thật `4421`, `--preview` tắt)
- **Thiết bị / Runtime**: `iPhone 17 Pro — iOS 26.5 (23F77)`
- **Lệnh chạy**:
  ```bash
  TEST_RUNNER_FINTRUST_API_BASE_URL="http://127.0.0.1:4421/api/v2/" \
  TEST_RUNNER_FINTRUST_UI_LIVE_4421_DEMO_TILES="1" \
  xcodebuild test -project apps/ios/FinTrust.xcodeproj -scheme FinTrust \
    -destination 'platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5' \
    -only-testing:FinTrustTests \
    -only-testing:FinTrustUITests/FinTrustUITests/testPhase03AuthSampleTileEmailOnlyRegisterSwitchAndLogoutFixture \
    -only-testing:FinTrustUITests/FinTrustUITests/testFHSSelectPackageSubmitAndApplicationsFlow \
    -only-testing:FinTrustUITests/FinTrustUITests/testAccessibilityDynamicTypeOnFHSAndPackageDetail \
    -only-testing:FinTrustUITests/FinTrustUITests/testPreviewIdempotentRetryAndReduceTransparency \
    -only-testing:FinTrustUITests/FinTrustUITests/testFullOnboardingKYCBankLinkAndDisbursementLifecycle \
    -only-testing:FinTrustUITests/FinTrustUITests/testPasswordShowHidePreservesTextAndFocusOnLoginRegisterAndConfirm \
    -only-testing:FinTrustUITests/FinTrustUITests/testMissingLocalDemoConfigShowsManualPromptWithoutStaleAlias \
    -only-testing:FinTrustUITests/FinTrustUITests/testLiveV02DebugBorrower1LogoutBorrower2On4421
  ```
- **Kết quả**: **28/28 PASSED** (`failedTests: 0`, `skippedTests: 0`) — 20/20 `FinTrustTests` + 8/8 `FinTrustUITests`.
- **Kiểm chứng lại riêng bài test live 4421 sau chỉnh guard `project.pbxproj`**: **1/1 PASSED** (`testLiveV02DebugBorrower1LogoutBorrower2On4421`).

### B. Chi tiết kịch bản API thật (`http://127.0.0.1:4421/api/v2/`, `--preview` tắt)
1. **Khởi động không dùng `--preview`**: hiển thị mục `Tài khoản Borrower demo (Debug cục bộ)` lấy từ cấu hình cục bộ; không có alias fixture cũ (`fintrust.demo.minhanh@gmail.com`).
2. **Bấm Borrower 1 (`sample-tile-user-borrower-1`)**: mở sheet `Đăng nhập Borrower` (không tự submit), điền sẵn Gmail đã provision và mật khẩu ở trạng thái **che** (`SecureTextField` có giá trị che, không lộ `TextField`).
3. **Bấm `Đăng nhập Borrower`**: đăng nhập thật thành công vào `Minh Anh Demo`, khớp Gmail của Borrower 1, hiển thị `Đã lưu trong Keychain`.
4. **Bấm `Đăng xuất`**: gọi `POST /api/v2/auth/logout`, xóa phiên & Keychain, quay về trạng thái `Chưa đăng nhập tài khoản Borrower`.
5. **Bấm Borrower 2 (`sample-tile-user-borrower-2`)**: mở sheet `Đăng nhập Borrower` (không tự submit), điền sẵn Gmail khác của Borrower 2 và mật khẩu ở trạng thái **che**.
6. **Bấm `Đăng nhập Borrower`**: đăng nhập thật thành công vào `Khánh Linh Demo`, khớp Gmail của Borrower 2, `Đã lưu trong Keychain`; ô Borrower 1 được bật lại (xác nhận phiên cũ đã bị xóa hoàn toàn), ô Borrower 2 chuyển sang `Đang sử dụng tài khoản này`.
7. **Đăng xuất cuối phiên + khởi động lại app (`terminate` → `launch`)**: giữ nguyên trạng thái `Chưa đăng nhập tài khoản Borrower`.

### C. Kiểm chứng nút Hiện/Ẩn & thiếu cấu hình cục bộ
- `testPasswordShowHidePreservesTextAndFocusOnLoginRegisterAndConfirm`: **PASSED** — xác nhận gõ `"FinTrustPass"` → bấm `Hiện` → gõ tiếp `"1234"` không cần chạm lại ô → `"FinTrustPass1234"` → bấm `Ẩn` → gõ tiếp `"56"` không cần chạm lại ô → bấm `Hiện` → `"FinTrustPass123456"`; kiểm tra tương tự cho cả **Mật khẩu FinTrust** và **Xác nhận mật khẩu FinTrust** ở tab `Đăng ký mới`, kèm lỗi `"Mật khẩu xác nhận không khớp."`.
- `testMissingLocalDemoConfigShowsManualPromptWithoutStaleAlias`: **PASSED** — khi tắt cấu hình demo (`FINTRUST_DISABLE_DEBUG_DEMO_CONFIG=1`, `--preview` tắt), ứng dụng báo rõ `Chưa có cấu hình Borrower demo cục bộ` để nhập tay, không hiển thị ô mẫu và không điền alias fixture cũ.

### D. Kiểm tra bản `Release` không chứa tài khoản demo
- **Lệnh build**:
  ```bash
  xcodebuild build -project apps/ios/FinTrust.xcodeproj -scheme FinTrust \
    -configuration Release -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath /tmp/ft-release-dd
  ```
- **Kết quả**: `RELEASE_BUILD_EXIT=0` (thành công).
- **Nội dung bundle `Release-iphonesimulator/FinTrust.app`**: chỉ gồm `['Assets.car', 'FinTrust', 'Info.plist', 'PkgInfo', '_CodeSignature']` — **không có** `LocalDemoBorrowers.debug.json`.
- **Quét chuỗi binary (`strings FinTrust.app/FinTrust`)**:
  - Đối chiếu toàn bộ 10 tài khoản đã provision trong `demo-accounts.md`: **`EMAIL_HITS = 0`**, **`PASSWORD_HITS = 0`**.
  - Các chuỗi demo/fixture (`LocalDemoBorrowers`, `demo-borrowers`, `Minh Anh Demo`, `Khánh Linh Demo`, `sample-tile-`, `Tài khoản Borrower demo`, `FINTRUST_DEBUG_DEMO_BORROWERS_JSON`, `fintrust.demo.minhanh@gmail.com`): **0 kết quả**.
  - Chuỗi `@gmail.com` duy nhất còn trong binary chỉ là placeholder `tenban@gmail.com` và nhãn kiểm tra định dạng `Gmail (@gmail.com)`.

---

## 3. Hướng dẫn mở và kiểm thử lại trong Xcode

1. Đảm bảo API cục bộ v0.2 đang chạy tại `http://127.0.0.1:4421/api/v2/` (`curl http://127.0.0.1:4421/api/v2/health`).
2. Đảm bảo có cấu hình demo cục bộ:
   - Mặc định build phase `Debug` tự đọc `../fintrust-pr/docs/private/demo-accounts.md`, **hoặc**
   - Sao chép [demo-borrowers.example.json](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/LocalConfig/demo-borrowers.example.json) thành `apps/ios/LocalConfig/demo-borrowers.local.json` (file này đã được `.gitignore`).
3. Mở project [FinTrust.xcodeproj](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust.xcodeproj) trong Xcode.
4. Chọn scheme **`FinTrust`** và Simulator **`iPhone 17 Pro (iOS 26.5)`**.
5. Vào **Product → Scheme → Edit Scheme → Run**:
   - **Build Configuration**: `Debug`
   - **Arguments Passed On Launch**: đảm bảo `--preview` đang **tắt (bỏ tick)**
   - **Environment Variables**: `FINTRUST_API_BASE_URL = http://127.0.0.1:4421/api/v2/` (đang bật sẵn)
6. Nhấn **⌘R** để chạy:
   - Kiểm tra mục **Tài khoản Borrower demo (Debug cục bộ)** → bấm **Borrower 1** (`Minh Anh Demo`) → xác nhận Gmail & mật khẩu đã điền sẵn và mật khẩu đang được che → bấm **Hiện/Ẩn** để kiểm tra giữ nội dung/focus → bấm **Đăng nhập Borrower** → xác nhận đúng `Minh Anh Demo` + `Đã lưu trong Keychain`.
   - Bấm **Đăng xuất** → bấm **Borrower 2** (`Khánh Linh Demo`) → bấm **Đăng nhập Borrower** → xác nhận đúng `Khánh Linh Demo` và phiên cũ đã xóa.
   - Mở **Đăng ký Borrower mới** → kiểm tra nút **Hiện/Ẩn** ở cả ô `Mật khẩu FinTrust` và `Xác nhận mật khẩu FinTrust`.
7. Để kiểm tra trạng thái **thiếu cấu hình demo** trên API thật: thêm biến môi trường `FINTRUST_DISABLE_DEBUG_DEMO_CONFIG = 1` trong Scheme Run → nhấn **⌘R** → xác nhận thông báo nhập tay và không điền alias cũ.
8. Để kiểm tra **Release**: đổi **Build Configuration** sang `Release` (hoặc chạy lệnh `xcodebuild build ... -configuration Release`) → xác nhận ứng dụng không hiển thị mục Borrower demo và bundle không chứa `LocalDemoBorrowers.debug.json`.
