# Nghiệm thu FinTrust từ đăng ký đến giải ngân

Chạy ngày 4/12/2026 trên dữ liệu giả lập của API local cổng 4061. Web dùng Vite cổng 5181. Hướng dẫn chạy lại nằm trong [README](../../README.md#chạy-demo-đăng-ký-đến-giải-ngân).

## Tích hợp

- Backend `c86bc19` và Web `77aa30c` đã có trên `develop` trước lượt nghiệm thu này.
- `d9a3193` nhập checkpoint iOS `20f7601`. Giữ các thay đổi trợ năng P1 và luồng người vay theo `full-loan-demo-v1`. Loại khai báo Swift bị lặp do Git tự ghép và giữ một bản nội dung của báo cáo P1.
- Bổ sung lối mở `/full-demo` từ trang chọn phiên. Khi Web gửi lại lệnh đã giải ngân, thông báo hiển thị biên nhận cũ. API có thể trả lại phản hồi nguyên bản cho cùng `requestId`, nên Web nhận diện lần gửi lại từ trạng thái hồ sơ trước thao tác.

## Kết quả

| Phạm vi | Kiểm tra và kết quả |
|---|---|
| API | `npm run smoke:api`, `node scripts/smoke-api-p1.mjs`, `npm run smoke:full-demo`, `npm run smoke:migration` đều đạt. Ca demo bao gồm tổ chức mới, xác minh và consent, giới hạn dữ liệu điểm theo vai trò, Admin từ chối, ngân hàng từ chối và gửi lại lệnh giải ngân. |
| Web | `npm run typecheck -w @fintrust/web`, `npm run lint -w @fintrust/web`, `npm run test -w @fintrust/web` (18/18), `npm run build -w @fintrust/web` đều đạt. |
| Chrome | Đăng ký tổ chức, Admin kích hoạt, Owner đăng nhập lại, lời mời Staff được chấp nhận, gói mới xuất hiện trên danh mục. Staff và Activity tải thành công `listStaff`, `listLoans`, `listNotifications` qua Vite proxy. |
| iOS | `xcodebuild build` Release cho Simulator đạt. `xcodebuild test` trên iPhone 17 Pro, iOS 26.5 đạt 12 unit test và 4 UI test với dữ liệu preview, gồm trường hợp Reduce Transparency. Bài UI nối API local nộp hồ sơ thật vào snapshot demo cũng đạt. |
| iOS → Web | Hồ sơ `app-2139c40c` được tạo từ Simulator. Admin mở hồ sơ từ hàng đợi và bấm duyệt trên Chrome. Owner Hải Đăng thấy cùng báo cáo `report-efabda46`, xác nhận giải ngân, nhận `SIM-CREDIT-230a3bed`. API người vay trả trạng thái `DISBURSED` với số dư 45.000.000 đồng, tăng từ 25.000.000 đồng. Gửi lại cùng yêu cầu qua Web giữ nguyên mã và số dư. |

Máy chỉ có runtime iOS 26.5. iOS 17–18 có deployment target hỗ trợ và chưa được chạy kiểm thử trực tiếp. Các mã kiểm thử trên thuộc snapshot local của lượt này. Khởi động một snapshot khác sẽ tạo dữ liệu mới.
