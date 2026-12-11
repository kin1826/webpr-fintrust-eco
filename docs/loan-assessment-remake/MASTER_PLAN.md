# Remake Hồ sơ & Thẩm định FinTrust

Mốc chung đề xuất: `integration/fintrust-ollama` tại `988c492`. Các worktree worker đang ở các SHA khác. Tạo nhánh mới từ mốc chung sau khi kiểm tra WIP, giữ nguyên các nhánh hiện có.

## Audit nhanh

- `AdminApplicationsPanel` hiện gọi `/admin/review-queue`. `adminQueue` yêu cầu báo cáo đã tồn tại và tập trung vào ngoại lệ chưa có quyết định. Trang Admin mới cần danh sách hồ sơ theo phạm vi đọc khác với hàng đợi xử lý đó.
- Đã có route chi tiết, phạm vi đọc Admin, danh sách Lender, hai PDF theo quyền, thao tác xác nhận xem đúng phiên bản, quyết định ngoại lệ, dashboard, proof và SSE preview. Detail ngoài scope hiện chỉ trả bản tóm tắt. Khi mở rộng giữ nguyên ranh giới dữ liệu và quyền thao tác.
- Worker đã tách evaluate và report, có `REPORT_PENDING`. Bản hiện tại tạo báo cáo theo quy tắc, AI đã có adapter cho diễn giải khi phát hành lại. Cần trạng thái cho từng tác vụ và cơ chế tự xếp việc diễn giải AI khi bật tính năng.
- ABI hiện có đầy đủ mã lý do cơ bản. Luồng mới đã kiểm dưới sàn gọi Soroban local và nhận `FHS_FLOOR`. Mọi hồ sơ mới đều qua contract theo yêu cầu mới nhất. Mục TH3 trong tài liệu đính kèm chỉ áp dụng khi đọc hồ sơ cũ có bằng chứng bỏ qua evaluate.
- Hình minh họa định hướng bố cục. Network, mã giao dịch, tài liệu, thời điểm và số liệu hiển thị theo dữ liệu được xác nhận. Mức độ sẵn sàng Stellar Testnet cần audit riêng.

## Phase và bàn giao

| Phase | Owner | Đầu ra và điểm dừng |
|---|---|---|
| 0. Chốt thiết kế | Leader | Review bộ tài liệu này, xác nhận SHA và quyền. Chốt `READY REMAKE-CONTRACT` cùng fixture cho từng trạng thái. |
| 1. Làm song song | Web, Backend, Blockchain | Web làm danh sách/chi tiết Admin bằng fixture. Backend làm danh sách đọc và view detail. Blockchain đối chiếu bằng chứng từng loại, báo `READY REMAKE-PROOFS`. |
| 2. Nối dữ liệu | Backend, Web, iOS | Sau `READY REMAKE-API`, Web nối Admin và tái sử dụng component cho Lender. iOS nhận mapping và payload dành riêng cho Borrower. Blockchain nhường lượt cho iOS nếu chỉ chạy tối đa ba worker với Leader. |
| 3. Nghiệm thu | Leader | Review từng diff, merge phần proof/schema nếu có trước Backend, sau đó Web và iOS. Migrate DB demo và chạy checklist trên cùng mã hồ sơ. |

Web là nhánh chính. Chọn Antigravity Web, Codex Backend và Codex Blockchain theo worktree đã có. iOS vào lượt kế tiếp. Mỗi worker ghi SHA, file, test đã chạy, giới hạn và trạng thái READY/BLOCKED trong bàn giao. Web và iOS gửi ACK khi đã thử fixture/API đã chốt. Leader chịu trách nhiệm review và merge.

Trạng thái hiện tại: đã bắt đầu lượt một theo xác nhận của Bằng. Các nhánh `remake-web`, `remake-backend`, `remake-blockchain` chạy riêng dưới `/private/tmp/fintrust-remake.Wcn5Sx`. Nhánh tích hợp chuẩn bị từ cùng SHA, phiên demo đang chạy vẫn tách riêng. iOS chờ hợp đồng dữ liệu dành cho người vay.

Fixture đầu vào: [remake.fixture.json](remake.fixture.json). Dùng cho dữ liệu giả trong phát triển giao diện. Backend chốt lại DTO khi phát READY REMAKE-API.
