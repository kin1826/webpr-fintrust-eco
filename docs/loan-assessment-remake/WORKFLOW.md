# Luồng và cập nhật

1. Commit nộp hồ sơ và job xét duyệt. List đọc từ hồ sơ đã nộp theo quyền, sắp xếp mới nhất. Admin hot-refresh qua SSE hiện có. Nếu kết nối SSE chưa có, refresh khoảng 2 giây ở trang đầu trong chế độ theo dõi. Giữ filter, chống request cũ ghi đè.
2. Khi mở detail, trả ngay dữ liệu sẵn có. Ba nhóm độc lập gồm contract, báo cáo PDF và diễn giải AI. Mỗi nhóm tự cập nhật theo sự kiện hoặc polling khi đang chờ. Hủy request khi rời trang. Mất kết nối giữ dữ liệu cuối và cho Thử lại.
3. Hồ sơ mới dưới sàn cũng gọi contract. Lấy snapshot và policy đã ghim. Khi có receipt, trình chiếu lần lượt kết quả từng điều kiện vừa nhận. Một evaluate có thể trả nhiều rule. Lỗi RPC hoặc thiếu dữ liệu giữ trạng thái kỹ thuật riêng.
4. Sau khi có kết quả, tạo báo cáo PDF mặc định theo dữ liệu xác nhận. Khi bật Ollama, xếp riêng job diễn giải tự động, hiển thị trạng thái chờ. Tái sử dụng nguồn báo cáo và versioning hiện có. Workflow tiếp tục theo cơ chế PDF dự phòng nếu AI chậm/lỗi. Bản đã phát hành bất biến, việc đính kèm diễn giải phải giữ gate xem đúng version và không thay bản mà người duyệt đang thao tác âm thầm. Khi dùng quy tắc ghi đúng nguồn.
5. PASS theo chính sách AUTO/MANUAL hiện hành. FAIL chuyển Admin. Duyệt ngoại lệ ghi quyết định riêng, giữ nguyên FAIL; từ chối thì kết thúc. Handoff ghi thời điểm bên gửi, bên nhận và tài liệu thực tế. Tách gửi, tiếp nhận, quyết định ngân hàng, chấp nhận điều khoản và xác nhận giải ngân.
6. Khi payout xác nhận, chuyển sang theo dõi khoản vay. Hoa hồng tách phát sinh và đã thu. Thanh toán/AutoPay/quá hạn giữ nghiệp vụ đang chạy.
