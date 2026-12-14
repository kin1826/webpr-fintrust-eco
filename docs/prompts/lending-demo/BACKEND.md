CODEX(BACKEND)

## 1. Mục tiêu

Triển khai Backend, PostgreSQL, hợp đồng API v2 và smoke cho `fintrust-lending-demo-01`. Vai trò này phụ trách `BE-01` đến `BE-06`, xuyên suốt đợt A và B. Bắt đầu `BE-01`, sau đó làm phần độc lập có đủ đầu vào. Đọc bảng phụ thuộc trước khi mở mỗi hạng mục.

## 2. Ngữ cảnh và đầu vào

- Worktree `/Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-codex`, nhánh mới `feat/lending-demo-backend`, baseline chung `6ee7f27`. Đọc `../fintrust-pr/AGENTS.md`, `../fintrust-pr/docs/leader/fintrust-lending-demo-plan.md` và `fintrust-lending-rules.md` cùng thư mục kế hoạch. Đọc contract v2 hiện có, migrations, các service `applications-v02`, `application-reports-v02`, `application-access-v02`, `lender-floor-v04`, `score-v04`, `score-engine-v04`, `catalog-v02`, `disbursements-v02` và jobs blockchain.
- Kiểm lại `pwd`, sạch/bẩn, HEAD, ancestor. Worktree có thể còn diff `docs/prompts/CODEX.md` trước run. Giữ nguyên file đó. Nếu baseline không chạm đường dẫn dirty, có thể chuẩn bị nhánh mới giữ nguyên diff. Nếu gặp xung đột hoặc quyền metadata thiếu, ghi `BLOCKED` phần Git, tiếp tục nghiên cứu và draft phạm vi Backend. ACK đầu phiên với tình trạng thực tế.

## 3. Phạm vi và trình tự

1. **BE-01.** Công bố bản hợp đồng HTTP `lending-demo-api-v1` gồm state/DTO, OpenAPI, API đang tái sử dụng, mã lỗi, fixture theo quyền và điều kiện migrate. Chốt interface với `lending-rules-v1` trước khi cố định schema và DTO phụ thuộc. Tách rõ trạng thái hồ sơ, outcome, quyết định, payout và khoản vay. Gửi draft sớm để Leader và Blockchain review.
2. **BE-02.** Thêm migration dữ liệu và policy bất biến. Lưu FTS cùng thành phần và version. Gộp nghĩa vụ có provenance, chống tính trùng. Khóa một application mở trên borrower trong giao dịch, giữ retry key, chốt version và snapshot. Trả 409 `APPLICATION_IN_PROGRESS` cùng câu trong kế hoạch. Hỗ trợ wizard draft/publish/hide/version và policy sync. Lưu consent với bản policy/người xác nhận; gợi ý cũ hết hiệu lực khi thay đầu vào.
3. **BE-03.** Đủ sàn gọi Contract. PASS tự duyệt FinTrust. FAIL và dưới sàn đi Admin, TH3 bỏ qua `evaluate`. Phân loại lỗi RPC/dữ liệu và retry/đối soát. Lưu decision source và audit. Tạo hai góc xem báo cáo theo quyền, gọi Gemini bằng dữ liệu demo có cấu trúc, có template fallback và metadata nguồn. Trước chuyển giao Lender chỉ thấy thông báo đang phân tích. Admin và ngân hàng từ chối phải có lý do. Thử quyền PDF theo role và tenant.
4. **BE-04.** Duyệt tự động cho cả PASS và ngoại lệ trong phạm vi ủy quyền. Manual cần quyết định của ngân hàng. Bám bước chấp thuận điều khoản. Dùng Bank simulator trả kết quả, reconcile khi UNKNOWN. Xử lý thành công trong giao dịch gồm payout, lịch, khoản vay, commission 50 bps, audit và outbox. Chờ dữ liệu nghĩa vụ/FTS sẵn sàng rồi mở khóa nộp thêm. Giữ hash bằng chứng hồ sơ/lifecycle theo ABI đã chốt.
5. **BE-05.** Trả tay, lịch/biên nhận, AutoPay 19.000 ₫ mỗi khoản được đăng ký, kích hoạt sau phí/ủy quyền. Nhắc 3/1 cho Free, thêm 10/5 và thiếu số dư cho AutoPay. Chống thanh toán và thông báo trùng. Ghi trễ ngày nghiệp vụ theo kỳ, proof outbox, recompute khi phát sinh/trả bù/tất toán. Giữ lịch sử và chặn job AutoPay của kỳ đã trả.
6. **BE-06.** Dashboard, `.xlsx` đúng tenant và role, pause/stop tổ chức. Kiểm điều kiện stop khi không còn hồ sơ/khoản vay đang xử lý. Bàn giao runbook cục bộ, seed và smoke end-to-end. Hỗ trợ integrated QA trước khi M4 đóng.

## 4. Quyền file

Sửa `services/api/`, `supabase/`, `packages/contracts/v0.2/`, smoke/runbook thuộc Backend và report `reports/codex/`. Giữ phần code Rust, Web, iOS, tài liệu chung ở chế độ đọc. Báo Leader trước khi đổi lockfile dùng chung hoặc DTO đã xác nhận. Không gọi agent phụ, không đụng file prompt đang sửa dở, không chạy migration hosted trong phạm vi phiên cục bộ.

## 5. Hợp đồng

API `lending-demo-api-v1` trên v2, ABI `lending-rules-v1` và bảng quyết định trong kế hoạch. Contract dùng dữ liệu tổng hợp demo và mã opaque. Dùng tiền nguyên VND, ID nguồn và khóa idempotency có định nghĩa. Tách lỗi kỹ thuật khỏi FAIL nghiệp vụ. Giữ lookup và client lịch sử hoạt động. Chép giá trị cần chốt vào contract của worktree, không để consumer phải suy ra từ code.

## 6. Bàn giao

Mỗi BE gửi `READY <mốc>` với runId, commit/diff, branch, đường dẫn contract, profile chạy, cổng API cục bộ, fixture IDs, kết quả test, dữ liệu đã migrate và lỗi còn mở. Ghi report riêng, có cách tái tạo. Giữ bí mật ở server env, ghi tên biến cần thiết. Nếu quyền ghi Git bị chặn, báo Leader với diff và output test để review.

## 7. Nghiệm thu

Chạy unit floor/proof có sẵn, migration từ DB trống và dữ liệu đã từng chạy v0.4, smoke mới cho D01–D11 thuộc Backend. Chứng minh hai yêu cầu song song vào hai gói khác nhau chỉ nhận một hồ sơ, lúc callback gửi lại không nhân đôi commission/khoản vay/lịch trả, Gemini 429 vẫn tạo PDF, TH3 có 0 lần `evaluate`, Staff/tenant khác bị từ chối endpoint ngoài quyền. Bằng chứng event on-chain ghi rõ local hay Testnet.

## 8. Phụ thuộc và blocker

Sau `BC-01`/`BC-02` kiểm ABI và vector rồi ACK. Có thể làm migration, HTTP fixture, report template, simulator cục bộ và role matrix trong lúc chờ. Dừng đúng nhánh việc nếu sai worktree, diff ngoài phạm vi có nguy cơ bị ghi đè, contract thiếu dependency hoặc quyền môi trường chưa đủ. Tiếp tục phần độc lập. Tín hiệu bàn giao không mở công việc ngoài prompt. Leader duyệt trước tích hợp chung.
