# Bản phân công Gemini Antigravity — iOS

Mở `../fintrust-worktree-gemini-ios`, nhánh `feat/demo-gemini-ios`. Đọc [quy trình chạy và report](README.md), [sitemap iOS](../02-SCREENS-UX.md#app-ios-cho-người-vay), [hợp đồng API](../04-DATA-CONTRACT.md) và [test plan](../07-TEST-AND-DEMO.md). Bạn sở hữu `apps/ios/`, gồm project Xcode, SwiftUI, URLSession/Codable và iOS tests. Ghi báo cáo tại `reports/gemini-ios/`.

## Liquid Glass và hỗ trợ iOS cũ

Kiểm kê ngày 03/12/2026 trên Mac hiện tại thấy Xcode 26.6 và Simulator iOS 26.5. Runtime iOS 17 hoặc 18 cần có để hoàn tất xác minh fallback. Hãy kiểm tra lại trên máy của phiên Antigravity trước khi chạy.

- Đề xuất deployment target iOS 17. Biên dịch bằng Xcode 26 hoặc mới hơn có iOS 26 SDK. Project dự kiến `apps/ios/FinTrust.xcodeproj`, scheme `FinTrust`.
- Trên iOS 26 trở lên, tận dụng giao diện hệ thống của `TabView`, `NavigationStack`, toolbar và nút. Nếu cần một điều khiển riêng, dùng `glassEffect` có chọn lọc, ví dụ nhóm thao tác nổi ở chi tiết gói. Bảng số, nội dung FHS và form giữ surface dễ đọc. [Apple — Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass) · [Apple — Applying Liquid Glass to custom views](https://developer.apple.com/documentation/SwiftUI/Applying-Liquid-Glass-to-custom-views)
- Bao các API Liquid Glass đặc thù bằng `if #available(iOS 26.0, *)`. Trên iOS 17–18, dùng navigation/tab native và điều khiển SwiftUI với nền system đủ tương phản hoặc material sẵn có. Fallback giữ cùng nội dung, hành động và đường điều hướng. Thử Dynamic Type, VoiceOver và Reduce Transparency ở các đoạn điều hướng chính.
- Xác minh bằng một Simulator iOS 26+ và một runtime iOS 17 hoặc 18 nếu có. Báo đúng runtime đã chạy. Nếu chỉ build được hoặc thiếu runtime cũ, ghi blocker và trạng thái kiểm fallback; kết quả build riêng chưa hoàn thành mục 8.

| Ưu tiên | Việc | Cần trước | Đầu ra nghiệm thu |
|---|---|---|---|
| 1 | Kiểm Xcode/SDK/runtime và tạo project SwiftUI có scheme `FinTrust` | Baseline và đúng worktree | Mở project, build được target tương thích iOS 17 |
| 2 | Thiết kế điều hướng native và token thương hiệu. Dựng TabView, NavigationStack, Liquid Glass và fallback | 1 | Trên iOS 26 hiển thị Glass phù hợp. Nhánh iOS cũ có điều khiển tương đương |
| 3 | Làm màn hình chọn hồ sơ demo, danh sách gói và chi tiết | 2 | Có trạng thái preview, loading, empty, error/retry |
| 4 | Làm form gửi hồ sơ, bước xác nhận và Hồ sơ của tôi. Dựng UI bằng fixture preview | 3 | Xem được luồng gửi, chờ, thành công và lỗi qua preview; ghi phần còn dùng preview |
| 5 | Nối URLSession/Codable với phiên Borrower, Public packages và hồ sơ. Dùng requestId ổn định khi thử gửi lại | 4 và checkpoint API P0 từ Codex đã chạy smoke | Chạy từ Simulator, nhận mã hồ sơ từ API. Nếu API chưa sẵn sàng, dừng tại mục 4 và lập report |
| 6 | Hoàn thiện validate, chặn gửi lặp, cập nhật trạng thái và lỗi hoặc hết phiên | 5 | UI P0 hoàn thành khi chọn tài khoản, gửi và thấy hồ sơ qua API |
| 7 | Làm màn hình FHS giả lập có trạng thái thiếu thông tin | 6 và API FHS | FHS hiển thị đúng fixture, nội dung và nhãn đọc được |
| 8 | Kiểm Liquid Glass và fallback, Dynamic Type, VoiceOver, Reduce Transparency và kích thước màn hình nhỏ | 7 và runtime iOS 26+ cùng runtime iOS 17/18 có thể chạy | Report thiết bị/runtime, ảnh và kết quả cùng hành trình ở hai chế độ |
| 9 | Thử luồng tích hợp với Web và API | 8 và có Web nối API | Gói từ Web xuất hiện trên iOS. Hồ sơ iOS tạo có cùng mã trong Web |
| 10 | Chốt report và hướng dẫn test | 9 | Đường dẫn Xcode, scheme, runtime, cách bật API và thao tác demo |

Mỗi lần kết thúc phải tạo report. Từ khi mục 6 đã nghiệm thu, bổ sung mục **Cách test** cho UI đã hoàn thành, ghi phần fallback nếu còn chờ runtime. Khi chưa đến mốc đó, chỉ ghi những gì đã làm, đã kiểm và điều kiện để tiếp tục.
