# Báo cáo kiểm thử Mốc C iOS — Accessibility, Fallback & Hồi quy luồng FHS → Gửi hồ sơ

- **Ngày giờ (GMT+7)**: 04/12/2026 11:01
- **Worktree**: `fintrust-worktree-gemini-ios`
- **Nhánh & HEAD giữ nguyên**: `feat/demo-gemini-ios` @ `5ccfd53` (`5ccfd53edd4b11d2c7ce906b07b21240094cb3ba`)
- **Đối chiếu baseline `develop`**: `d40457c` (`feat: integrate FinTrust iOS-to-lender review flow`)
- **Trạng thái Git**: Chưa commit/push/merge (giữ diff cục bộ trong `apps/ios/` và `reports/gemini-ios/` để Leader review).
- **Môi trường phát triển**: Xcode `26.6` (Build `17F113`), `IPHONEOS_DEPLOYMENT_TARGET = 17.0`, project `apps/ios/FinTrust.xcodeproj`, scheme `FinTrust`.

## 1. Đối chiếu baseline & Trạng thái runtime

### Đối chiếu `feat/demo-gemini-ios` (`5ccfd53`) vs `develop` (`d40457c`)
- Giữ nguyên nhánh `feat/demo-gemini-ios` và `HEAD` tại `5ccfd53` theo yêu cầu lần chạy thử (không chạy `git switch --detach`).
- Đối chiếu `git diff 5ccfd53..d40457c -- apps/ios/` và `packages/contracts/openapi.yaml`:
  - Schema `BorrowerAssessment`, `PublicPackage`, `BorrowerApplication` và hợp đồng `GET /api/v1/borrower/assessment`, `GET /api/v1/public/packages`, `POST /api/v1/borrower/applications`, `GET /api/v1/borrower/applications` trên `5ccfd53` tương thích 100% với `d40457c`.
  - Phần khác biệt ở `d40457c` thuộc về Backend/Web P1 (`e4a72cd`, `5593727`) và đoạn in `FINTRUST_LIVE_APPLICATION_ID` trong `FinTrustUITests.swift` (đã đồng bộ tương thích trong diff cục bộ).

### Kiểm tra Simulator runtime (`xcrun simctl list runtimes`)
- Runtime duy nhất được cài trên máy hiện tại: **`iOS 26.5 (26.5 - 23F77)`** (`com.apple.CoreSimulator.SimRuntime.iOS-26-5`).
- **Phần bị chặn**: **Chưa có Simulator runtime iOS 17 hoặc iOS 18** trên máy, nên **chưa thể chạy kiểm thử thực tế giao diện fallback trên runtime iOS 17–18**.
- Nhánh `#available(iOS 26.0, *)` (Liquid Glass) và nhánh fallback SwiftUI native cho iOS 17–18 được giữ nguyên kiến trúc và biên dịch thành công ở cả Debug lẫn Release với `IPHONEOS_DEPLOYMENT_TARGET = 17.0`.

## 2. Cải thiện cục bộ trong `apps/ios/` (Diff chờ Leader review)

- [GlassComponents.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/DesignSystem/GlassComponents.swift):
  - Bổ sung kiểm tra `@Environment(\.accessibilityReduceTransparency)` cho cả `FinTrustFloatingBar` và `FinTrustFilterChip` (`!reduceTransparency` khi dùng Liquid Glass) để khi bật **Reduce Transparency**, thanh thao tác nổi và chip lọc chuyển sang nền đặc `BrandColors.surface` có viền `1pt` tương phản cao.
  - Ẩn icon trang trí khỏi VoiceOver (`.accessibilityHidden(true)`) trên `FinTrustFilterChip`, `FinTrustPrimaryButton`, `FinTrustSecondaryButton`; thêm `.accessibilityValue("Đang xử lý")` khi `isLoading == true`.
- [FinancialHealthView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/FHS/FinancialHealthView.swift):
  - Ẩn hàng nhãn mốc trang trí `0 / 550 / 1.000` dưới thanh tiến độ khỏi VoiceOver (giữ `ProgressView` đọc `"Thang điểm FHS ... trên 1000"`).
  - Gộp `scoreHeader` ở chế độ `accessibilitySize` bằng `.accessibilityElement(children: .combine)` cho VoiceOver đọc mạch lạc.
- [PackageListView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Packages/PackageListView.swift) & [PackageDetailView.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Packages/PackageDetailView.swift):
  - Ẩn icon `shield.lefthalf.filled` khỏi VoiceOver; bổ sung `.accessibilityLabel("Số tiền dự kiến")` và `.accessibilityValue(FinTrustFormatters.vnd(...))` cho `Slider` ước tính khoản trả.
- [Formatters.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrust/DesignSystem/Formatters.swift):
  - Dùng non-breaking space (`\u{00A0}₫`) trong `FinTrustFormatters.vnd(_:)` để ký hiệu `₫` không bị ngắt xuống dòng lẻ trên màn hình nhỏ.
- [FinTrustTests.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrustTests/FinTrustTests.swift) & [FinTrustUITests.swift](file:///Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios/apps/ios/FinTrustUITests/FinTrustUITests.swift):
  - Bổ sung unit test `contractPackagesAndApplicationSubmitPreservesRequestId()` kiểm tra decode `PublicPackage[]`, `BorrowerApplication` và giữ nguyên `requestId` qua `POST /borrower/applications` khi thử gửi lại.
  - Bổ sung UI test `testPreviewIdempotentRetryAndReduceTransparency()` (bật `-UIAccessibilityReduceTransparencyEnabled 1` ở chế độ `--preview`) và đồng bộ log `FINTRUST_LIVE_APPLICATION_ID=...` khi chạy với API local.

## 3. Kết quả kiểm thử đã thực hiện

| Hạng mục | Lệnh / Thiết bị | Kết quả |
|---|---|---|
| Preview độc lập, Dynamic Type AX XL, Reduce Transparency & màn hình nhỏ | `xcodebuild test -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -destination 'platform=iOS Simulator,id=B01E4252-B7F0-4128-B2BF-D4D83B19EAC2' -parallel-testing-enabled NO -derivedDataPath /tmp/fintrust-ios-deriveddata -resultBundlePath /tmp/fintrust-run3-17e.xcresult` (`iPhone 17e`, `iOS 26.5`) | **Đạt** — `9/9` unit test (`FinTrustTests`) và `3/3` UI test (`FinTrustUITests`) pass (`** TEST SUCCEEDED **`). Ảnh chụp `09-reduce-transparency-package-detail` và `08-ax-package-detail` xác nhận layout rõ, không cắt chữ trên màn hình nhỏ |
| Build Release (tương thích iOS 17) | `xcodebuild build -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -configuration Release -destination 'generic/platform=iOS Simulator' -derivedDataPath /tmp/fintrust-ios-deriveddata` | **Đạt** (`** BUILD SUCCEEDED **`) |
| Hồi quy API demo local (`127.0.0.1:4010`) | `TEST_RUNNER_FINTRUST_UI_LIVE_API=1 xcodebuild test -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -destination 'platform=iOS Simulator,id=BA43C7A5-3D49-4D8E-AAC3-D6F7781C0CD7' -parallel-testing-enabled NO -derivedDataPath /tmp/fintrust-ios-deriveddata -resultBundlePath /tmp/fintrust-run3-live.xcresult` (`iPhone 17 Pro`, `iOS 26.5`) | **Đạt** — `9/9` unit test và `3/3` UI test pass (`** TEST SUCCEEDED **`). Luồng thật qua API: `Minh Anh Demo` (FHS `720`) → `Hải Đăng Linh Hoạt` → gửi `20.000.000 ₫ / 12 tháng` → nhận mã **`app-80bbeab3`** → hiện trong `Hồ sơ của tôi` → đổi sang `Khánh Linh Demo` thấy `Thiếu thông tin điểm FHS` |
| Đối chiếu API hồ sơ vừa tạo | `GET http://127.0.0.1:4010/api/v1/borrower/applications/app-80bbeab3` | **Đạt** — Trả `status: "SUBMITTED"`, `packageId: "pkg-hd-flex"`, `requestedAmountVnd: 20000000`, `termMonths: 12`, `borrowerLabel: "Minh Anh Demo"` |
| Fallback thực tế trên iOS 17–18 | `xcrun simctl list runtimes` | **Bị chặn** — Chỉ có `iOS 26.5`, thiếu Simulator runtime iOS 17 và iOS 18 trên máy |

- **Mã hồ sơ tạo qua API local để Leader đối chiếu trên Lender Web**: **`app-80bbeab3`** (tổ chức `Hải Đăng Demo`, gói `Hải Đăng Linh Hoạt`, `20.000.000 ₫`, `12 tháng`, trạng thái `SUBMITTED`).

---

## 4. Cách mở Xcode, chọn scheme và bước thử lại

### Mở và chạy bằng Xcode (kết nối API local cổng 4010)
1. Đảm bảo API demo đang chạy tại cổng `4010` (`curl -s http://127.0.0.1:4010/api/v1/health` trả `"status":"ok"`). Nếu chưa chạy, khởi động ở repo tích hợp bằng `npm run dev:api`.
2. Mở project:
   ```sh
   open apps/ios/FinTrust.xcodeproj
   ```
3. Chọn **Scheme**: **`FinTrust`**, chọn **Destination**: **`iPhone 17 Pro (iOS 26.5)`** hoặc **`iPhone 17e (iOS 26.5)`**, rồi nhấn **`⌘R`**.
4. Thử lại luồng chính trên Simulator:
   - Tab **Tài khoản**: chọn `Minh Anh Demo` → app chuyển sang **Gói vay**.
   - Tab **Sức khỏe**: kiểm tra điểm **`720 / 1.000`**, badge `Mức tốt (mẫu)` và nhận xét giả lập → nhấn **Chọn gói vay phù hợp**.
   - Tab **Gói vay**: chọn `Hải Đăng Linh Hoạt` → kiểm tra thanh CTA nổi Liquid Glass → nhấn **Đăng ký gói vay mẫu** → **Xem lại và xác nhận** → **Xác nhận gửi hồ sơ** (nút khóa khi đang gửi) → nhận mã `app-...` → **Xem trong Hồ sơ của tôi**.
   - Quay lại tab **Tài khoản**, chọn `Khánh Linh Demo` → mở tab **Sức khỏe** để kiểm tra trạng thái **`Thiếu thông tin điểm FHS`**.
   - Kiểm tra Accessibility trong Xcode (**Environment Overrides**): bật **Dynamic Type (Accessibility XL)**, **Reduce Transparency** và kiểm tra **VoiceOver** trên Simulator / Accessibility Inspector.

### Chạy lại bộ test tự động
- **Chế độ Preview độc lập (không cần API local)**:
  ```sh
  xcodebuild test \
    -project apps/ios/FinTrust.xcodeproj \
    -scheme FinTrust \
    -destination 'platform=iOS Simulator,name=iPhone 17e,OS=26.5' \
    -parallel-testing-enabled NO
  ```
- **Chế độ hồi quy nối API demo local (`127.0.0.1:4010`)**:
  ```sh
  TEST_RUNNER_FINTRUST_UI_LIVE_API=1 xcodebuild test \
    -project apps/ios/FinTrust.xcodeproj \
    -scheme FinTrust \
    -destination 'platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5' \
    -parallel-testing-enabled NO
  ```
- **Kiểm fallback iOS 17–18 khi có runtime**: Tải Simulator runtime iOS 17 hoặc iOS 18 trong `Xcode → Settings → Components`, chọn thiết bị runtime đó ở Destination và chạy lại lệnh test preview ở trên hoặc chạy thủ công bằng `⌘R`.

