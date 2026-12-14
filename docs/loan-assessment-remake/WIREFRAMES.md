# Bố cục theo hình mẫu

```text
DANH SÁCH                          [Xuất Excel nếu API hỗ trợ]
[Tổng hồ sơ] [Chờ FinTrust] [Chờ giải ngân] [Đã giải ngân]
[Tìm mã/tên] [Tổ chức] [Trạng thái] [Ngày] [AUTO/MANUAL] [Sắp xếp]
┌ Mã hồ sơ · giờ nộp · cập nhật                       [Trạng thái] ┐
│ Icon + Người vay         ↔         Logo + Ngân hàng              │
│ Gói vay        Số tiền đề nghị          Kỳ hạn           FTS     │
└ Smart Contract: Đang kiểm tra/PASS/FAIL · Policy · Tx  [Chi tiết] ┘
[Trang trước] [Trang hiện tại] [Trang sau]

CHI TIẾT
[Quay lại] Hồ sơ / mã · giờ nộp/cập nhật · trạng thái   [Xem PDF]
Người vay ↔ Ngân hàng | Gói/policy | Số tiền | Kỳ hạn | Lãi | Hoa hồng
[Tiếp nhận]—[Thẩm định]—[FinTrust]—[Ngân hàng]—[Giải ngân]—[Theo dõi]
[Tổng quan] [Thẩm định] [Blockchain] [Tài liệu] [Lịch sử] [Khoản vay]

Tổng quan:   [Người vay]    [Khoản vay]    [Kết quả / Ai xử lý tiếp]
             [Tóm tắt FinTrustAI hoặc trạng thái đang tạo] [Xem PDF]

Thẩm định:   [FTS / sàn]   [Điểm thành phần]   [Nghĩa vụ / quá hạn]
             [Bảng rule: mã | mô tả | thực tế | ngưỡng | thực thi | kết quả]
             [FinTrustAI: đang chuẩn bị / đã có / dự phòng] [Xem báo cáo]

Blockchain: [Bằng chứng theo nghiệp vụ] [Inspector theo bản ghi đang chọn]
             [Network / proof / trạng thái] [Copy / Explorer khi hợp lệ]

Tài liệu:   [Danh mục / phiên bản / bên giao nhận] [PDF viewer lớn]
            [Đang tạo hoặc chưa có]              [Xem / tải theo quyền]

Lịch sử:    [Lọc loại sự kiện] [Xuất khi API hỗ trợ]
            [Giờ] [Ai → Ai] [Mô tả và nội dung bàn giao] [Trạng thái] [Mở rộng]

Khoản vay:  [Tiền đã giải ngân / dư gốc / kỳ tới / AutoPay / hoa hồng]
            [Bảng kỳ trả] [Trạng thái] [Biên nhận] [Proof nếu có]
```

Ở màn hình hẹp, card xuống dòng theo thứ tự mã, hai bên, số liệu rồi nút. Các tab cuộn ngang. Inspector và PDF viewer xuống bên dưới danh mục khi thiếu chiều ngang. Khi vừa nộp, chỉ nhóm đang tải có skeleton. Header và phần dữ liệu sẵn có xuất hiện ngay.
