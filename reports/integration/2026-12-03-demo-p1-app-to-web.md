# Nghiệm thu P1 — iOS sang Lender Web

## Bàn giao tích hợp

- API từ `e4a72cd`, Web từ `5593727`, iOS từ `fec5a0a` và các tệp Swift/Xcode còn trong working tree Gemini iOS tại thời điểm nhận bàn giao. Sao chép phần iOS vào repo tích hợp để review, giữ nguyên worktree gốc.
- Nối điều khiển phân công và tiến độ trên Web vào API P1. Khi chọn người phụ trách, Web chỉ liệt kê Staff đang hoạt động trong tổ chức của phiên Owner/Manager.
- Khởi động lại API tích hợp ở cổng 4010 để nạp code mới và giữ snapshot đang có. Web dùng cổng 5173.

## Kết quả

| Kiểm tra | Kết quả |
|---|---|
| Web typecheck, lint, test và production build | Đạt, 11 unit test |
| Smoke test API trên snapshot tách riêng | Đạt, gồm FHS có điểm và thiếu điểm, hồ sơ mới, chống gửi trùng, danh sách Staff hợp lệ và kiểm quyền giữa tổ chức |
| Xcode 26.6, iPhone 17 Pro Max, iOS 26.5 | Đạt, 8 unit test và 2 UI test. Luồng UI thật gọi API local. Bài Dynamic Type dùng fixture preview |
| Hành trình iOS sang Chrome | iOS chọn Minh Anh Demo, thấy FHS 720, gửi gói Hải Đăng Linh Hoạt với 20.000.000 đồng trong 12 tháng. Chrome mở đúng hồ sơ `app-72712131`, xem điều khoản lúc nộp, phân công Lê Quốc Bảo và lưu tiến độ **Đang xử lý** |
| Quyền Staff và hồ sơ mẫu | Staff đọc được hồ sơ được phân công, truy cập hồ sơ chưa được giao trả 404. Hồ sơ mẫu `app-demo-001` có FHS 720 và mã chứng cứ `SIM-TRANSFER-001` |
| Fallback iOS 17/18 | Có nhánh SwiftUI native và deployment target iOS 17. Máy hiện thiếu runtime cũ để chạy kiểm thử thực tế |

FHS của người vay và đánh giá theo hồ sơ là hai dữ liệu riêng. Hồ sơ vừa gửi hiển thị chưa có đánh giá/chứng cứ. Phân công và cập nhật tiến độ là thao tác nội bộ, giữ trạng thái xét duyệt của hồ sơ.

Xem [hướng dẫn chạy toàn luồng](../../README.md#chạy-demo-web-và-ios).
