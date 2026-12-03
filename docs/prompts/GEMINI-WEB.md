# Bản phân công Gemini Antigravity — Web

Mở `../fintrust-worktree-gemini`, nhánh `feat/demo-gemini`. Đọc [quy trình chạy và report](README.md), [sitemap Web](../02-SCREENS-UX.md), [hợp đồng API](../04-DATA-CONTRACT.md) và [test plan](../07-TEST-AND-DEMO.md). Bạn sở hữu toàn bộ giao diện Web, routing, client HTTP và test Web trong `apps/web/`, cùng báo cáo tại `reports/gemini-web/`.

Web có Public, Lender và Admin. Dùng tiếng Việt, nhãn dữ liệu giả lập, phong cách FinTech sáng. Khách xem và so sánh gói, tính khoản trả và xem hướng dẫn mở iOS. Luồng người vay gửi hồ sơ nằm trên iOS.

| Ưu tiên | Việc | Cần trước | Đầu ra nghiệm thu |
|---|---|---|---|
| 1 | Xác minh baseline và sơ đồ route, tạo Web scaffold React/TypeScript/Vite trong `apps/web/` | Đúng worktree và tài liệu | Các điểm vào Public, Lender, Admin mở được |
| 2 | Tạo Design System, bố cục, điều hướng, form controls, bảng, trạng thái tải/rỗng/lỗi, đồng bộ token thương hiệu với Gemini iOS | 1 | Dùng lại component giữa các khu vực, menu nhỏ và focus rõ |
| 3 | Làm UI Public P0 gồm Home, Marketplace, filter, detail, estimator và app-guide | 2 | Có luồng tìm gói → chi tiết → hướng dẫn, hiển thị số liệu VND đúng định dạng |
| 4 | Làm UI portal P0 gồm chọn phiên, Lender tổ chức/gói/danh sách hồ sơ và Admin xác minh/tạm khóa. Dựng trạng thái từ fixture preview nếu chưa có API | 3 | Các thao tác hạt nhân đủ hình thức, có validate và trạng thái bị chặn. Báo phần còn dùng preview |
| 5 | Nối API cho phiên, browse, duyệt tổ chức, tạo/công bố gói, nhận hồ sơ và reset | 4 và checkpoint API P0 từ Codex đã chạy smoke | Web thực hiện luồng bằng dữ liệu API. Nếu API chưa sẵn sàng, dừng tại mục 4 và lập report |
| 6 | Hoàn thiện lỗi, loading, empty, retry, phân quyền và chuyển hướng route trực tiếp | 5 | UI P0 hoàn thành khi chạy được qua API và reload |
| 7 | Làm Web P1 gồm compare, lender directory, Staff Management, chi tiết hồ sơ, hoạt động và Admin Monitoring | 6 và API P1 tương ứng | Các màn hình P1 gọi API và dùng cùng dữ liệu |
| 8 | Kiểm responsive và accessibility trên 390/768/1440 px, thao tác bàn phím, cảnh báo form và vùng cuộn bảng | 7 | Có kiểm tra bằng trình duyệt và danh sách lỗi đã sửa |
| 9 | Thử luồng tích hợp với iOS, tìm mã hồ sơ do app vừa tạo trên Web và kiểm quyền khác tổ chức | 8, có bản iOS nối API | Ghi được cùng một package ID và application ID xuyên suốt |
| 10 | Chốt report và hướng dẫn test | 9 | Các bước khởi động Web, dữ liệu mẫu, kết quả mong đợi và bằng chứng |

Mỗi lần kết thúc phải tạo report. Từ khi mục 6 đã nghiệm thu, bổ sung mục **Cách test** cho phần UI đã hoàn thành hoặc cập nhật nếu scope mở rộng. Khi chưa đến mốc đó, chỉ báo việc đã làm, kiểm tra đã có và blocker. Dùng fixture preview trong lớp phát triển UI, chuyển sang API khi nối demo. Dependency dùng chung hoặc đổi API gửi yêu cầu tới Codex và Leader.
