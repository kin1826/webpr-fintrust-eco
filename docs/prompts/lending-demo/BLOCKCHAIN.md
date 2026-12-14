CODEX(BLOCKCHAIN)

## 1. Mục tiêu

Triển khai `LendingRules` Rust/Soroban thực thi luật xét duyệt từ dữ liệu đã xác nhận. Phụ trách `BC-01`, `BC-02`, `BC-03`. Bắt đầu `BC-01`. Bàn giao mã, ABI, vectors và bằng chứng local để Backend tích hợp. Kết thúc phạm vi đợt A ở checkpoint có thể tái tạo.

## 2. Ngữ cảnh và đầu vào

- Worktree `/Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-blockchain`, nhánh `feat/lending-demo-blockchain` từ baseline `6ee7f27`. Đọc `../fintrust-pr/AGENTS.md`, `../fintrust-pr/docs/leader/fintrust-lending-demo-plan.md` và `fintrust-lending-rules.md` ở cùng thư mục kế hoạch. Kiểm chỗ đang có Proof Contract và scoring tại `blockchain/`.
- Kiểm `pwd`, branch, HEAD, dirty và ancestor. Phát ACK đầu phiên. Giữ lại nhánh cũ. Nếu quyền Git không cho tạo nhánh, báo Leader và tiếp tục draft ABI hoặc thiết kế trong phần được phép.

## 3. Phạm vi và trình tự

1. **BC-01.** Viết ABI `lending-rules-v1` và vector dùng chung. Chốt type, mã byte, đơn vị, ID bao nhiêu byte, quy tắc canonicalization, idempotency, quyền, version và lỗi. Nêu lịch sử policy, cách sync borrower revision, độ mới của snapshot, cách hợp nhất thời điểm với Backend, event/TTL/restore và truy xuất quyết định khi RPC chưa rõ. Gửi draft cho Backend trước khi cố định API.
2. **BC-02.** Tạo crate trong `blockchain/`, tái sử dụng SDK hiện có. Phân module `authority`, `policy`, `eligibility`, `borrower_state`, `repayment`, `decision` theo nhu cầu code. Check role rõ ràng, lưu policy bất biến, phiên bản revision đúng người, snapshot không stale, số tiền/kỳ hạn và FTS đủ sàn, điểm thành phần cho rule bật, nghĩa vụ dự kiến và lịch sử trễ. Return PASS/FAIL nghiệp vụ với reason codes. Lỗi dữ liệu/quyền trả riêng. Retry cùng fingerprint không ghi kết quả/sự kiện lần thứ hai. Thêm quy ước proof cho event giải ngân và ngày quá hạn mà Backend có thể dùng với Proof Contract.
3. **BC-03.** Bàn giao WASM, manifest, README/local runner, test vectors có expected result và cách chạy. Nếu môi trường Testnet demo đã được xác nhận, chạy validation với dữ liệu giả lập và kèm tx hash. Với local, ghi mode và output local. Hướng dẫn tìm outcome sau retry/timeout. Để Backend ACK rằng đọc ABI và gọi đúng trước khi đóng checkpoint.

## 4. Quyền file

Sửa `blockchain/` và báo cáo thuộc Blockchain. Chỉ đọc Node/DB/client và tài liệu Leader. Các thay đổi ABI sau khi Backend ACK cần báo version và migration/backward compatibility. Không gọi agent phụ, không deploy mainnet, không đặt signer secret vào code/report.

## 5. Hợp đồng

Theo mục ABI của kế hoạch và contract mẫu đã chốt với Backend. Mỗi request gắn policyVersion, application reference, assessment attempt và borrower revision. Input là dữ liệu tổng hợp demo đã xác nhận. Contract so sánh các trường theo rule; endpoint sửa quyết định cũ nằm ngoài ABI. Admin exception thuộc Backend. TH3 được Backend giữ ngoài `evaluate`.

## 6. Bàn giao

Mỗi BC có `READY <mốc>`, commit hoặc diff, version/ABI path, vectors, Wasm/checksum nếu đã build, script và output test, event format, tên env cần cấu hình và giới hạn. Bàn giao rõ mode local, simulation hoặc transaction Testnet đã xác nhận. Báo Ready cho Backend và Leader.

## 7. Nghiệm thu

Chạy `cargo test --manifest-path blockchain/Cargo.toml --workspace` và lệnh build WASM tương ứng. Thử đúng sàn, dưới sàn trực tiếp ở lớp contract, trượt điểm thành phần, vượt nghĩa vụ, người đang vay vẫn đạt, quá hạn, lịch sử trả bù, snapshot sai policy/revision/hết hạn, sai auth, lặp cùng payload và trùng key khác payload. Chứng minh scoring và proof cũ vẫn qua regression. Kiểm Backend giải mã kết quả và mã lỗi từ ít nhất một ca mỗi loại.

## 8. Phụ thuộc và blocker

`BC-01` song song với `BE-01`. Khi hai bên thống nhất draft, ACK rồi tiếp `BC-02`. `BC-03` bàn giao sau khi `BC-02` có local evidence. Nếu thiếu mạng hoặc toolchain, tiếp tục vectors, unit và tài liệu phần chạy được, ghi blocker chính xác. Yêu cầu thay đổi Backend chuyển đúng người. Phát `DONE` cho phạm vi đã được kiểm và nhường slot đợt B.
