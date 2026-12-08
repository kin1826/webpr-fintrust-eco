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

Snapshot v1 lấy bốn trường tại lúc nộp. JSON UTF-8 dùng đúng thứ tự `packageVersionId` (UUID công khai, chữ thường), `packageVersion` (số phiên bản nguyên), `amountVnd` (chuỗi chữ số thập phân) và `termMonths` (số nguyên). Dùng `JSON.stringify` không khoảng trắng. Trên contract chỉ gửi `proof_ref` ngẫu nhiên 32 byte, phiên bản số `1` và SHA-256. FHS, danh tính, tài khoản ngân hàng, PDF, ID hồ sơ, snapshot và salt chỉ ở PostgreSQL hoặc hệ thống Backend hiện có.

Digest nối chuỗi UTF-8 `fintrust:loan-proof:v1`, byte `00`, salt 32 byte và JSON chuẩn hóa. Test vector dùng salt `000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f` và JSON sau.

```json
{"packageVersionId":"8ff64106-220d-5552-a3fe-007319c0edda","packageVersion":1,"amountVnd":"12000000","termMonths":12}
```

SHA-256 kỳ vọng là `13c1e06cd7cc561e519ab94ba2654bc9ae2060dcc3f14c818cde9e79b876472a`.

## Chạy Backend thử

- Tạo PostgreSQL riêng với Unix socket trong thư mục thử, ví dụ cổng PostgreSQL `55433`. Dùng `supabase/bootstrap_demo_roles.sql`, bật `LOGIN` cho `fintrust_runtime` riêng trong cluster thử, áp dụng migration v0.2 và `supabase/seed.sql` bằng `fintrust_migrator`. Áp dụng tiếp `supabase/migrations/202612080001_v03_blockchain_proofs.sql` bằng `fintrust_migrator`. Migration giữ nguyên hồ sơ đã nộp và không tạo job hồi tố.
- Chạy `npm ci` từ root. Adapter Stellar Testnet dùng Node `>=22.12.0` theo SDK. Backend thử lắng nghe trên `127.0.0.1:4433` trong lệnh smoke.
- Chạy API bình thường qua `services/api/src/v02-server.mjs`. Chọn `FINTRUST_BLOCKCHAIN_MODE=off` (mặc định), `mock` để kiểm luồng local, hoặc `testnet` để ký và gửi. Ở chế độ Testnet, cấu hình `FINTRUST_STELLAR_CONTRACT_ID`, `FINTRUST_STELLAR_SIGNER_ADDRESS` và cấp `FINTRUST_STELLAR_SIGNER_SECRET` qua môi trường runtime. Có thể đặt `FINTRUST_STELLAR_RPC_URL` cho RPC Testnet HTTPS. Giữ khóa trong bộ lưu khóa runtime riêng của môi trường thử.

`FINTRUST_SMOKE_RUNTIME_URL` và `FINTRUST_SMOKE_MIGRATOR_URL` trỏ cùng cơ sở dữ liệu thử qua Unix socket, bằng hai vai trò tương ứng. Ví dụ khuôn URL `postgresql://fintrust_runtime@localhost/postgres?host=%2Fprivate%2Ftmp%2Fpg-v03&port=55433`. Script smoke khởi động API riêng và Supabase Auth giả lập cho phiên fixture, nộp lại cùng `Idempotency-Key`, sau đó chờ API cập nhật. `FINTRUST_SMOKE_PORT` đổi cổng API thử khi cần.

```sh
node --test services/api/test/blockchain-proof-v03.test.mjs
FINTRUST_BLOCKCHAIN_MODE=mock node services/api/test/smoke-blockchain-v03.mjs
FINTRUST_BLOCKCHAIN_MODE=testnet node services/api/test/smoke-blockchain-v03.mjs
```

## Đối chiếu Testnet

Đọc từ DB của hồ sơ thử để lấy `proofRef`, `proofVersion`, `digest` và `ledger`. Script smoke in các giá trị này cùng `applicationId` thử và `txHash`.

```sh
stellar tx fetch result --network testnet --hash "$TX_HASH"
stellar tx fetch events --network testnet --hash "$TX_HASH"
stellar --no-cache contract invoke --network testnet --id "$FINTRUST_STELLAR_CONTRACT_ID" \
  --source-account "$FINTRUST_STELLAR_SIGNER_ADDRESS" --send=no -- get_proof \
  --proof_ref "$PROOF_REF" --version 1
```

Kiểm trạng thái giao dịch thành công, một event `proof_recorded` có đủ contract, mã bằng chứng, phiên bản và digest, và kết quả đọc trả cùng digest. `blockchainProof` xuất hiện trên phản hồi chi tiết đã qua kiểm quyền. Trạng thái nghiệp vụ tiếp tục trả tại `application.status`.
