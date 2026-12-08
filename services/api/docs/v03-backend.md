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

## Checkpoint BE-03 · Mốc kiểm thử thứ nhất

Migration nâng cấp DB riêng đã seed v0.2. Ba test digest, mock và transaction PostgreSQL đạt. Smoke HTTP mock đạt và giữ cùng hồ sơ khi gửi lại `Idempotency-Key`. Smoke Testnet trên cổng API riêng `4435` quan sát `PENDING` rồi `CONFIRMED`. Hai lần chạy thử ban đầu chỉ tới `PENDING` do khác biệt biểu diễn hash và kiểu XDR trong SDK. Adapter đã cập nhật hai chỗ đó và lần chạy cuối xác nhận thành công.

| Dữ liệu mẫu | Giá trị |
| --- | --- |
| Hồ sơ thử | `4876a595-7455-4fa2-bad4-84f8d88845f5` |
| Contract ID | `CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND` |
| Transaction hash | `38681c40628ccc2bd8f31ed72c59b20ef6b340229e6c1c1068735fe038cb7440` |
| Proof ref | `0b4df303f62b77700bf00f371ebab011432e91504c6206e4f9ceaa4251339cd9` |
| Proof version | `1` |
| Digest | `8041dff0b47e19a58634bf29c13d50e18e5b56950656d5341587d5a688a8cf5c` |
| Ledger | `6140532` |
| Thời điểm API xác nhận | `2026-12-08T10:38:34.463Z` |

Chạy lệnh smoke Testnet ở trên để tạo hồ sơ thử mới, hoặc dùng các giá trị trong bảng với ba lệnh đối chiếu. Checkpoint Blockchain `805f73e424911c8c821a02a501dd661ac0c6ef96` xác nhận ABI và deployment dùng cho lượt kiểm này.

## Checkpoint BE-04 · Retry và khởi động lại

Worker lưu transaction hash, signed envelope và cửa sổ hiệu lực trong PostgreSQL trước khi gửi. Lease kéo dài 90 giây và được gia hạn lúc chuẩn bị gửi. `attempts` làm điều kiện cập nhật để worker cũ mất lease không ghi đè kết quả. Khi RPC tạm lỗi, backoff tối đa 30 giây với ngân sách 24 lượt. Mỗi lượt khôi phục hỏi `getTransaction` theo hash đã lưu. Nếu Stellar chưa ghi nhận và envelope còn hiệu lực, worker chỉ gửi lại nguyên envelope. Nếu đã hết hiệu lực, worker đọc contract và chỉ cho phép ký mới khi bản ghi thiếu và RPC còn đủ lịch sử cho toàn bộ cửa sổ giao dịch. Khi lịch sử thiếu, worker giữ hash và báo `FAILED` để đối chiếu. Chỉ xác nhận sau `SUCCESS` và digest đọc lại khớp.

```sh
node --test services/api/test/blockchain-proof-v03.test.mjs
FINTRUST_BLOCKCHAIN_MODE=testnet FINTRUST_SMOKE_SCENARIO=restart node services/api/test/smoke-blockchain-v03.mjs
```

Smoke `restart` chặn RPC qua cổng loopback thử, nộp hồ sơ và kiểm DB có hồ sơ với `PENDING` và job `RETRY/PREPARE_UNAVAILABLE`. Sau khi kết nối lại Testnet, tiến trình thử dừng bằng `SIGKILL` ngay sau khi RPC nhận envelope. Test tua nhanh lease của riêng job đó trong DB thử để khởi động Backend mới và đối chiếu cùng hash. PostgreSQL giữ một hồ sơ, một bằng chứng và một outbox job. Ca test lease độc lập chứng minh worker khác phải chờ lease và worker cũ mất lease không thể checkpoint hoặc gửi.

| Bằng chứng BE-04 | Kết quả |
| --- | --- |
| Hồ sơ thử | `a404f0c4-5695-4f1e-8e9c-05a6dac04365` |
| Hash lúc bị dừng và sau phục hồi | `9138f7b8d3c3cbce2ea2f1b95aece6dde790422c8e97d9127c14cf083051f532` |
| Ledger và số lượt xử lý | `6142106`, 4 lượt gồm lỗi RPC và phục hồi |
| Proof ref | `d5c92acc913f9e4a334fef8e5f43ad7c0f722919a7c2e98ea385f3af7dcf34ec` |
| Digest đọc lại | `7d7bd52f040a039dcda03e8d12b708fed04699335253c830cdd4896463fff6af` |
| Kết quả sau restart | `CONFIRMED`, `idempotencyReplay=true`, `persistedDuringOutage=true` |

Blockchain có thể dùng hash, mã bằng chứng và digest trên với các lệnh đối chiếu Testnet trong tài liệu này. Lượt ghi lặp request và phục hồi chỉ tạo một event nghiệp vụ `proof_recorded` cho hồ sơ mẫu.

## Checkpoint BE-05 · DTO và hồi quy

[Mẫu JSON cho Web và iOS](v03-blockchain-proof-examples.json) chứa các trường được trích từ hồ sơ chi tiết cho `PENDING`, `CONFIRMED`, `FAILED`, hồ sơ cũ và chế độ tắt. Vị trí trường tùy endpoint.

| Endpoint | Vị trí và điều kiện |
| --- | --- |
| `GET /api/v2/borrower/applications/:id` | `data.application.blockchainProof` cho người nộp hồ sơ |
| `GET /api/v2/lender/applications/:id` | `data.blockchainProof` cho Owner/Manager đúng tổ chức hoặc Staff đang được phân công |
| `GET /api/v2/admin/applications/:id` | `data.blockchainProof` khi Admin có review scope. Admin ngoài scope tiếp tục nhận trạng thái hồ sơ và audit rút gọn |

Khi tích hợp bật, hồ sơ cũ chưa có bằng chứng trả `blockchainProof: null`. Khi tắt tích hợp, phản hồi bỏ trường. `txHash` có thể hiện diện khi `PENDING` hoặc `FAILED` nếu worker đã checkpoint envelope. `confirmedAt` chỉ có sau khi xác nhận. Mọi trạng thái nghiệp vụ tiếp tục dùng trường `status` của hồ sơ.

| Kiểm thử | Kết quả |
| --- | --- |
| Quyền DTO | Người vay khác, tổ chức khác và Staff chưa được giao nhận `404`. Admin ngoài scope chỉ nhận audit/trạng thái rút gọn. Các vai trò có quyền cùng thấy đúng `PENDING`, `CONFIRMED`, `FAILED` và `null` cho hồ sơ cũ |
| Idempotency | Hai request cùng khóa và payload trả cùng mã hồ sơ. PostgreSQL có một hồ sơ mới, một bằng chứng và một outbox job |
| Hồi quy v0.2 khi `off` | `npm run smoke:auth:v02` đạt Auth, tổ chức, thành viên và gói, onboarding/FHS, nộp/PDF/xét duyệt, chi trả và biên nhận |
| Migration v0.2 trên DB đã seed | `SEED_BEFORE_MIGRATION_008=1 bash scripts/smoke-postgres-v02.sh` đạt. Seed lặp và restart giữ fingerprint `1:1:1:2:10:30000000` |
| Runbook BC-04 | Kiểm RPC khỏe, WASM hash `2056e6ef1bf823ccd4530ca9525bcfafeb0e228ebd66517f661e09616d77554a`, đúng event và đọc lại đúng digest BE-04. Proof lưu tại ledger `6142106`, live-until `6263065` lúc kiểm ở ledger `6142147` |

Kiểm hồi quy dùng `FINTRUST_BLOCKCHAIN_MODE=off`, `PG_BIN` trỏ thư mục PostgreSQL 17.4 và `PSQL_BIN` trỏ `psql`. Từng script khởi tạo cụm PostgreSQL riêng. Runbook Blockchain ở commit `a53b0f0b22d0a5c757fa917829283f8db41c04b3`. Proof của Backend còn live ở lượt kiểm này, nên đối chiếu dưới dạng đọc công khai và kiểm TTL.

## Demo BE-06 · Cách chạy

Từ worktree Backend, nạp cấu hình runtime Testnet và hai URL PostgreSQL Unix socket thử như mục trên, rồi chạy.

```sh
FINTRUST_SMOKE_PORT=4435 bash services/api/test/demo-blockchain-v03.sh
```

Lượt `normal` nộp hồ sơ mới và gửi lại cùng `Idempotency-Key`. Script kiểm cùng mã hồ sơ, một hàng hồ sơ, một hàng bằng chứng và `PENDING` chuyển `CONFIRMED`. Lượt `outage` nộp hồ sơ trong lúc RPC từ chối kết nối. Script kiểm hồ sơ và bằng chứng đã ghi PostgreSQL, API trả `PENDING` và outbox đặt retry. Backend khởi động lại với RPC Testnet và xác nhận hồ sơ ban đầu. Mỗi lượt in mã hồ sơ, transaction hash, ledger, mã bằng chứng và digest để đối chiếu với các lệnh Stellar ở trên.

### Kết quả bàn giao BE-06

Đã chạy lại sau khi xác minh `READY BC-06` tại commit `c0dd17906e960a93649ea8bb848304cc2d84ab49`. Hai hồ sơ dùng cùng contract đã duyệt và đều chuyển từ `PENDING` sang `CONFIRMED`. Đối chiếu bằng Stellar CLI cho thấy mỗi giao dịch thành công, có đúng một event `proof_recorded` và `get_proof` trả digest khớp PostgreSQL.

| Ca demo | Hồ sơ, transaction hash và ledger |
| --- | --- |
| Nộp mới | `64aa95f4-d7e9-4df1-92cf-cd7294396c57` · `55395fe74fb3d3db88c95209252f5c6a3474c008a7d385ffae3237e7f75d666e` · `6142189` |
| Gửi lặp | Cùng hồ sơ `64aa95f4-d7e9-4df1-92cf-cd7294396c57`, một hàng hồ sơ và một bằng chứng. API trả lại kết quả của request đầu |
| RPC gián đoạn rồi phục hồi | `ff11c840-756e-4b6b-9196-15c6484f5b97` · `1657d65c3721891f547eca5f3a2eb3372e16eb45e48781026f936801d8623d34` · `6142191`. Hồ sơ đã lưu trước khi kết nối lại RPC, xác nhận sau ba lượt xử lý |

| Hồ sơ | Proof ref | Digest |
| --- | --- | --- |
| Nộp mới và gửi lặp | `4a96a19b7e50d969e6ea49be0d4ace20bea04eaf9d2a9a92037225dcb401ba6a` | `e799da968b9456f9cf42cb80651401d8ec98ebb552d121430800aa81eed3dc17` |
| RPC gián đoạn rồi phục hồi | `093967eb44b1cdd28b84bc047d5856def90c8b58d4b5ccdaab9fb2471b546113` | `5807ef2826649e25cc7e1e1ecbceb6ea50821c7586508f9f75984e7c40419ffd` |

Bộ test Backend v0.3 đạt 10/10 trên PostgreSQL thử. Kiểm hồi quy v0.2 và kiểm `off` trên DB đã nâng cấp đều đạt. Lỗi RPC trong demo dùng cổng loopback bị từ chối kết nối có kiểm soát. Lượt phục hồi xác nhận bằng RPC thật của Stellar Testnet.
