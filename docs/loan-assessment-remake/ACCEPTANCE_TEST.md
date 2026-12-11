# Checklist nghiệm thu

- [ ] Nộp một hồ sơ iOS, thấy card trên Web gần như ngay sau commit. Mục tiêu ≤ 2 giây với SSE cục bộ. Đo từ phản hồi nộp thành công đến khi card xuất hiện. Fallback polling ghi nhận độ trễ thực tế.
- [ ] Mở detail trước khi có kết quả. Header và dữ liệu có sẵn hiện ngay. Giữ riêng “Smart Contract đang kiểm tra”, “Đang tạo báo cáo” và trạng thái diễn giải AI. Chờ xong tự cập nhật, không reload toàn trang.
- [ ] PASS AUTO, FAIL đủ sàn, FAIL dưới sàn do contract trả FHS_FLOOR. Duyệt ngoại lệ giữ nguyên FAIL. Hồ sơ cũ từng bỏ qua hiện đúng NOT_RUN. Thử retry, reconnect và hồ sơ gửi lặp.
- [ ] Danh sách đủ trạng thái, có search/filter/sort/cursor, không nhân card. Count theo cùng scope. Xuất nếu triển khai phải khớp phạm vi.
- [ ] Handoff có bên gửi/nhận, tài liệu thật và thời điểm. Chỉ có “đã tiếp nhận” khi có dữ kiện. Kiểm AUTO, MANUAL và từ chối.
- [ ] Hai PDF đúng version và quyền, lỗi tài liệu có retry. AI tắt/lỗi vẫn giữ luồng và báo đúng nguồn. Xem báo cáo cũ không đủ quyền duyệt phiên bản mới.
- [ ] Hồ sơ chưa giải ngân chưa có dữ liệu khoản vay thực. Hồ sơ đã giải ngân có số tiền, kỳ hạn, biên nhận và hoa hồng đúng trạng thái. FHS mới không đổi snapshot cũ.
- [ ] Admin, Owner, Manager, Staff và Borrower kiểm đúng phạm vi. Thử chéo tenant, credential hết hạn và mở URL trực tiếp.
- [ ] Blockchain Inspector kiểm local/Testnet, trạng thái kỹ thuật và kết quả nghiệp vụ riêng. Nếu tuyên bố Testnet, đối chiếu tx thành công ngoài UI.
- [ ] Chrome Desktop đối chiếu hình mẫu, mobile không tràn ngang, keyboard và reduced motion. Kiểm các tab, quay lại giữ filter, refresh, PDF viewer và PiP hiện có. Chạy build Web/iOS và smoke API trên cùng mã hồ sơ.
