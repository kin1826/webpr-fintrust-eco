# Bản phân công Codex — API và nền kỹ thuật

Mở `../fintrust-worktree-codex`, nhánh `feat/demo-codex`. Đọc [quy trình chạy và report](README.md), [kế hoạch](../05-DELIVERY-PLAN.md), [kiến trúc](../03-ARCHITECTURE.md), [hợp đồng](../04-DATA-CONTRACT.md) và [test plan](../07-TEST-AND-DEMO.md).

Codex chuẩn bị đầu vào để hai Gemini tự phát triển Web và iOS. Sửa `services/api/`, `packages/contracts/`, cấu hình/scripts ở root và `reports/codex/`. Toàn bộ màn hình, Web client, SwiftUI project và iOS client thuộc hai phiên Gemini. Bàn giao các commit API có thể tích hợp theo mốc để họ dùng sớm.

| Ưu tiên | Việc | Cần trước | Đầu ra nghiệm thu |
|---|---|---|---|
| 1 | Kiểm Git, Node/npm và Xcode, xác định API local và kiểm runtime Simulator nếu môi trường cho phép | Baseline và đúng worktree | Report môi trường kèm trở ngại liên quan hai Gemini |
| 2 | Chuẩn hóa OpenAPI, envelope JSON, DTO, enum và fixture preview cho cả hai client | 1 và tài liệu contract | Có response mẫu cho session mỗi client, danh mục, hồ sơ, FHS, loading/empty/error scenario |
| 3 | Dựng cấu hình root, workspace API/contracts, scripts `dev:api`, thiết lập dependency lock và health endpoint | 2 | API chạy local ở cổng 4010, smoke health và commit checkpoint để Web/iOS nối |
| 4 | Làm fixture giả lập dùng chung, snapshot API và API phiên Web/iOS | 3 | Dữ liệu seed và account đủ cho các màn hình P0, scope lấy từ phiên |
| 5 | Làm các endpoint tổ chức, tạo/công bố gói, Marketplace, estimator và audit | 4 | Kịch bản Admin duyệt → Lender công bố → cả hai client đọc gói qua cùng URL |
| 6 | Làm endpoint Borrower gửi và theo dõi hồ sơ, Lender query cùng mã hồ sơ, xử lý thử lại qua requestId | 5 | Smoke một gói Web được dùng để nộp từ iOS, cách ly khác borrower và tổ chức |
| 7 | Hoàn thiện reset, lưu trữ sau khởi động lại và checkpoint API P0 | 6 | Gửi Leader hash và URL, cách khởi động, tài khoản, dữ liệu mẫu và kết quả smoke để mở khóa mục 5 của hai Gemini |
| 8 | Làm API P1 cho nhân viên, FHS, theo dõi hồ sơ và giám sát | 7 | Fixture trạng thái đa dạng và DTO truy cập đúng vai trò |
| 9 | Chạy hồi quy API, phối hợp xử lý lỗi hợp đồng và tích hợp hai client | 8 và có checkpoint UI | Bằng chứng nhánh tích hợp, kết quả quyền/reset/luồng dọc |
| 10 | Chốt handoff kỹ thuật | 9 | Report, commit, lệnh khởi động API và từng smoke check đã chạy |

Nếu một mục thiếu đầu vào, dừng ở mục trước và lập report cuối phiên. Với Codex, báo cách chạy kỹ thuật khi API đã sẵn sàng cho UI, kể cả khi chưa qua mục 10.
