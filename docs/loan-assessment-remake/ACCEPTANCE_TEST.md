# Checklist nghiệm thu

- [ ] Nộp một hồ sơ iOS, thấy card trên Web gần như ngay sau commit. Mục tiêu ≤ 2 giây với SSE cục bộ. Đo từ phản hồi nộp thành công đến khi card xuất hiện. Fallback polling ghi nhận độ trễ thực tế.
- [ ] Mở detail trước khi có kết quả. Header và dữ liệu có sẵn hiện ngay. Giữ riêng “Smart Contract đang kiểm tra”, “Đang tạo báo cáo” và trạng thái diễn giải AI. Chờ xong tự cập nhật, không reload toàn trang.
- [ ] PASS AUTO, FAIL đủ sàn, FAIL dưới sàn do contract trả FTS_FLOOR. Duyệt ngoại lệ giữ nguyên FAIL. Hồ sơ cũ từng bỏ qua hiện đúng NOT_RUN. Thử retry, reconnect và hồ sơ gửi lặp.
- [ ] Danh sách đủ trạng thái, có search/filter/sort/cursor, không nhân card. Count theo cùng scope. Xuất nếu triển khai phải khớp phạm vi.
- [ ] Handoff có bên gửi/nhận, tài liệu thật và thời điểm. Chỉ có “đã tiếp nhận” khi có dữ kiện. Kiểm AUTO, MANUAL và từ chối.
- [ ] Hai PDF đúng version và quyền, lỗi tài liệu có retry. AI tắt/lỗi vẫn giữ luồng và báo đúng nguồn. Xem báo cáo cũ không đủ quyền duyệt phiên bản mới.
- [ ] Hồ sơ chưa giải ngân chưa có dữ liệu khoản vay thực. Hồ sơ đã giải ngân có số tiền, kỳ hạn, biên nhận và hoa hồng đúng trạng thái. FTS mới không đổi snapshot cũ.
- [ ] Admin, Owner, Manager, Staff và Borrower kiểm đúng phạm vi. Thử chéo tenant, credential hết hạn và mở URL trực tiếp.
- [ ] Blockchain Inspector kiểm local/Testnet, trạng thái kỹ thuật và kết quả nghiệp vụ riêng. Nếu tuyên bố Testnet, đối chiếu tx thành công ngoài UI.
- [ ] Chrome Desktop đối chiếu hình mẫu, mobile không tràn ngang, keyboard và reduced motion. Kiểm các tab, quay lại giữ filter, refresh, PDF viewer và PiP hiện có. Chạy build Web/iOS và smoke API trên cùng mã hồ sơ.

## Kết quả trên nhánh tích hợp

- Web chạy 94 bài kiểm thử và build thành công. iOS chạy 47 unit test trên iPhone 17 Pro Simulator.
- API kiểm trên PostgreSQL tạm và Soroban WASM local. Hồ sơ mới vào danh sách trước khi có báo cáo, luồng SSE riêng phát tín hiệu sau 741 ms tính từ phản hồi nộp hồ sơ. Mốc này đo tại API.
- API kiểm PASS, FAIL, dưới sàn trả `FTS_FLOOR`, duyệt và từ chối ngoại lệ, phiên bản báo cáo lúc bàn giao, giới hạn truy cập của ngân hàng, nộp lặp và nối lại SSE. Giải ngân tự động đã kiểm thành công, đối soát và thất bại.
- Kiểm trạng thái chờ và dự phòng của diễn giải AI với Ollama stub. Bản PDF thẩm định có thể phát hành trước diễn giải AI.
- Chưa đo thời gian hồ sơ xuất hiện trực tiếp trên Chrome. Kết quả LendingRules mới đến từ Soroban local. Audit Testnet kiểm bằng chứng tiếp nhận lịch sử, xem [bản kiểm chứng Blockchain](BLOCKCHAIN_AUDIT_988c492.md).
- Bài UI iOS toàn luồng với API tạm chưa đạt. Lần cuối dừng ở kiểm tra màn Trang chủ khi khởi chạy, trước khi nộp hồ sơ. Cần chạy lại trên Simulator cùng lần quan sát hồ sơ xuất hiện trong Chrome.
