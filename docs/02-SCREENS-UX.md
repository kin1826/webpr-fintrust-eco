# Màn hình và UX

Các route dưới đây thuộc Web. App iOS có điều hướng và màn hình riêng. P0 ưu tiên đường đi xuyên suốt. P1 hoàn thiện chiều sâu của bản demo.

| Route | Ưu tiên | Màn hình và tương tác |
|---|---|---|
| `/` | P0 | Giá trị FinTrust, tìm gói theo từ khóa, chọn gói nổi bật từ cùng nguồn Marketplace. Gộp quy trình, FHS, giới thiệu, FAQ và liên kết hướng dẫn ứng dụng |
| `/loans` | P0 | Tìm theo tên gói hoặc tổ chức, lọc số tiền/lãi suất/kỳ hạn, sắp xếp và xóa bộ lọc. Kết quả có empty state. Chọn tối đa ba gói để so sánh ở P1 |
| `/loans/:packageId` | P0 | Tổ chức, hạn mức, lãi suất năm, kỳ hạn, điều kiện, phương thức trả, ngày hiệu lực và ngày hết hạn. Ước tính khoản trả theo số tiền/kỳ hạn. CTA sang `/app-guide?packageId=…` |
| `/app-guide` | P0 | Giải thích bước tiếp theo bằng tiếng Việt. Giữ ngữ cảnh gói nếu còn công khai. Hiển thị hướng dẫn mở bản iOS demo bằng Xcode và chạy Simulator |
| `/loans/compare` | P1 | So sánh 2–3 gói theo cùng cột/lãi suất VND, loại gói bị ẩn và giúp thêm lại khi còn dưới hai gói |
| `/lenders`, `/lenders/:orgId` | P1 | Danh bạ tổ chức active, hồ sơ công khai mẫu và gói đang mở của từng tổ chức |
| `/demo` | P0 | Chọn tài khoản giả lập, đăng xuất và quay về Public. Reset dành cho phiên Admin, có xác nhận rõ; hiển thị thông báo lưu trữ hoặc reset lỗi khi cần |
| `/lender` | P0 | Tổng quan theo tổ chức và quyền. Owner/Manager thấy số gói và hồ sơ theo tổ chức. Staff thấy hồ sơ của mình và điều hướng phù hợp |
| `/lender/organization` | P0 | Thông tin và tiến độ xác minh. Owner có thể gửi hồ sơ mẫu từ draft/rejected; biểu mẫu dùng giá trị minh họa, không có upload |
| `/lender/packages`, `/lender/packages/new`, `/lender/packages/:packageId/edit` | P0 | Danh sách có trạng thái, biểu mẫu dùng lại cho tạo/sửa, xem trước trong form, lưu nháp, công bố, tạm dừng, mở lại hoặc đóng theo quyền |
| `/admin`, `/admin/organizations`, `/admin/organizations/:orgId` | P0 | Tổng quan, hàng đợi xác minh, chi tiết tổ chức mẫu, phê duyệt/từ chối/tạm khóa/mở lại có xác nhận |
| `/lender/applications`, `/lender/applications/:applicationId` | P0 danh sách, P1 chi tiết | Danh sách hiện mã hồ sơ vừa gửi từ iOS và lọc theo trạng thái. Chi tiết hiện snapshot điều khoản, FHS, điều kiện đạt/chưa đạt, trạng thái xét duyệt và bằng chứng giả lập. Owner/Manager phân công, Staff cập nhật tiến độ nội bộ |
| `/lender/staff` | P1 | Owner mời, chấp nhận giả lập, đổi vai trò, thu hồi. Hiển thị lời mời đang chờ và thành viên hiện hữu |
| `/lender/activity` | P1 | Hai khu vực đọc gồm khoản vay/kỳ trả theo tổ chức và thông báo của phiên hiện tại |
| `/admin/monitoring` | P1 | Các tab tài khoản/thành viên mẫu chỉ đọc, giám sát gói, chứng cứ giả lập và audit log. Lọc nhật ký theo hành động/tổ chức |
| Các route không tồn tại | P0 | Trang 404 có lối về trang chủ. Mục nội bộ ngoài tổ chức trả về không tìm thấy. Khách vào portal được chuyển đến `/demo` |

## Thiết kế và bố cục

- Hướng Modern FinTech sáng, thiên về chữ rõ và bảng dễ đọc. Dùng navy `#0F172A`, green `#047857`, mint `#D1FAE5`, nền `#F8FAFC`, surface trắng. Gợi ý Be Vietnam Pro nếu có asset phù hợp, fallback system sans có dấu tiếng Việt.
- Public có header gọn và CTA “Tìm gói vay”. Portal có sidebar desktop, menu thu gọn ở màn hình nhỏ, breadcrumb và phiên demo đang dùng. Public và portal chia sẻ typography, màu và component trạng thái.
- Token đề xuất gồm thang khoảng cách 4/8/12/16/24/32/48 px, radius 8–12 px, chữ thân 16 px, văn bản phụ tương phản tốt. Chuẩn hóa màu success, warning, danger, focus ring và trạng thái disabled. Các badge trạng thái luôn có nhãn chữ.
- Component chính gồm nút, input, bộ lọc, card gói, compare tray, form field, bảng, status badge, dialog xác nhận, toast và loading/empty/error. Bảng dữ liệu dài dùng vùng cuộn ngang hoặc dạng danh sách trên mobile. Nội dung cá nhân demo dùng tên tổng hợp, ít trường và quản lý theo vai trò.
- Kiểm tra ở 390, 768 và 1440 px. Tab đi theo thứ tự hiển thị, focus thấy rõ, dialog đóng bằng Escape và trả focus về nút gọi. Trạng thái tải và lỗi dùng thông báo thích hợp, lỗi biểu mẫu gắn với field, thao tác thất bại giữ giá trị đã nhập. Tin nhắn màu sắc luôn có chữ.
- Hiển thị rõ nhãn “Dữ liệu giả lập”. Copy dùng tiếng Việt, số tiền theo `vi-VN`, lãi suất ghi rõ theo năm. Chứng cứ hiển thị nhãn mô phỏng và mã `SIM-*`. CTA ứng dụng giữ người dùng trong demo.

## App iOS cho người vay

| Màn hình | Ưu tiên | Luồng và trạng thái |
|---|---|---|
| Chọn tài khoản demo | P0 | Chọn hồ sơ người vay mẫu, hiển thị lỗi kết nối và nút thử lại |
| Gói vay và chi tiết | P0 | Đọc cùng danh mục gói công khai từ API, xem hạn mức, kỳ hạn, lãi suất và trạng thái khả dụng |
| Gửi hồ sơ mẫu | P0 | Nhập số tiền và kỳ hạn, xem lại, gửi vào API và nhận mã hồ sơ. Khi nhấn gửi, khóa nút đến lúc nhận kết quả |
| Hồ sơ của tôi | P0 | Xem danh sách, mở chi tiết, thấy trạng thái và snapshot điều khoản. Kéo để cập nhật sau thay đổi ở Web |
| Sức khỏe tài chính | P1 | Hiển thị FHS mẫu, giải thích theo fixture, trạng thái thiếu dữ liệu và nhãn giả lập |

Dùng SwiftUI với NavigationStack, thành phần native, hỗ trợ Dynamic Type và VoiceOver cho luồng chính. Dùng tiếng Việt và hệ màu đồng bộ thương hiệu giữa hai app.

Tận dụng Liquid Glass native trên iOS 26 trở lên và dùng điều khiển SwiftUI native trên iOS 17–18. Mục 8 của [bản giao việc iOS](prompts/GEMINI-IOS.md) quy định cách xác minh hai nhánh giao diện.
