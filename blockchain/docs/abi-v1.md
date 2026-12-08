# ABI FinTrust Proof v1

`fintrust-proof-v1` dùng Stellar Testnet. Không tìm thấy prototype FinTrust trong các worktree, lịch sử Git tại `blockchain/` hoặc thư mục dự án lân cận. ABI này cụ thể hóa kế hoạch v0.3 từ baseline sản phẩm `0ebd218`. `anchor-remit-v5` là một dự án escrow riêng.

| Hàm | Tham số Soroban | Kết quả |
|---|---|---|
| `__constructor` | `writer: Address` | `Void`. Truyền địa chỉ tài khoản ký Testnet khi deploy. Quyền ghi gắn với địa chỉ này suốt vòng đời instance. |
| `record_proof` | `proof_ref: BytesN<32>, version: u32, digest: BytesN<32>` | `Void` khi ghi mới hoặc khi bản ghi hiện có có cùng digest. `Error(Contract, 1)` (`DigestConflict`) khi hash khác cho cùng cặp mã và phiên bản. |
| `get_proof` | `proof_ref: BytesN<32>, version: u32` | `Option<BytesN<32>>`. Trên wire, kết quả là `SCV_BYTES` dài 32 byte nếu có hoặc `SCV_VOID` nếu thiếu. |

`record_proof` yêu cầu authorization của `writer` cho nguyên bộ tham số, kể cả lần gọi lặp. Lỗi quyền do host Soroban trả về. `get_proof` công khai và không yêu cầu chữ ký của `writer`. Một RPC hoặc ledger error cần được xử lý riêng với kết quả `SCV_VOID`.

`proof_ref` là 32 byte ngẫu nhiên do Backend tạo. Backend dùng `version = 1` cho digest v1. ABI nhận toàn bộ miền `u32` và lưu từng cặp `(proof_ref, version)` độc lập. `digest` là 32 byte SHA-256. Trên XDR, hai giá trị byte dùng `SCV_BYTES` và `version` dùng `SCV_U32`. CLI nhận 64 chữ số hex cho mỗi tham số `BytesN<32>`, SDK gửi byte thô.

Mỗi lần ghi mới phát một contract event có topics theo thứ tự `[Symbol("proof_recorded"), BytesN<32>(proof_ref), U32(version)]` và data là digest dưới dạng `SCV_BYTES`. Lần gọi lặp thành công không phát thêm event. Đối chiếu cả Contract ID, topics và digest trên event khi kiểm tra giao dịch mới.

## Mã gọi cho Backend

```ts
const key = [xdr.ScVal.scvBytes(proofRef), xdr.ScVal.scvU32(version)];
const record = contract.call('record_proof', ...key, xdr.ScVal.scvBytes(digest));
const read = contract.call('get_proof', ...key);
```

Tạo và mô phỏng giao dịch chứa `record`, ký bằng tài khoản được cấu hình, gửi và đối chiếu transaction hash. Sau khi RPC báo giao dịch thành công, mô phỏng `read` và so sánh trực tiếp 32 byte trả về với digest đã lưu trong PostgreSQL. Event đã phát trước đây vẫn thuộc giao dịch ghi mới ban đầu khi một lần gọi lặp thành công.
