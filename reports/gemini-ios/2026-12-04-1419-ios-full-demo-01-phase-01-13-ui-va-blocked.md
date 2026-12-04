# Báo cáo phiên Antigravity iOS — Run `fintrust-full-demo-01` (Phase 01–13 độc lập & `BLOCKED` chờ BE)

- **Ngày giờ (GMT+7)**: 04/12/2026 14:19
- **Run ID**: `fintrust-full-demo-01`
- **Worktree**: `fintrust-worktree-gemini-ios`
- **Nhánh & HEAD hiện tại**: `feat/demo-gemini-ios` @ `5ccfd53`
- **Baseline mục tiêu (`develop`)**: `c76c815` (`feat(ios): improve accessibility and verify P1 demo flow`)
- **Trạng thái đồng bộ Git**: **Chưa đồng bộ tự động vì an toàn** — giữ nguyên nhánh, `HEAD` và diff cục bộ đang có từ lượt trước (`Formatters.swift`, `GlassComponents.swift`, `FinancialHealthView.swift`, `PackageDetailView.swift`, `PackageListView.swift`, `FinTrustTests.swift`, `FinTrustUITests.swift` và báo cáo `2026-12-04-1101-ios-moc-c-accessibility-va-hoi-quy.md`). Vì các tệp đó đã có sửa đổi trong `5ccfd53..c76c815`, không chạy merge/stash/reset để tránh ghi đè diff cục bộ.
- **Trạng thái điều phối hiện tại**: **`BLOCKED` → `WAITING`** (chờ các checkpoint `BE-01`, `BE-04`, `BE-05`, `BE-06`, `BE-07`, `BE-08`, `BE-09`, `BE-10`, `BE-11`, `BE-12` từ Codex Backend và watcher đánh thức).

## 1. Phần UI & Fixture độc lập đã triển khai (Phase 01–13)

1. **Phase 01–05 — Onboarding, Đăng ký/Đăng nhập, Trang chủ & Xem gói trước**:
   - Người vay có thể mở tab **Gói vay**, xem chi tiết gói, điều kiện và ước tính khoản trả **trước khi** đăng nhập, xác minh danh tính hoặc liên kết ngân hàng.
   - Bổ sung [AuthAndProfileView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Onboarding/AuthAndProfileView.swift) (`DemoAuthSheet` đăng ký/đăng nhập `.invalid` với `.textContentType(.oneTimeCode)` để không kích hoạt lưu mật khẩu Keychain hệ thống, và `PersonalProfileView` cập nhật hồ sơ cá nhân mẫu) gắn vào [DemoAccountView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/DemoAccount/DemoAccountView.swift).
2. **Phase 06 — Hồ sơ cá nhân & Xác minh căn cước giả lập**:
   - Tạo [KycVerificationView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Onboarding/KycVerificationView.swift) hỗ trợ trạng thái `UNVERIFIED → VERIFIED` (`ID-DEMO-001`) và nhánh `RETRY_REQUIRED` (`ID-RETRY-001`), tách biệt trạng thái đăng nhập và trạng thái xác minh, chỉ lưu kết quả/mã tham chiếu/mốc thời gian mẫu.
3. **Phase 07 — Đồng ý chia sẻ dữ liệu, Liên kết ngân hàng demo & Tài khoản chính**:
   - Tạo [BankLinkView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Onboarding/BankLinkView.swift) hiển thị phạm vi/mục đích chia sẻ dữ liệu, checkbox đồng ý, câu hướng dẫn chọn tài khoản thu nhập chính (*“Hãy chọn tài khoản chính mà bạn thường nhận thu nhập qua. Nếu lịch sử giao dịch đầy đủ hơn, kết quả đánh giá có thể thuận lợi hơn.”*), chú thích chọn tài khoản chính không tự cộng điểm FHS, hiển thị `Số dư demo`, và hỗ trợ mô phỏng lỗi/ngắt kết nối (`DISCONNECTED`) + thử lại.
4. **Phase 08–09 — Điểm tổng FHS & Chặn nộp khi thiếu điều kiện**:
   - [FinancialHealthView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/FHS/FinancialHealthView.swift) **chỉ hiển thị điểm tổng** (0–1000) và trạng thái sẵn sàng dữ liệu, không hiển thị điểm thành phần.
   - [PackageDetailView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Packages/PackageDetailView.swift) (`SubmissionPrerequisiteSheet`) chặn nộp hồ sơ nếu chưa đăng nhập / chưa `VERIFIED` / chưa `LINKED` và điều hướng 1 chạm tới các bước còn thiếu. [ApplicationFormView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/ApplicationFormView.swift) và [ApplicationConfirmationView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/ApplicationConfirmationView.swift) hiển thị tài khoản nhận giải ngân sẽ khóa và giữ ổn định `requestId`.
5. **Phase 10–13 — Vòng đời hồ sơ, Admin FinTrust & Giải ngân ngân hàng mô phỏng**:
   - Mở rộng [FinTrustModels.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Models/FinTrustModels.swift), [StatusBadge.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/DesignSystem/StatusBadge.swift), [PreviewFixtures.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Models/PreviewFixtures.swift), [AppState.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/App/AppState.swift), [MyApplicationsView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/MyApplicationsView.swift) và [ApplicationDetailView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/ApplicationDetailView.swift).
   - Hiển thị đầy đủ trạng thái: `ANALYZING`, `WAITING_FINTRUST_ADMIN`, `NEEDS_MORE_INFO`, `FINTRUST_DECLINED`, `FINTRUST_APPROVED` + `PENDING_BANK_CONFIRMATION` / `BANK_DECLINED` / `DISBURSED`.
   - Khi `BANK_DECLINED`: giữ nguyên quyết định duyệt của Admin FinTrust, hiển thị lý do ngân hàng từ chối, **không tạo biên nhận** và **không thay đổi số dư demo**.
   - Khi `DISBURSED`: hiển thị **Biên nhận giải ngân mô phỏng** (`DISB-SIM-*`, `LEDGER-SIM-*`) và **chỉ khi giải ngân thành công mới cộng đúng một lần vào số dư demo** của đúng tài khoản nhận đã khóa.

## 2. Kết quả kiểm thử & Simulator runtime

| Hạng mục kiểm tra | Môi trường / Lệnh | Kết quả |
|---|---|---|
| Kiểm tra runtime cài đặt | `xcrun simctl list runtimes` | Chỉ có **`iOS 26.5 (26.5 - 23F77)`**. Thiếu runtime iOS 17/18 nên nhánh fallback chưa chạy thật trên runtime cũ (đã biên dịch với `IPHONEOS_DEPLOYMENT_TARGET = 17.0` cả Debug & Release) |
| Unit + UI Test độc lập (Fixture Preview, Full Onboarding → Gate → KYC → Bank Link → Disbursed Receipt, Dynamic Type AX XL, Reduce Transparency) | `xcodebuild test -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -destination 'platform=iOS Simulator,id=BA43C7A5-3D49-4D8E-AAC3-D6F7781C0CD7' -parallel-testing-enabled NO` (`iPhone 17 Pro`, `iOS 26.5`) | **Đạt** — `11/11` unit test ([FinTrustTests.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrustTests/FinTrustTests.swift)) và `4/4` UI test ([FinTrustUITests.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrustUITests/FinTrustUITests.swift)) pass (`** TEST SUCCEEDED **`) |
| Build Release | `xcodebuild build -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -configuration Release -destination 'generic/platform=iOS Simulator'` | **Đạt** (`** BUILD SUCCEEDED **`) |
| Hồi quy nối API local hiện có (`127.0.0.1:4010`, contract P0/P1) | `TEST_RUNNER_FINTRUST_UI_LIVE_API=1 xcodebuild test -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -destination 'platform=iOS Simulator,id=BA43C7A5-3D49-4D8E-AAC3-D6F7781C0CD7' -parallel-testing-enabled NO` (`iPhone 17 Pro`, `iOS 26.5`) | **Đạt** — `11/11` unit test và `4/4` UI test pass. Tạo hồ sơ thật qua API: **`app-0faf695a`** (`Hải Đăng Linh Hoạt`, `20.000.000 ₫`, `12 tháng`, `SUBMITTED`, đã xác nhận lại bằng `GET /api/v1/borrower/applications/app-0faf695a`) |

## 3. Phần bị chặn (`BLOCKED`) & điều kiện tiếp tục

- **Sự kiện đã ghi**:
  - `fintrust-full-demo-01-ios-ack-v1.json` (`ACK`)
  - `fintrust-full-demo-01-ios-blocked-v1.json` (`BLOCKED`, `requires: ["BE-01", "BE-04", "BE-05", "BE-06", "BE-07", "BE-08", "BE-09", "BE-10", "BE-11", "BE-12"]`)
- **Lý do bị chặn**:
  - OpenAPI ở baseline hiện tại mới có các endpoint P0/P1 (`/demo/*`, `/public/*`, `/borrower/assessment`, `/borrower/applications`). Các API mới của kịch bản đầy đủ (`BE-01` auth local, `BE-05` hồ sơ cá nhân + KYC demo, `BE-06` consent + bank link + số dư demo, `BE-07` điểm tổng theo dữ liệu liên kết, `BE-08` chặn nộp & khóa tài khoản nhận, `BE-09..BE-12` AI analyzing, Admin FinTrust decision & Bank disbursement/ledger) chưa có checkpoint `READY` từ Codex Backend.
  - Chưa có Simulator runtime iOS 17–18 trên máy để chạy thử nhánh fallback trực tiếp.
- **Bước tiếp theo khi watcher đánh thức**:
  - Đọc `READY` checkpoint của Codex trong `../fintrust-coordination/events/`, gửi `ACK`, đối chiếu OpenAPI/DTO rồi nối `DemoAPI` + `AppState` vào các endpoint thật và chạy Phase 14–15 đối chiếu mã hồ sơ với Web.

## 4. Cách mở Xcode và thử lại

1. Mở [FinTrust.xcodeproj](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust.xcodeproj/project.pbxproj) bằng Xcode (`open apps/ios/FinTrust.xcodeproj`), chọn scheme **`FinTrust`**.
2. Để thử đầy đủ luồng UI Phase 01–13 bằng fixture preview độc lập, thêm launch argument `--preview` trong **Edit Scheme → Run → Arguments** (hoặc chạy bộ test `⌘U`).
3. Để chạy hồi quy nối API local cổng `4010`, bỏ `--preview` (mặc định của app) và chạy `⌘R` trong khi `npm run dev:api` đang hoạt động.

