# FinTrust v0.3 Backend

## BE-01 · Chốt đầu vào cho Blockchain

| Cấu hình | Giá trị |
| --- | --- |
| Mạng | Stellar Testnet |
| RPC | `https://soroban-testnet.stellar.org` |
| Network passphrase | `Test SDF Network ; September 2015` |
| Địa chỉ ký của Backend cho run `fintrust-v03-stellar-01` | `GCV2TUOHBX774MTL2J7NE3I4D3E7F4QNXXG6F4Y5KNJ7MMFD6IBOLH7S` |
| Phiên bản | `fintrust-proof-v1` |

Blockchain dùng địa chỉ công khai trên làm signer được cấp quyền khi triển khai contract. Backend quản lý khóa từ cấu hình runtime riêng cho Testnet. RPC và các trạng thái giao dịch theo tài liệu Stellar. [Gửi giao dịch](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/sendTransaction) · [Đọc trạng thái giao dịch](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getTransaction)

`POST /api/v2/borrower/applications` đi qua `phase06-routes-v02.mjs` và `createApplicationsService`. Điểm tích hợp nằm trong callback idempotency của transaction hiện có. Tạo bằng chứng sau khi hồ sơ được insert và enqueue trong cùng transaction. Retry của cùng `Idempotency-Key` trả phản hồi đã lưu.

`fintrust.outbox_jobs` đã có trạng thái, thời điểm chạy lại, lease và số lần thử. Runtime có quyền đọc, insert và update bảng này. Migration v0.3 dùng lại hàng đợi và bổ sung quyền cần thiết trên bảng bằng chứng cho `fintrust_runtime`. `fintrust_migrator` sở hữu schema và áp dụng migration.

Snapshot v1 cố định gồm `packageVersion`, `amountVnd` ở dạng chuỗi thập phân và `termMonths` ở dạng số nguyên. `packageVersion` là số phiên bản công khai của gói. Các mục được lưu trong PostgreSQL tại lúc nộp. Trên contract chỉ gửi `proof_ref` ngẫu nhiên 32 byte, phiên bản số `1` và SHA-256 có salt. FHS, danh tính, tài khoản ngân hàng, PDF, ID hồ sơ, snapshot và salt chỉ ở PostgreSQL hoặc hệ thống Backend hiện có.
