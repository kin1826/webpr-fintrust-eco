# FinTrust Prototype v0.1

FinTrust là nền tảng kết nối khách tìm gói vay với tổ chức cho vay. Bản demo gồm Web cho khách, Lender và Admin, cùng app iOS riêng cho người vay. Hai ứng dụng nằm chung repo và truy cập dữ liệu giả lập qua cùng API HTTP.

## Chạy demo P0

Tại thư mục `fintrust-pr`, cài dependency bằng `npm ci`. Chạy `npm run dev:api` trong Terminal thứ nhất và `npm run dev:web` trong Terminal thứ hai. Web mở tại [127.0.0.1:5173](http://127.0.0.1:5173). Hai client dùng chung API cổng 4010.

### Mở iOS trong Xcode

1. Chạy `open apps/ios/FinTrust.xcodeproj` từ root repo hoặc mở project bằng Xcode.
2. Chọn scheme **FinTrust**, chọn **iPhone 17 Pro (iOS 26.5)** nếu có, rồi nhấn **Run (⌘R)**. Giữ API chạy khi dùng Simulator.
3. Trong app chọn một tài khoản người vay mẫu, mở **Gói vay → Hải Đăng Linh Hoạt**, điền số tiền/kỳ hạn và gửi hồ sơ. Ghi lại mã hiển thị.
4. Trên Web vào [Chọn phiên demo](http://127.0.0.1:5173/demo), chọn **Owner Hải Đăng Demo**, mở **Hồ sơ vay** và tìm cùng mã. Làm mới trang nếu đã mở danh sách trước khi gửi.

Bản iOS yêu cầu Xcode 26 trở lên để biên dịch Liquid Glass. Deployment target là iOS 17. Các màn hình P1 có mục hiện vẫn ở trạng thái chờ triển khai.

| Tài liệu | Nội dung |
|---|---|
| [Sản phẩm và phạm vi](docs/01-PRODUCT-SCOPE.md) | Mục tiêu, vai trò, luồng và quyết định mở |
| [Màn hình và UX](docs/02-SCREENS-UX.md) | Sitemap, tương tác và tiêu chí giao diện |
| [Kiến trúc](docs/03-ARCHITECTURE.md) | Cấu trúc monorepo, Xcode và API dùng chung |
| [Hợp đồng dữ liệu](docs/04-DATA-CONTRACT.md) | Schema, service, quyền, validation và seed |
| [Kế hoạch và phân công](docs/05-DELIVERY-PLAN.md) | Giai đoạn, phụ thuộc, quyền sửa và nghiệm thu |
| [Git và worktree](docs/06-GIT-WORKFLOW.md) | Vị trí, nhánh, đồng bộ và trình tự tích hợp |
| [Kiểm thử và trình diễn](docs/07-TEST-AND-DEMO.md) | Test cases, kịch bản và checklist buổi demo |
| [Ba bản giao việc](docs/prompts/README.md) | Gemini Antigravity Web, Gemini Antigravity iOS và Codex chuẩn bị API |

Bắt đầu duyệt từ [danh sách màn hình](docs/02-SCREENS-UX.md) và [các quyết định cần chốt](docs/01-PRODUCT-SCOPE.md#quyết-định-cần-duyệt).
