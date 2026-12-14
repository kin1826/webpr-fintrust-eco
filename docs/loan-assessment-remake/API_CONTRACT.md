# Hợp đồng đề xuất REMAKE-V1

- `GET /api/v2/admin/applications?q=&status=&organizationId=&from=&to=&mode=&sort=&cursor=&limit=`: toàn bộ hồ sơ đã gửi mà chính sách đọc Admin cho phép. Response envelope hiện có, data `{items,nextCursor,summary:{total,byStatus}}`. Summary là count cùng scope và filter đang áp dụng. Dùng cursor ổn định theo thời điểm nộp/id. Không thêm điều kiện phải có báo cáo hoặc chờ xét ngoại lệ.
- Item `{id,submittedAt,updatedAt,status,borrower:{displayName},lender:{id,name},package:{name,version},amountVnd,termMonths,ftsAtSubmission,contract:{status,policyVersion,txHashShort}}`. Những trường phụ thuộc xử lý có thể null. Logo/avatar chỉ có nếu nguồn được phép.
- Mở rộng `GET /api/v2/admin/applications/:id` tương thích response cũ. View đề xuất `{application,summary,progress,assessment,documents,blockchain,timeline,loan,commission,availableActions}`. Backend chốt scope đọc: dữ liệu tóm tắt và chi tiết/PDF/quyết định theo quyền hiện có, không mở rộng quyền đọc nhạy cảm chỉ vì có list mới.
- `assessment` có `contractStatus,policyVersion,snapshotRevision,fts,checks,reportStatus,aiStatus,reportSource,explanation`. Check có `code,label,description,actual,requirement,executor,status,reasonCode`. Giá trị từ snapshot đã khóa. Progress và timeline có id, phase, status, occurredAt, actor, from/to, nội dung và tham chiếu tài liệu/proof khi có.
- Dùng metadata và route xem/tải hai PDF đang có; route quyết định, viewed gate, idempotency và API preview giữ tương thích. SSE là tín hiệu invalidate/refetch theo mã hồ sơ. Cursor/reconnect và fallback poll, không gửi PII trong stream.
- Lender và Borrower dùng route hiện tại. Mọi phần bổ sung phải được lọc theo vai trò tại Backend. Fixture gồm vừa nộp, contract đang xét, có kết quả đang chờ báo cáo, AI đang tạo, PASS AUTO, FAIL ngoại lệ, dưới sàn đã chạy, legacy chưa chạy, payout lỗi và giải ngân. Chốt field/enum với Web trước khi nối live.

## Tra cứu và xác minh dữ liệu tài chính

- `GET /api/v2/admin/lookup-requests?q=` và `GET /api/v2/admin/lookup-sources?q=` dành cho Admin. Danh sách nguồn chỉ trả khách hàng đã phát sinh khoản vay, kèm ngân hàng đủ điều kiện và cờ `supportsLookup`.
- `POST /api/v2/admin/lookup-requests` nhận `{borrowerId,bankId,scopes,purpose}`. Backend kiểm nguồn và hỗ trợ `Idempotency-Key`. Hồ sơ cụ thể dùng `GET /api/v2/admin/applications/:id/lookup-requests`, có kiểm quyền thẩm định.
- `GET /api/v2/borrower/lookup-requests` trả lịch sử của người đăng nhập. `POST /api/v2/borrower/lookup-requests/:id/consent` nhận `{decision}` với `GRANT`, `DENY` hoặc `REVOKE`. Phạm vi gồm `INCOME`, `EXPENSES`, `SAVINGS`, `RESERVE`, `DEBT` và `PAYMENT_HISTORY`.
- Bản ghi trả trạng thái tra cứu, trạng thái quyền, thời hạn, nguồn, trường bổ sung và lịch sử xử lý. Hồ sơ tự động có `rounds` gồm số vòng, FTS, kết quả, revision và `proofTxHash`/`proofNetwork` khi đã xác nhận. Hai vòng giữ cùng phiên bản chính sách. Bản chụp vòng 2 gắn với yêu cầu đã cấp quyền của chính hồ sơ.
