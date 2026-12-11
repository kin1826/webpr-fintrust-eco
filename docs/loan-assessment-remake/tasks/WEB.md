WEB
Làm trong fintrust-worktree-web-lender-floor, nhánh feat/remake-assessment-web từ 988c492. Đọc AGENTS.md và docs/loan-assessment-remake ở repo chính fintrust-pr. Bắt đầu sau khi Leader phát READY REMAKE-CONTRACT. Chỉ sửa apps/web. Giữ Admin shell, doanh thu, so sánh AI và PiP đang có.

1. Làm danh sách mới theo DESIGN_SPEC và WIREFRAMES. Card ngang giống mẫu về thứ tự trường. Tách danh sách đọc khỏi /admin/review-queue, giữ trang chi tiết theo mã. Nối query search/filter/sort/cursor, count từ API, tải lỗi/rỗng, giữ state khi quay lại. Làm fixture đủ trạng thái trong API_CONTRACT trước.
2. Làm header, thanh 6 mốc và 6 tab theo đặc tả. Làm chắc phần Thẩm định trước, render từng rule từ DTO, phân biệt khối chờ Smart Contract, PDF và AI. Bật SSE invalidate/refetch hoặc polling theo WORKFLOW. Không chặn toàn trang khi chỉ một nhóm còn đang xử lý.
3. Tái sử dụng PDF viewer và hành động quyết định. Chốt dữ liệu nào đủ để hiện bản ghi/tài liệu ở từng tab. Hiện đúng ai giao cho ai và gửi gì, phân biệt gửi với tiếp nhận. Giữ xác nhận đã xem đúng version, quyền ngoại lệ và trạng thái idempotency.
4. Áp component chung cho Lender ở lượt sau khi Backend chốt quyền và payload. Hạn chế thay đổi ngoài chi tiết hồ sơ và trạng thái. Không để Admin-only fields lọt sang Lender.
5. Sau READY REMAKE-API, ACK schema và kiểm live các ca trong ACCEPTANCE_TEST. Bàn giao SHA, file, ảnh danh sách và 6 tab, ảnh chờ contract/AI, build/test và giới hạn. Không merge.
