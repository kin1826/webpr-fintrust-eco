# Báo cáo iOS · Phase 07–08 — Luồng xuyên suốt từ tài khoản mới đến biên nhận giải ngân

- **Ngày/giờ**: 2026-12-06 02:19 (+07:00)
- **Worktree**: `fintrust-worktree-gemini-ios` (nhánh `feat/demo-gemini-ios`, giữ nguyên diff cũ; chỉ sửa `apps/ios/` và báo cáo này, không push/deploy)
- **Mốc đối chiếu nghiệm thu**: `develop` cục bộ tại `fintrust-pr`, HEAD `7e6b4cf` kèm diff chưa commit (API v0.2 + migrations + seed)
- **Phiên bản iOS đã chạy**: `iPhone 17 Pro — iOS 26.5 (build 23F77)`
- **Fallback iOS 17/18**: **Chưa chạy thực tế trên Simulator runtime iOS 17 hoặc iOS 18** vì máy chỉ cài duy nhất runtime `iOS 26.5 (23F77)`. Fallback iOS 17–18 hiện mới kiểm tĩnh qua `IPHONEOS_DEPLOYMENT_TARGET = 17.0`, guard `#available(iOS 26.0, *)` và biên dịch `-target arm64-apple-ios17.0-simulator`.

---

## 1. Dữ liệu giao dịch đã xác minh thực tế

- **Gói vay công bố**: Hải Đăng (`338324da-1140-5df7-90bb-cd6813217676`, phiên bản `8ff64106-220d-5552-a3fe-007319c0edda`)
- **Mã hồ sơ (`applicationId`)**: `9f81395b-cde4-44e0-a8ee-dad5baf1ee32`
- **Mã biên nhận (`reference`)**: `FT-MOCK-a257bccd-bacb-4a8f-bd33-99405ef97487`
- **Trạng thái cuối**: `DISBURSED` — hiển thị trên UI là **`Đã giải ngân mô phỏng`**
- **Số tiền đã giải ngân**: `20.000.000 ₫` (`20000000`)
- **Tài khoản nhận che số**: `****0001` (`payoutAccountId`: `a9531644-24bc-4224-b184-719c15bb58f3`)
- **Thời điểm xác nhận**: `2026-12-05T19:18:18.246Z`
- **Tổng đã giải ngân sau làm mới & mở lại app**: `20.000.000 ₫` (hiển thị dưới `Tổng đã giải ngân mô phỏng` trong tab `Hồ sơ`, chỉ cộng đúng một lần)

---

## 2. Lệnh chạy và kết quả

- **Môi trường tạm**: PostgreSQL 17.4 tạm + migrations `supabase/migrations/*.sql` + `supabase/seed.sql` + Auth giả lập + `fintrust-pr/services/api/src/v02-server.mjs` tại `http://127.0.0.1:4477/api/v2/` (`--preview` tắt), cùng endpoint trigger Admin & Ngân hàng xem PDF và duyệt (`APPROVE` → `AGREE`) trên đúng mã hồ sơ vừa nộp.
- **Lệnh `xcodebuild` đã chạy**:
  ```bash
  xcodebuild test \
    -project apps/ios/FinTrust.xcodeproj \
    -scheme FinTrust \
    -destination "platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5" \
    -only-testing:FinTrustUITests/FinTrustUITests/testLiveTempDBNewBorrowerOnboardingAndPayout \
    -resultBundlePath /tmp/ft-p07-08-tempdb.xcresult
  ```
- **Kết quả**: **`TEST SUCCEEDED`** (`XCODEBUILD_EXIT=0`, `Executed 1 test, with 0 failures (0 unexpected) in 150.621 seconds`).
- **Luồng đã đi đủ trong ca test**:
  1. Đăng ký tài khoản Borrower mới → lưu Keychain → đăng xuất → **đăng nhập** lại đúng tài khoản vừa đăng ký.
  2. CCCD giả lập: ca lỗi `ID-DEMO-RETRY` (`Cần thử lại`) → thử lại `ID-DEMO-001` (`Đã xác minh`).
  3. Đồng ý dùng dữ liệu (`DEMO-1`) → liên kết tài khoản ngân hàng demo (`Tài khoản chính`, `Đã đồng ý`, `Đã đồng bộ dữ liệu mô phỏng`).
  4. Xem điểm FHS mẫu do API trả về (`82`), đóng mở lại app xác nhận giữ trạng thái `Hoàn tất (3/3)` và FHS `82`.
  5. Chọn gói công bố Hải Đăng → đồng ý chia sẻ (`application-assessment-consent`) → nộp hồ sơ → lấy đúng mã hồ sơ (`9f81395b-cde4-44e0-a8ee-dad5baf1ee32`) → mở `Chi tiết hồ sơ`.
  6. Admin FinTrust & Ngân hàng Hải Đăng lần lượt xác nhận xem PDF và duyệt cùng mã hồ sơ (`APPROVE` → `AGREE`).
  7. Trên iOS bấm **Làm mới** → mở thẻ `Điều khoản vay mô phỏng` → **Chấp nhận điều khoản** → **Xác nhận**.
  8. Xác minh trên `Chi tiết hồ sơ`: **`Đã giải ngân mô phỏng`**, **`Biên nhận giải ngân mô phỏng`**, **`Mã biên nhận`** (`FT-MOCK-a257bccd-bacb-4a8f-bd33-99405ef97487`), **`Số tiền đã giải ngân`** (`20.000.000 ₫`) và **tài khoản nhận che số** (`****0001`).
  9. Bấm **Làm mới**, đóng và mở lại app, mở tab `Hồ sơ` xác nhận **`Tổng đã giải ngân mô phỏng`** là `20.000.000 ₫` (chỉ cộng một lần), sau đó đăng xuất sạch.

---

## 3. Các file đã sửa trong `apps/ios/`

- Đồng bộ phần Phase 07–08 từ `fintrust-pr` (`7e6b4cf` + diff chưa commit) vào `fintrust-worktree-gemini-ios` (giữ nguyên toàn bộ diff cũ và contract API):
  - [FinTrustModels.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Models/FinTrustModels.swift)
  - [AppState.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/App/AppState.swift)
  - [ApplicationConfirmationView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/ApplicationConfirmationView.swift)
  - [ApplicationDetailView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/ApplicationDetailView.swift)
  - [MyApplicationsView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/MyApplicationsView.swift)
- Bổ sung kiểm chứng đủ vòng đăng ký → đăng nhập, nhãn `Đã giải ngân mô phỏng`, mã biên nhận `FT-MOCK-...`, số tiền, tài khoản che số và đóng/mở lại app kiểm tổng tiền chỉ cộng một lần:
  - [FinTrustUITests.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrustUITests/FinTrustUITests.swift)

---

## 4. Phần chưa kiểm tra & Blocker

- **Chưa kiểm tra**:
  - Chạy thực tế trên Simulator runtime **iOS 17** và **iOS 18** (máy hiện chỉ có runtime `iOS 26.5 (23F77)`).
  - Các nhánh UI ngoại lệ của điều khoản (ngân hàng từ chối `BANK_DECLINED`, điều khoản hết hạn `TERMS_EXPIRED`) trên Simulator trong lượt này (đã được smoke ở Backend `smoke-phase07-v02-cases.mjs`, ca iOS lượt này tập trung chạy xuyên suốt đến biên nhận giải ngân).
- **Blocker**: Không có blocker từ API hoặc script test.
