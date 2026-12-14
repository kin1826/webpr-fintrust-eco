CODEX(BLOCKCHAIN)
Làm trong fintrust-worktree-blockchain, nhánh feat/remake-assessment-proofs từ 988c492. Đọc AGENTS.md và docs/loan-assessment-remake/BLOCKCHAIN_MAPPING.md ở repo chính. Chỉ sửa blockchain và tài liệu ABI/mapping thuộc phạm vi.

1. Đối chiếu ABI/policy/receipt và rule mã FTS_FLOOR đến TERM. Gửi bảng chuẩn code → điều kiện/đơn vị → trường actual/threshold → nguồn PASS/FAIL/SKIPPED/UNKNOWN. Kiểm chính sách tắt rule, replay và thiếu dữ kiện.
2. Bàn giao ma trận coverage thực cho policy, intake, evaluate, ngoại lệ, payout, commission, kỳ trả, quá hạn, trả bù và tất toán. Mỗi mục có nguồn, network, contract/method nếu có, tx hash/proof/hash locator, trạng thái xác nhận và bằng chứng readback. Tách DB event và proof.
3. Chạy ca Soroban local và xác minh read-only Testnet với deployment hiện có nếu đủ quyền và có dữ liệu. Giữ rõ phần chưa xác minh. Nếu thấy thiếu adapter hoặc cần thay ABI/redeploy, báo BLOCKED hoặc đề xuất cụ thể cho Leader, chưa tự triển khai thay đổi rộng.
4. Bàn giao READY REMAKE-PROOFS kèm SHA, lệnh, kết quả thật và mapping mẫu cho Web/Backend. Không merge.
