# Báo cáo phiên Gemini Antigravity iOS — Màn hình FHS, kiểm thử luồng & hoàn thiện UI

- **Ngày giờ (GMT+7)**: 03/12/2026 17:50
- **Worktree**: `fintrust-worktree-gemini-ios`
- **Nhánh**: `feat/demo-gemini-ios`
- **Baseline đầu phiên**: Lưu thay đổi chưa commit của report trước (`030b1cf`) và đồng bộ bản P0 đã duyệt từ `develop` (`3448958`) qua merge commit `fec5a0a`.
- **Môi trường phát triển**: Xcode `26.6` (Build `17F113`), Swift `6.3.3` (Swift 6 language mode), iOS SDK `26.5`, Simulator runtime hiện có: `iOS 26.5 (26.5 - 23F77)`.

## 1. Công việc đã hoàn thành theo ưu tiên

### Ưu tiên 1 — Màn hình Sức khỏe tài chính (`GET /api/v1/borrower/assessment`)
- Bổ sung kiểu `BorrowerAssessment` (`fhs: Int?`, `mockInsight: String`, `recordedAt: String`) và `FhsTier` trong [FinTrustModels.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Models/FinTrustModels.swift).
- Bổ sung `requestOptional` (hỗ trợ chuẩn envelope `{"ok": true, "data": null}`) và cho phép inject `URLSession`/`baseURL` phục vụ test trong [DemoAPI.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/App/DemoAPI.swift).
- Cập nhật [AppState.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/App/AppState.swift) và [RootTabView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/App/RootTabView.swift): thêm tab **Sức khỏe** (`RootTab.fhs`), hàm `refreshAssessment()` gọi `GET /api/v1/borrower/assessment`, xử lý `UNAUTHENTICATED` khi hết phiên/reset demo, và dùng `NavigationPath` (`packagesPath`, `applicationsPath`) để reset đường điều hướng khi đổi tài khoản hoặc đăng xuất.
- Tạo màn hình [FinancialHealthView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/FHS/FinancialHealthView.swift) xử lý đầy đủ:
  - **Có điểm FHS** (ví dụ `Minh Anh Demo` — `720 / 1.000`, badge `Mức tốt (mẫu)`, thanh tiến độ, nhận xét mô phỏng, gợi ý xem gói vay phù hợp).
  - **Thiếu dữ liệu** (`fhs == nil` như `Khánh Linh Demo` hoặc `data == null`, hiển thị thẻ `Thiếu thông tin điểm FHS`, giữ nguyên nhãn `Dữ liệu giả lập` và nút `Xem gói vay công khai`).
  - **Lỗi kết nối / chưa chọn tài khoản** (trạng thái lỗi kèm nút `Thử lại`, trạng thái chưa đăng nhập điều hướng về tab `Tài khoản`).
- Cập nhật thẻ FHS trong [ApplicationDetailView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/ApplicationDetailView.swift) để hiển thị tóm tắt FHS hiện tại và nút mở tab `Sức khỏe`.

### Ưu tiên 2 — Kiểm tra luồng FHS → chọn gói → gửi → Hồ sơ của tôi, Liquid Glass, Dynamic Type & màn hình nhỏ
- Cải thiện bố cục Dynamic Type (`accessibilitySize`) và màn hình nhỏ trong [StateViews.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/DesignSystem/StateViews.swift), [PackageListView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Packages/PackageListView.swift), [PackageDetailView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Packages/PackageDetailView.swift), [MyApplicationsView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/MyApplicationsView.swift), [DemoAccountView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/DemoAccount/DemoAccountView.swift) và [ApplicationConfirmationView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Applications/ApplicationConfirmationView.swift).
- Bổ sung unit test cho FHS API/Preview trong [FinTrustTests.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrustTests/FinTrustTests.swift) (`8/8` test) và UI test tự động trong [FinTrustUITests.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrustUITests/FinTrustUITests.swift) (`2/2` test, hỗ trợ kiểm tra cả với API thật lẫn chế độ `--preview` và `-UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXL`).
- Đã kiểm tra trực tiếp luồng **Chọn tài khoản → Sức khỏe tài chính (720) → Chọn gói → Đăng ký → Xác nhận gửi → Hồ sơ của tôi → Đổi sang Khánh Linh Demo → Sức khỏe (Thiếu thông tin điểm FHS)** trên Simulator `iPhone 17 Pro (iOS 26.5)` nối API thật tại `http://127.0.0.1:4010/api/v1` (mã hồ sơ tạo thực tế qua API trong lần test: `app-d7ac2d08` ở lần test cuối, trước đó tạo thêm các hồ sơ kiểm thử tích hợp).

### Ưu tiên 3 — Kiểm thử fallback iOS 17–18
- **Trạng thái runtime**: Chạy `xcrun simctl list runtimes` xác nhận trên Mac hiện tại chỉ có `iOS 26.5 (26.5 - 23F77)`, **chưa có Simulator runtime iOS 17 hoặc iOS 18**.
- **Phần đã xác minh**: Project đặt `IPHONEOS_DEPLOYMENT_TARGET = 17.0`, toàn bộ API Liquid Glass (`glassEffect`, `GlassEffectContainer`, `.buttonStyle(.glassProminent)`, `.buttonStyle(.glass)`) được bọc trong `if #available(iOS 26.0, *)` với nhánh fallback SwiftUI native (`.regularMaterial` / `.thinMaterial` / nền đặc khi bật `accessibilityReduceTransparency`), và biên dịch thành công ở cả cấu hình `Debug` lẫn `Release`.
- **Phần chưa xác minh**: Chưa chạy thực tế giao diện fallback trên Simulator runtime iOS 17 hoặc iOS 18 (cần cài thêm runtime cũ trên máy để hoàn tất xác minh nhánh fallback ở mục 8).

## 2. File tạo mới / thay đổi

- `apps/ios/FinTrust.xcodeproj/project.pbxproj`, `xcshareddata/xcschemes/FinTrust.xcscheme` (thêm target `FinTrustUITests`)
- `apps/ios/FinTrust/App/AppState.swift`, `DemoAPI.swift`, `FinTrustApp.swift`, `RootTabView.swift`
- `apps/ios/FinTrust/Models/FinTrustModels.swift`, `PreviewFixtures.swift`
- `apps/ios/FinTrust/DesignSystem/StateViews.swift`
- `apps/ios/FinTrust/Features/FHS/FinancialHealthView.swift`
- `apps/ios/FinTrust/Features/DemoAccount/DemoAccountView.swift`
- `apps/ios/FinTrust/Features/Packages/PackageListView.swift`, `PackageDetailView.swift`
- `apps/ios/FinTrust/Features/Applications/ApplicationConfirmationView.swift`, `ApplicationDetailView.swift`, `MyApplicationsView.swift`
- `apps/ios/FinTrustTests/FinTrustTests.swift`
- `apps/ios/FinTrustUITests/FinTrustUITests.swift`
- `reports/gemini-ios/2026-12-03-1750-ios-fhs-ui-va-kiem-thu.md`

## 3. Kiểm tra đã thực hiện

| Hạng mục | Lệnh / Thiết bị | Kết quả |
|---|---|---|
| Kiểm tra API local đang chạy | `curl -s http://127.0.0.1:4010/api/v1/health` và `GET /api/v1/borrower/assessment` cho `user-borrower-1` & `user-borrower-2` | Đạt — `user-borrower-1` trả `fhs: 720`, `user-borrower-2` trả `fhs: null` |
| Unit test + UI test nối API thật (`iPhone 17 Pro`, iOS 26.5) | `TEST_RUNNER_FINTRUST_UI_LIVE_API=1 xcodebuild test -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -destination 'platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5' -derivedDataPath /tmp/fintrust-ios-deriveddata` | Đạt — `8/8` unit test trong `FinTrustTests` và `2/2` UI test trong `FinTrustUITests` pass (`** TEST SUCCEEDED **`). Ảnh chụp xác nhận Liquid Glass TabView, thanh CTA nổi, FHS có điểm, FHS thiếu dữ liệu và Dynamic Type `Accessibility XL` hiển thị rõ, không cắt chữ |
| Unit test + UI test trên màn hình nhỏ (`iPhone 17e`, iOS 26.5) | `xcodebuild test -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -destination 'platform=iOS Simulator,id=B01E4252-B7F0-4128-B2BF-D4D83B19EAC2' -parallel-testing-enabled NO -derivedDataPath /tmp/fintrust-ios-deriveddata` | Đạt — `8/8` unit test và `2/2` UI test pass (`** TEST SUCCEEDED **`). Ảnh chụp trên `iPhone 17e` (bao gồm `Accessibility XL`) không tràn ngang |
| Build cấu hình Release | `xcodebuild build -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -configuration Release -destination 'generic/platform=iOS Simulator' -derivedDataPath /tmp/fintrust-ios-deriveddata` | Đạt (`** BUILD SUCCEEDED **`) với deployment target `17.0` |
| Fallback runtime iOS 17 / 18 | `xcrun simctl list runtimes` | Chưa xác minh chạy thực tế do máy thiếu runtime iOS 17/18 |

---

## 4. Cách test bằng Xcode (UI đã hoàn thành)

### Chuẩn bị API local
1. Từ thư mục gốc repo (hoặc `fintrust-pr`), đảm bảo đã chạy `npm ci` và khởi động Mock API trên cổng `4010`:
   ```sh
   npm run dev:api
   ```
2. Kiểm tra API sẵn sàng:
   ```sh
   curl -s http://127.0.0.1:4010/api/v1/health
   ```

### Mở project, chọn scheme và chạy app trong Xcode
1. Mở project bằng lệnh `open apps/ios/FinTrust.xcodeproj` (hoặc mở trực tiếp file `apps/ios/FinTrust.xcodeproj` trong Xcode 26+).
2. Trên thanh chọn scheme ở góc trên:
   - **Scheme**: chọn **`FinTrust`**.
   - **Destination**: chọn **`iPhone 17 Pro (iOS 26.5)`** (hoặc **`iPhone 17e (iOS 26.5)`** để kiểm tra màn hình nhỏ).
3. Nhấn **Run (`⌘R`)** để chạy app kết nối trực tiếp tới `http://127.0.0.1:4010/api/v1/`.

### Các bước kiểm thử luồng chính trên Simulator
1. **Chọn tài khoản có điểm FHS (`Minh Anh Demo`)**:
   - Ở tab **Tài khoản**, nhấn **Chọn tài khoản này** ở thẻ `Minh Anh Demo`.
   - Chuyển sang tab **Sức khỏe**: kiểm tra hiển thị điểm **`720 / 1.000`**, badge `Mức tốt (mẫu)`, nhận xét mô phỏng và nhãn `Dữ liệu giả lập`.
2. **Chọn gói → Gửi hồ sơ → Hồ sơ của tôi**:
   - Nhấn **Chọn gói vay phù hợp** (hoặc chuyển sang tab **Gói vay**), chọn gói `Hải Đăng Linh Hoạt`.
   - Kiểm tra thanh thao tác nổi Liquid Glass ở đáy màn hình, nhấn **Đăng ký gói vay mẫu**.
   - Nhập số tiền/kỳ hạn trong giới hạn gói → nhấn **Xem lại và xác nhận** → nhấn **Xác nhận gửi hồ sơ**.
   - Quan sát trạng thái khóa nút khi đang gửi, sau đó nhận mã hồ sơ `app-...` từ API và nhấn **Xem trong Hồ sơ của tôi** để thấy hồ sơ vừa tạo kèm `termsSnapshot`.
3. **Kiểm tra FHS thiếu dữ liệu (`Khánh Linh Demo`)**:
   - Vào lại tab **Tài khoản**, chọn `Khánh Linh Demo`.
   - Mở tab **Sức khỏe**: kiểm tra màn hình hiển thị **`Thiếu thông tin điểm FHS`**, dòng `"Chưa có đánh giá mô phỏng cho tài khoản này."` và nút `Xem gói vay công khai`.
4. **Kiểm tra trạng thái lỗi kết nối**:
   - Tạm dừng tiến trình API (`npm run dev:api`), kéo để làm mới (pull-to-refresh) ở tab **Sức khỏe** hoặc **Gói vay**: xác nhận hiện thẻ lỗi tiếng Việt và nút **Thử lại**. Bật lại API rồi nhấn **Thử lại** để khôi phục.
5. **Kiểm tra Dynamic Type & VoiceOver**:
   - Trong Xcode **Environment Overrides** (hoặc Settings trên Simulator), tăng cỡ chữ lên `Accessibility Extra Large`: xác nhận thẻ FHS, thẻ gói vay và thanh CTA nổi xếp dọc dễ đọc, không cắt chữ.

### Chạy bộ test tự động (`FinTrustTests` & `FinTrustUITests`)
- Trong Xcode nhấn **`⌘U`** (hoặc chạy lệnh dưới đây trong Terminal):
  ```sh
  xcodebuild test \
    -project apps/ios/FinTrust.xcodeproj \
    -scheme FinTrust \
    -destination 'platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5'
  ```
- Mặc định `FinTrustUITests` chạy với tham số `--preview` (không phụ thuộc API ngoài); để chạy UI test nối thẳng API cổng `4010`, thêm `TEST_RUNNER_FINTRUST_UI_LIVE_API=1` trước `xcodebuild test`.
- **Lưu ý fallback iOS 17–18**: Nếu cài thêm Simulator runtime iOS 17 hoặc iOS 18 trong Xcode (`Settings → Components`), chọn runtime đó ở Destination và lặp lại các bước 1–5 để xác minh nhánh giao diện SwiftUI native fallback.
