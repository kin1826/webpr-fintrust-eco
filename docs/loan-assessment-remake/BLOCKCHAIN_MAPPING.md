# Nguồn bằng chứng Blockchain

| Nghiệp vụ | Nguồn và cách hiển thị |
|---|---|
| Đăng ký bản policy, xét duyệt | LendingRules và bằng chứng đồng bộ/evaluate. Mapping policy ref, snapshot revision, attempt, fingerprint, reason code. Hiện local nếu Soroban local. |
| Hồ sơ vay, giải ngân, các event sau giải ngân | Đọc proof hiện có theo hồ sơ/khoản vay. Từng loại có proof thực và tình trạng độc lập. Hiện “Chưa có bằng chứng” khi nguồn chưa được tích hợp hoặc thiếu bản ghi. |
| Quyết định ngoại lệ, hoa hồng, thanh toán, quá hạn, trả bù, tất toán | Dùng DB/audit làm nguồn nghiệp vụ. Chỉ hiện blockchain proof nếu có record thực cho event tương ứng. Worker Blockchain bàn giao bảng coverage thực và khoảng trống cùng lý do. |
| Định danh, tài chính chi tiết, PDF, diễn giải | Off-chain theo RBAC; chỉ dùng commitment/hash nếu cơ chế proof hiện có yêu cầu. |

Tách TX PENDING/CONFIRMED/FAILED/UNKNOWN với PASS/FAIL nghiệp vụ. Hash, method, ledger và event lấy từ ABI/receipt thật. Không dùng fingerprint thay tx hash. Gắn link Explorer khi biết network và hash hợp lệ. Bằng chứng Testnet cần tx hash đã xác nhận và đối chiếu nội dung. Với dữ liệu cũ thiếu bằng chứng, hiển thị NOT_EXECUTED hoặc UNKNOWN theo nguồn. Chưa có yêu cầu đổi ABI hoặc redeploy trong lượt UI trừ khi audit nêu blocker cụ thể và Leader duyệt.
