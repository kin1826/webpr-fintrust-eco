# FinTrust v0.3 · Backend và Stellar Testnet

Baseline mã sản phẩm `develop` tại `0ebd218`. Hai worker dùng worktree riêng. Codex Backend ở `fintrust-worktree-codex`, nhánh `feat/v03-backend-blockchain`. Codex Blockchain ở `fintrust-worktree-blockchain`, nhánh `feat/v03-stellar-contract`. Bằng phụ trách kiểm thử Web và iOS và giao riêng các chỉnh sửa giao diện khi cần.

## Baseline cho các phiên Web và iOS

Bốn worktree của Backend, Blockchain, Web và iOS dùng chung baseline mã Backend, Web và iOS từ `0ebd218`. Các worktree cũ, bao gồm thay đổi chưa commit, được lưu nguyên trong `../fintrust-worktrees-before-v03-2026-12-08/` tính từ repo chính.

- **Web**. Tại `fintrust-worktree-gemini`, chạy `npm run dev:api -w @fintrust/web -- --host 127.0.0.1 --port 5186 --strictPort`. Chọn mẫu trong trang Đăng nhập. [Web demo](http://127.0.0.1:5186/)
- **iOS**. Tại `fintrust-worktree-gemini-ios`, mở `apps/ios/FinTrust.xcodeproj`, chọn scheme `FinTrust`, bản `Debug` và một Simulator. Chọn Minh Anh trong **Tài khoản mẫu**.
- **Backend chung**. Hai client dùng `http://127.0.0.1:4421/api/v2/`, backend PostgreSQL tạm với dữ liệu và xác thực thử. Dùng cổng riêng khi worker chạy backend riêng để phát triển v0.3. [Kiểm tra backend demo](http://127.0.0.1:4421/api/v2/health)

## Mục tiêu và phạm vi

Nộp một hồ sơ mẫu qua API hiện có. Backend lưu hồ sơ trong PostgreSQL, gửi bằng chứng lên một smart contract Soroban trên Stellar Testnet, đọc lại và trả trạng thái xác nhận qua API. Dùng một hồ sơ mới để chứng minh trọn đường đi. Hồ sơ cũ và môi trường chưa bật tích hợp vẫn chạy theo hành vi hiện tại.

PostgreSQL giữ dữ liệu hồ sơ, FHS, CCCD, ngân hàng, PDF và trạng thái nghiệp vụ. Contract chỉ giữ mã bằng chứng ngẫu nhiên, phiên bản và hash. Khóa ký Testnet nằm ở runtime phía máy chủ. Hạn mức, chính sách vay on-chain, ví người dùng, token và chuyển tiền thuộc các lượt sau. Triển khai bằng tài khoản dự án Testnet và dữ liệu thử.

## Giao tiếp, dữ liệu và xử lý

| Lớp | Hợp đồng đề xuất cho worker |
|---|---|
| ABI Soroban | `record_proof(proof_ref: BytesN<32>, version: u32, digest: BytesN<32>)` và `get_proof(proof_ref: BytesN<32>, version: u32)`. Khởi tạo với địa chỉ ký được cấp quyền. Ghi cần authorization. Cùng cặp mã và phiên bản với hash y hệt trả kết quả thành công, hash khác trả lỗi xung đột. Mỗi bằng chứng mới phát một event ghi nhận. Chốt kiểu trả về, mã lỗi và đặc tả ABI trong commit contract. |
| Bằng chứng | Backend tạo `proof_ref` từ 32 byte ngẫu nhiên, độc lập với ID hồ sơ. Bản v1 dùng SHA-256 của tiền tố UTF-8 `fintrust:loan-proof:v1`, một byte `0x00`, salt ngẫu nhiên 32 byte và các byte JSON chuẩn hóa của snapshot lúc nộp. Chốt danh sách trường, loại dữ liệu, thứ tự và mã hóa cùng một test vector. Lưu snapshot cần đối chiếu, salt, hash và ánh xạ với hồ sơ trong PostgreSQL. Lược bỏ dữ liệu nhạy cảm khỏi snapshot bằng chứng. |
| Hàng đợi PostgreSQL | Kiểm có thể tái dùng `outbox_jobs` hiện có và giữ một nguồn hàng đợi. Tạo hàng bằng chứng duy nhất theo `(application_id, proof_version)` và enqueue trong cùng transaction nộp hồ sơ. Lưu network, Contract ID, trạng thái, số lần thử, transaction hash, ledger và thời gian xác nhận. Giữ lại thông tin cần đối chiếu khi Testnet mất dữ liệu hoặc RPC hết thời hạn lưu lịch sử. |
| Gửi và xác nhận | Worker lấy việc có lease, mô phỏng lời gọi, ký và gửi, rồi hỏi lại bằng transaction hash. Giao dịch chưa rõ kết quả cần được đối chiếu trước khi ký giao dịch thay thế. Xử lý giới hạn thử lại và backoff cho timeout hoặc RPC tạm lỗi. Một tiến trình chết giữa gửi và xác nhận phải khôi phục được. Báo xác nhận sau khi RPC báo thành công và đọc lại đúng hash từ contract. [Stellar gửi giao dịch](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/sendTransaction) · [Stellar đọc trạng thái](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getTransaction) |
| API cho Web và iOS | Thêm trường tùy chọn `blockchainProof` trong phản hồi chi tiết hồ sơ với quyền hiện có. `status` gồm `PENDING`, `CONFIRMED`, `FAILED`, kèm `network`, `contractId`, `txHash` và `confirmedAt` khi có. Hồ sơ chưa có bằng chứng dùng `null` hoặc bỏ trường theo DTO đã chốt. Trạng thái nộp và xét duyệt giữ hợp đồng v0.2. Chỉ công bố DTO cho Frontend sau khi backend kiểm đủ các trạng thái. |

## Hai lộ trình, sáu phase

| Phase | AI Blockchain · `blockchain/` | AI Backend · `services/api/`, migration và DTO |
|---|---|---|
| **1 · Chốt giao diện** | `BC-01` khảo sát prototype nếu có, commit ABI, kiểu lỗi và cách gọi. Gửi `READY BC-01` cho Backend. | `BE-01` audit đường nộp hồ sơ, outbox, quyền DB và cấu hình. Chốt network, địa chỉ ký công khai và phạm vi dữ liệu. Gửi `READY BE-01` cho Blockchain. |
| **2 · Xây phần độc lập** | `BC-02` viết contract, authorization, storage và event. Tự chạy unit test ghi/đọc, sai quyền, gửi lặp, hash xung đột và build WASM. | `BE-02` viết migration, enqueue nguyên tử, adapter mock và test vector. Làm phần DB trước. Phần encode/decode lời gọi chờ `BC-01`. Tự chạy test DB/migration và mock. |
| **3 · Nối Testnet** | `BC-03` cần `BE-01` để cấu hình đúng địa chỉ ký. Deploy Testnet bằng tài khoản dự án, ghi và đọc bằng chứng mẫu. Gửi `READY BC-03` kèm Contract ID và tx hash. | `BE-03` hoàn thiện worker với mock trước, sau đó nhận `BC-03` để nối Testnet. Gửi hồ sơ mẫu qua API, xác nhận và đọc lại bằng chứng. Gửi `READY BE-03` kèm cách tái hiện. |
| **4 · Xử lý sự cố** | `BC-04` sau khi Leader ghi `READY PHASE-03`. Kiểm TTL, quyền ký, đọc lại và cách deploy lại trên Testnet. Gửi `READY BC-04` kèm hướng dẫn phục hồi. | `BE-04` sau `READY PHASE-03`. Kiểm lease, retry, worker chết giữa chừng, giao dịch chưa rõ và tránh ký lại trước khi đối chiếu. Gửi `READY BE-04` với log/smoke đã làm sạch. |
| **5 · API và kiểm hồi quy** | `BC-05` tự hoàn thiện test phân quyền và dữ liệu ranh giới, sau đó dùng bằng chứng `BE-04` để kiểm event/hash trên Testnet. Gửi `READY BC-05`. | `BE-05` hoàn thiện DTO chi tiết cho các vai trò, dữ liệu hồ sơ cũ, chế độ tắt Stellar và test hồi quy. Dùng hướng dẫn `BC-04` để thử phục hồi trên môi trường demo. Gửi `READY BE-05` kèm DTO và mẫu test. |
| **6 · Demo và tài liệu** | `BC-06` cần `BE-05`. Đối chiếu bằng chứng của luồng tích hợp, chốt ABI, Contract ID, tx hash và tài liệu deploy lại. Gửi `READY BC-06` cho Backend và Leader. | `BE-06` chuẩn bị demo trong lúc chờ `BC-06`. Sau khi có tín hiệu, chạy lại luồng API → PostgreSQL → Stellar → API, đóng gói lệnh chạy và bằng chứng, gửi `READY BE-06` cho Leader. |

### Hai mốc Bằng kiểm thử

1. **Sau Phase 3.** Bằng nộp hoặc dùng lệnh tạo hồ sơ mẫu, kiểm trạng thái chuyển từ chờ sang xác nhận và đối chiếu transaction hash trên Testnet. Leader chuẩn bị sẵn endpoint, tài khoản mẫu và lệnh thử. Khi Bằng báo đạt, Leader ghi `READY PHASE-03` để cả hai worker đi tiếp. Nếu có lỗi, worker sửa trong phase hiện tại rồi Leader gửi lại bằng chứng.
2. **Sau Phase 6.** Bằng chạy demo cuối và kiểm ba tình huống chính gồm nộp mới, nộp lặp và RPC gián đoạn rồi hồi phục. Leader đối chiếu bằng chứng của cả hai, review commit contract trước và backend sau. Bằng có thể kiểm Web/iOS riêng. Nếu muốn hiển thị trạng thái bằng chứng trong giao diện, dùng DTO và mẫu dữ liệu từ `BE-05` để giao Frontend.

Các phase 1–2 và 4–5 vẫn có kiểm thử do AI tự chạy. Hai worker hoàn thành phần sẵn sàng liên tục, không yêu cầu Bằng kiểm sau mỗi phase.

## Phối hợp qua `mes.md` và file sự kiện

- Dùng `../fintrust-coordination/v03/mes.md` để xem mốc và `../fintrust-coordination/v03/events/` để nhận tín hiệu từ mỗi worktree. Run `fintrust-v03-stellar-01`, baseline sự kiện `0ebd218`, hợp đồng `fintrust-proof-v1`. Leader cập nhật `mes.md` ở hai mốc kiểm thử. Worker ghi mỗi sự kiện thành file mới qua `.tmp` rồi đổi tên sang `.json` trong cùng thư mục.
- `READY` mang đầu vào đã kiểm. `BLOCKED` hoặc `WAITING` ghi dependency, checkpoint và bước kế tiếp. Worker làm hết phần độc lập trước khi chờ. Khi thấy `READY` đúng vai trò và version, mở checkpoint từ worktree đồng đội, kiểm commit và ABI/DTO, ghi `ACK` rồi tiếp tục. `DONE` dùng khi phần được giao đã hoàn tất. `NEEDS_REVIEW` dành cho mismatch hoặc lỗi cần Leader xử lý. Hai worker chỉ ghi trạng thái cho vai trò của mình. Leader phát `READY PHASE-03` sau khi Bằng duyệt.
- Từ worktree, giữ một lệnh chờ đang chạy cho phase hiện tại, ví dụ dưới đây. Helper kiểm đĩa mỗi 60 giây và trả tên file khi đủ phụ thuộc. Giữ phiên xử lý đang mở và tiếp tục từ kết quả lệnh. File là dữ liệu bàn giao. Worker tự xác minh tham chiếu và chỉ chạy lệnh nằm trong phạm vi đã giao. Nếu chat hoặc tiến trình chờ bị đóng, mở lại phiên ở checkpoint và chạy lại lệnh. Bản chuẩn bị này dùng polling trong phiên và chưa cấu hình tự đánh thức chat đã đóng.
- Với CLI Codex, mở workspace đúng worktree và cấp quyền ghi riêng cho `fintrust-coordination/v03` nếu sandbox của phiên giới hạn đường dẫn. Khi dùng chung commit, Git objects đã được chia sẻ giữa các worktree. Kiểm `git show <commit>:<path>` hoặc đọc artifact trong worktree gửi. Không nhập cả nhánh đồng đội vào nhánh mình chỉ để đọc ABI. Leader nhập code khi review.

```sh
# Backend chờ deploy contract trước khi smoke Testnet
node ../fintrust-pr/scripts/v03-wait-for-handoff.mjs backend BE-03 BC-03

# Blockchain chờ địa chỉ ký công khai trước khi deploy
node ../fintrust-pr/scripts/v03-wait-for-handoff.mjs blockchain BC-03 BE-01

# Sau Phase 3, mỗi worker chỉ đi tiếp khi có tín hiệu duyệt của Leader
node ../fintrust-pr/scripts/v03-wait-for-handoff.mjs backend BE-04 PHASE-03
node ../fintrust-pr/scripts/v03-wait-for-handoff.mjs blockchain BC-04 PHASE-03
```

Ví dụ `READY`. `commit` và `reportPath` phải trỏ đến đầu ra thật. Trạng thái chờ bổ sung mảng `requires`, còn `ACK` ghi ID sự kiện đã nhận trong `ackEventId`.

```json
{
  "eventId": "v03-bc01-ready-001",
  "runId": "fintrust-v03-stellar-01",
  "baseline": "0ebd218",
  "contractVersion": "fintrust-proof-v1",
  "from": "blockchain",
  "to": "backend",
  "phase": "BC-01",
  "state": "READY",
  "commit": "<sha>",
  "reportPath": "blockchain/docs/abi-v1.md"
}
```

## Prompt khởi chạy AI Blockchain

```text
CODEX(BLOCKCHAIN)
Làm v0.3 Blockchain trong fintrust-worktree-blockchain, nhánh feat/v03-stellar-contract. Đọc AGENTS.md, docs/leader/v03-backend-blockchain.md và ../fintrust-coordination/v03/mes.md. Chỉ sở hữu blockchain/ và tài liệu triển khai của contract. Ứng dụng hiện tại dùng baseline 0ebd218, checkout có thể có thêm commit chuẩn bị chung. Đọc prototype nếu có. Thiếu prototype thì dùng ABI trong kế hoạch và ghi rõ.

Thực hiện BC-01 đến BC-03 liên tục. Tự chạy test và ghi READY từng mốc. Ở BC-03 nhận BE-01 qua events, xác minh địa chỉ công khai rồi ACK. Khi thiếu đầu vào, ghi BLOCKED, hoàn tất phần độc lập, giữ phiên hoạt động và chạy helper chờ mỗi 60 giây. Đủ tín hiệu thì kiểm checkpoint, ACK và tiếp tục, không kết thúc lượt chỉ vì đang chờ.

Sau BC-03, cho Leader đầu ra để cùng BE-03 mở mốc kiểm thử thứ nhất. Chỉ tiếp tục BC-04 sau READY PHASE-03 của Leader. Sau đó làm BC-04 đến BC-06 liên tục, áp dụng cùng cơ chế cho BE-04 và BE-05, rồi bàn giao cho mốc kiểm thử cuối. Commit trong worktree mình, gửi ABI, Contract ID, deploy hash, bằng chứng ghi/đọc và lệnh test. Chỉ dùng hồ sơ mẫu trên Testnet. Không ghi khóa ký vào Git, events hoặc báo cáo. Khi thiếu quyền/tài khoản ký, ghi NEEDS_REVIEW và nói rõ phần cần Bằng thực hiện.
```

## Prompt khởi chạy AI Backend

```text
CODEX(BACKEND)
Làm v0.3 Backend trong fintrust-worktree-codex, nhánh feat/v03-backend-blockchain. Đọc AGENTS.md, docs/leader/v03-backend-blockchain.md và ../fintrust-coordination/v03/mes.md. Chỉ sở hữu services/api, migration, DTO, test và tài liệu chạy backend. Dùng backend/cơ sở dữ liệu thử riêng trong lúc phát triển. Baseline mã sản phẩm 0ebd218, checkout có thể có thêm commit chuẩn bị chung.

Thực hiện BE-01 đến BE-03 liên tục. Gửi READY BE-01 với cấu hình Testnet và địa chỉ ký công khai. Làm DB/outbox và mock trước, dùng BC-01 để chốt cách gọi, rồi BC-03 để smoke Testnet. Khi thiếu đầu vào, ghi BLOCKED, làm hết phần độc lập, giữ phiên hoạt động và chạy helper chờ mỗi 60 giây. Đủ READY đúng version thì kiểm commit, ACK và làm tiếp. Gửi READY BE-03 cùng hồ sơ mẫu, transaction hash và lệnh kiểm để Leader mở mốc thứ nhất.

Chỉ tiếp tục BE-04 sau READY PHASE-03 của Leader. Sau đó làm BE-04 đến BE-06 liên tục, dùng BC-04 cho bài phục hồi và BC-06 cho demo cuối. Tự chạy test quyền, retry/restart, lỗi RPC và smoke v0.2; ghi kết quả rõ trong báo cáo. Bàn giao DTO cho Bằng để giao frontend nếu cần. Giữ khóa ký và dữ liệu nhạy cảm ngoài Git, events và báo cáo. Phát READY BE-06 khi có bộ demo kiểm chứng được. Chỉ yêu cầu Bằng test ở hai mốc chung hoặc khi có việc cần quyền/thao tác của Bằng.
```
