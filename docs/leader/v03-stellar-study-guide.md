# FinTrust v0.3 · Sổ tay học và demo Stellar

Mốc ghi nhận ngày **08/12/2026**. Phần đầu dùng bản Phase 3 đã tích hợp ở `486f730`. Phần cuối tổng hợp Backend Phase 4–6 theo bàn giao `d9ac6e7`. Tài liệu đi theo thứ tự **hiểu luồng → tự kiểm → trình bày demo**. [Kế hoạch sáu phase](v03-backend-blockchain.md)

## 1. FinTrust đang ở đâu?

- **v0.2** đã có Web và iOS dùng chung API v0.2 và PostgreSQL. Người vay tìm gói, xác minh, nộp và theo dõi hồ sơ. Tổ chức và quản trị xem hồ sơ, báo cáo PDF và xét duyệt theo quyền. Điều khoản và giải ngân mô phỏng vẫn đi theo nghiệp vụ FinTrust.
- **v0.3 Phase 3** đã gộp phần Backend và Blockchain. Bằng đã duyệt ca nộp hồ sơ mẫu, đối chiếu giao dịch `SUCCESS` và đọc lại đúng hash từ smart contract. Leader đã phát `READY PHASE-03`.
- **Web/iOS Phase 3** hiển thị hồ sơ theo luồng hiện có. Trạng thái bằng chứng và mã giao dịch hiện xem qua API hoặc công cụ kiểm chứng. Mốc giao Web/iOS làm hiển thị là `READY BE-05`.
- **Phân công**. Backend quản lý PostgreSQL, hàng đợi, ký và gửi giao dịch, đối chiếu kết quả và API. Blockchain quản lý contract Rust/Soroban, quyền ghi, lưu trữ và triển khai Testnet. Bằng kiểm hai mốc sau Phase 3 và Phase 6, đồng thời tự giao UI cho Web/iOS.

## 2. Một hồ sơ đi qua hệ thống thế nào?

```text
iOS nộp hồ sơ → Backend kiểm điều kiện và quyền
              → PostgreSQL lưu hồ sơ, bằng chứng PENDING và việc cần gửi
              → Worker ký và gửi record_proof lên Stellar Testnet
              → Stellar xác nhận giao dịch và phát event proof_recorded
              → Worker gọi get_proof, so khớp hash, ghi CONFIRMED
              → API chi tiết hồ sơ trả blockchainProof theo quyền người xem
```

Hồ sơ, bản ghi bằng chứng và việc cần gửi được lưu trong cùng một giao dịch PostgreSQL. Sau khi lưu thành công, API có thể trả mã hồ sơ ngay. Worker gửi Stellar ở bước riêng. Vì vậy người dùng có thể thấy hồ sơ trước khi có xác nhận blockchain. [Nộp hồ sơ và tạo hàng đợi](../../services/api/src/applications-v02.mjs) · [Worker xác nhận giao dịch](../../services/api/src/blockchain-worker-v03.mjs)

### Dữ liệu nằm ở đâu?

| Nơi lưu | Dữ liệu và mục đích |
|---|---|
| PostgreSQL `fintrust.applications` | ID hồ sơ, người vay, gói, số tiền, kỳ hạn, thời điểm nộp và tham chiếu nghiệp vụ. Web/iOS đọc hồ sơ qua API. |
| PostgreSQL `fintrust.blockchain_proofs` | Ánh xạ hồ sơ với mã bằng chứng, bản chụp dữ liệu lúc nộp, salt, hash, mạng, Contract ID, mã giao dịch, ledger và trạng thái xác nhận. |
| PostgreSQL `fintrust.outbox_jobs` | Việc cần gửi, trạng thái xử lý, số lần thử và thời điểm có thể thử tiếp. |
| Stellar · lưu trữ của smart contract | Cặp `proof_ref` ngẫu nhiên và `version` trỏ tới `digest` SHA-256. `get_proof` đọc cặp đó công khai. |
| Stellar · lịch sử giao dịch | Giao dịch có `txHash` và ledger. Lần ghi mới phát `proof_recorded` với mã bằng chứng, phiên bản và hash. |

CCCD, dữ liệu ngân hàng, FHS, PDF, ID hồ sơ, bản chụp và salt nằm ở phía FinTrust. Bằng chứng v1 cam kết **bốn trường** của hồ sơ tại lúc nộp: `packageVersionId`, `packageVersion`, `amountVnd` và `termMonths`. Hash khớp cho thấy bốn giá trị đem đối chiếu khớp với bằng chứng đã ghi. Việc xét duyệt, thông tin xác minh và giải ngân mô phỏng vẫn có nguồn dữ liệu nghiệp vụ riêng. [Cách tính hash](../../services/api/src/blockchain-proof-v03.mjs) · [ABI của smart contract](../../blockchain/docs/abi-v1.md)

### Nhớ các mã và trạng thái

- **`applicationId`** dùng để tìm hồ sơ trong FinTrust. **`proof_ref` + `version`** dùng để đọc bằng chứng trong contract.
- **`digest`** là hash SHA-256 của bản chụp và salt, có tiền tố xác định định dạng. Khi sửa một trường trong bản chụp để tính lại, hash đổi.
- **`contractId`** là địa chỉ chương trình Soroban trên mạng. **`txHash`** dùng tra lần gửi giao dịch. **Ledger** là số thứ tự sổ cái ghi nhận giao dịch.
- **`PENDING`** là đang xử lý bằng chứng. **`CONFIRMED`** là giao dịch `SUCCESS` và kết quả `get_proof` khớp hash đã lưu. **`FAILED`** là không xác nhận được bằng chứng. Khi trường `blockchainProof` trả `null` hoặc vắng mặt, có thể đó là hồ sơ cũ hoặc backend đang tắt tích hợp. Trạng thái xét duyệt nằm ở `application.status`. [Hợp đồng API Backend](../../services/api/docs/v03-backend.md) · [Cách Stellar tra giao dịch](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getTransaction)

## 3. Demo thực hành trên máy này

### A. Tạo và tìm cùng một hồ sơ

1. Mở FinTrust trên **iPhone 17 Simulator**, đăng nhập **Tài khoản mẫu → Minh Anh**. Chọn gói và nộp hồ sơ. Chọn số tiền hoặc kỳ hạn khác hồ sơ đã gửi nếu gặp báo trùng.
2. Mở Web, đăng nhập bằng tài khoản mẫu **Quản trị**. Mở hồ sơ vừa nộp, đối chiếu gói, số tiền và kỳ hạn. [Web demo Phase 3](http://127.0.0.1:5187/)
3. Demo này trỏ về API `http://127.0.0.1:4423/api/v2/`, dùng PostgreSQL tạm, xác thực thử và contract thật trên Stellar Testnet. Backend demo đã được cấp quyền ký. Người thao tác Web/iOS dùng tài khoản FinTrust mẫu.

### B. Đọc bằng chứng và làm bài thử đổi dữ liệu

Nếu phiên demo và công cụ tạm vẫn còn trên máy, mở Terminal rồi chạy:

```bash
node /tmp/fintrust-v03-verify-proof.mjs --list
node /tmp/fintrust-v03-verify-proof.mjs
```

Lệnh thứ hai mặc định lấy hồ sơ mẫu mới nhất. Muốn cố định hồ sơ để thuyết trình, chỉ rõ ID:

```bash
node /tmp/fintrust-v03-verify-proof.mjs 2f681a55-4cea-4a32-8844-d8a9bddbbf9e
```

Đọc kết quả theo bốn bước:

1. **PostgreSQL** in mã hồ sơ, số tiền và kỳ hạn.
2. **Hàng đợi và bằng chứng** in `snapshot`, `proofRef`, hash tính lại và trạng thái. Nếu còn `PENDING`, đợi thêm rồi chạy lại.
3. **Stellar** in `SUCCESS`, ledger, event `proof_recorded` và hash đọc bằng `get_proof`. Dòng `PASS` nghĩa là hash tính từ PostgreSQL, hash trong sự kiện và hash lưu trong contract trùng nhau.
4. **Đổi trong bộ nhớ** tăng kỳ hạn một tháng và tính lại. Kết quả `matchesStellar: false` cho thấy phép đối chiếu phát hiện dữ liệu đã đổi. Công cụ chỉ đọc PostgreSQL và Stellar.

### C. Kết quả mẫu để học lại

| Dữ liệu | Giá trị đã đối chiếu |
|---|---|
| Hồ sơ | `2f681a55-4cea-4a32-8844-d8a9bddbbf9e` |
| Số tiền và kỳ hạn | 20.000.000 VND · 12 tháng |
| Contract trên Testnet | `CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND` |
| Kết quả | `CONFIRMED` ở API, `SUCCESS` trên Stellar, ledger `6141750` |
| Hash đúng | `1f599cca7dab1b08da50811ec83627599ae2b134b56878e48ff80261d67b2842` |
| Đổi sang 13 tháng trong bộ nhớ | `286565cd4ea7ab57c427d2385efb52ff3a0419458db1418d423bc57855051b14` |
| Đối chứng hồ sơ cũ | `fc37641b-9712-50e2-8f4c-e688e95a227a` hiển thị trong FinTrust và chưa có bản ghi bằng chứng. |

[Mở giao dịch mẫu trong trình tra cứu Stellar Testnet](https://stellar.expert/explorer/testnet/tx/2ae9c9495143f64d7fdb07268c8469c73e093337463e4553afbcc7b92b996490)

## 4. Nếu học lại sau khi đã tắt demo

Các cổng local, dữ liệu PostgreSQL tạm và file `/tmp` thuộc phiên demo. Dùng bảng kết quả bên trên để ôn lại. Nếu môi trường Testnet vẫn còn giao dịch mẫu, có thể chạy lệnh chỉ đọc sau với Stellar CLI, kể cả khi FinTrust đang tắt:

```bash
stellar tx fetch result --network testnet \
  --hash 2ae9c9495143f64d7fdb07268c8469c73e093337463e4553afbcc7b92b996490

stellar --no-cache contract invoke --network testnet \
  --id CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND \
  --source-account GCV2TUOHBX774MTL2J7NE3I4D3E7F4QNXXG6F4Y5KNJ7MMFD6IBOLH7S \
  --send=no -- get_proof \
  --proof_ref f8e6af2cb1515949b139fa688948d4f23c80b7d9e81064cf59dcbed01e2ffc1d \
  --version 1
```

Lệnh đầu tra giao dịch. Lệnh thứ hai mô phỏng lời gọi đọc, dùng địa chỉ công khai và giữ nguyên trạng thái contract. Nếu Testnet đã reset, triển khai lại và tạo một hồ sơ mẫu mới theo hướng dẫn. [Chạy lại Backend](../../services/api/docs/v03-backend.md) · [Deploy và ghi thử contract](../../blockchain/docs/testnet.md) · [Thông tin về Stellar Testnet](https://developers.stellar.org/docs/networks)

Muốn tự học cách tính hash khi offline, dùng test vector công khai trong tài liệu Backend và chạy từ repo có cài dependencies. [Test vector v1](../../services/api/docs/v03-backend.md)

```bash
node --test --test-name-pattern='canonicalizes JSON keys' \
  services/api/test/blockchain-proof-v03.test.mjs
```

## 5. Kịch bản nói khi demo

> Tôi nộp một hồ sơ 20 triệu trong 12 tháng trên iOS, sau đó mở cùng hồ sơ trên Web. FinTrust lưu nội dung trong PostgreSQL. Backend lấy bốn trường tại lúc nộp để tạo hash và ghi bằng chứng lên Stellar Testnet. Tôi tra mã giao dịch thấy `SUCCESS`, rồi gọi `get_proof` và nhận đúng hash đã tính từ PostgreSQL. Khi thử đổi 12 thành 13 tháng trong bộ nhớ, hash đổi và phép đối chiếu phát hiện sai lệch.

| Nếu được hỏi | Trả lời ngắn |
|---|---|
| Vì sao có cả PostgreSQL và Stellar? | PostgreSQL phục vụ hồ sơ, phân quyền và nghiệp vụ. Stellar lưu bằng chứng để đối chiếu độc lập với hash hiện tính từ dữ liệu FinTrust. |
| Có cần tài khoản Stellar để dùng app? | Người vay dùng tài khoản FinTrust. Tài khoản dự án trên Testnet dùng để deploy hoặc ký giao dịch. Địa chỉ công khai dùng để cấu hình và tra cứu. Khóa ký nằm ở môi trường được cấp quyền. |
| Thấy hồ sơ trên Web thì có thể nói đã lên Stellar? | Kiểm thêm `blockchainProof.status`, transaction `SUCCESS` và kết quả `get_proof`. Màn hồ sơ cho biết FinTrust đã nhận hồ sơ. |
| Hash có khôi phục hồ sơ được không? | SHA-256 là hàm băm một chiều. FinTrust đối chiếu bằng cách lấy bản chụp và salt đã lưu, tính lại hash và so sánh. |
| Nếu Stellar tạm gián đoạn? | Hồ sơ vẫn được lưu trong PostgreSQL. Hàng đợi giữ việc để worker xử lý lại. Phần dưới có ca kiểm gián đoạn RPC và ca dừng worker sau lúc gửi. |

## 6. Backend Phase 4–6 đã làm tới đâu?

Bàn giao `READY BE-06` nằm ở commit `d9ac6e7` trong worktree Backend. Leader đã chạy lại bộ test Backend **10/10** trên PostgreSQL thử và đối chiếu các giao dịch Testnet. Báo cáo bàn giao cũng ghi nhận kiểm hồi quy API v0.2 và kiểm chế độ `off` trên DB đã nâng cấp đều đạt. Tại mốc ghi tài liệu, `develop` vẫn ở Phase 3 và ca kiểm chung với Web/iOS đang chờ bản tích hợp. [Báo cáo Backend](../../../fintrust-worktree-codex/services/api/docs/v03-backend.md)

### Phase 4 · Khi Stellar hoặc worker gặp sự cố

1. PostgreSQL đã lưu hồ sơ, bằng chứng `PENDING` và việc trong outbox trước khi worker gửi. Nếu RPC mất kết nối, hồ sơ vẫn mở được trong FinTrust. Worker đưa việc sang lượt thử lại.
2. Trước khi gửi, worker lưu hash giao dịch, giao dịch đã ký và cửa sổ hiệu lực trong PostgreSQL. Nếu tiến trình chết sau khi gửi, worker mới dùng hash này để hỏi Stellar xem giao dịch đã được ghi nhận chưa. Nếu chưa thấy và giao dịch còn hiệu lực, worker gửi lại đúng giao dịch đã ký.
3. Nếu giao dịch hết hiệu lực, worker đọc contract và kiểm lịch sử RPC. Chỉ ký giao dịch mới khi chưa có bằng chứng và RPC đủ lịch sử để đối chiếu toàn bộ cửa sổ hiệu lực. Nếu thiếu lịch sử, worker giữ hash cũ và đưa bằng chứng về `FAILED` để đối chiếu.
4. Worker chỉ ghi `CONFIRMED` sau khi thấy giao dịch `SUCCESS` và hash đọc lại từ contract khớp. Mỗi job có lease để giới hạn quyền xử lý trong một khoảng thời gian. Ca kiểm độc lập xác nhận worker đã mất lease không thể cập nhật kết quả hoặc gửi.

Ca `restart` thử chặn RPC, nối lại, rồi dừng tiến trình ngay sau khi RPC nhận giao dịch đã ký. Backend mới phục hồi **cùng giao dịch và cùng hồ sơ** sau 4 lượt xử lý. PostgreSQL giữ một hồ sơ, một bằng chứng và một job. Testnet ghi một event `proof_recorded`. [Bằng chứng BE-04](../../../fintrust-worktree-codex/services/api/docs/v03-backend.md#checkpoint-be-04--retry-và-khởi-động-lại)

### Phase 5 · API trả gì cho Web và iOS?

| Người xem | Endpoint chi tiết | Vị trí bằng chứng |
|---|---|---|
| Người vay xem hồ sơ của mình | `GET /api/v2/borrower/applications/:id` | `data.application.blockchainProof` |
| Owner/Manager đúng tổ chức hoặc Staff được giao hồ sơ | `GET /api/v2/lender/applications/:id` | `data.blockchainProof` |
| Admin có quyền xét duyệt | `GET /api/v2/admin/applications/:id` | `data.blockchainProof` |

`blockchainProof` trả trạng thái, mạng, Contract ID, mã giao dịch nếu có và thời điểm xác nhận nếu có. `PENDING` hoặc `FAILED` vẫn có thể có mã giao dịch đã lưu, vì vậy cần đọc trường `status` để biết đã xác nhận hay chưa. Hồ sơ cũ trả `null` khi tích hợp bật. Khi tích hợp tắt, API bỏ trường. Admin ngoài phạm vi xét duyệt chỉ nhận audit và trạng thái rút gọn. Trạng thái nghiệp vụ của hồ sơ tiếp tục dùng trường riêng. [Mẫu JSON cho năm trường hợp](../../../fintrust-worktree-codex/services/api/docs/v03-blockchain-proof-examples.json)

### Phase 6 · Ba ca demo và kết quả mong đợi

| Thao tác | PostgreSQL và API | Stellar Testnet |
|---|---|---|
| Nộp mới | Có mã hồ sơ. Bằng chứng chuyển từ `PENDING` sang `CONFIRMED`. | Giao dịch `SUCCESS`, đúng một event `proof_recorded`. Hash trong event và `get_proof` khớp hash PostgreSQL. |
| Gửi lại cùng yêu cầu với cùng `Idempotency-Key` | API trả lại đúng hồ sơ đầu. Có một hồ sơ, một bằng chứng và một job. | Vẫn cùng bằng chứng và một event. |
| Chặn RPC rồi nối lại | PostgreSQL đã có hồ sơ trong lúc API còn trả `PENDING`. Outbox lên lịch thử lại. Sau khi nối lại, cùng hồ sơ chuyển `CONFIRMED`. | Giao dịch sau phục hồi thành công và hash đọc lại khớp. |

## 7. Tự chạy demo Backend Phase 6

Chạy từ worktree `fintrust-worktree-codex`. Chuẩn bị PostgreSQL thử đã áp dụng migration v0.3, hai URL thử `FINTRUST_SMOKE_RUNTIME_URL` và `FINTRUST_SMOKE_MIGRATOR_URL`, cùng cấu hình contract và tài khoản ký Testnet trong môi trường runtime. Script bật chế độ Testnet và chạy API thử riêng trên cổng `4435`. [Hướng dẫn cấu hình và chạy Backend](../../../fintrust-worktree-codex/services/api/docs/v03-backend.md#chạy-backend-thử)

```bash
FINTRUST_SMOKE_PORT=4435 bash services/api/test/demo-blockchain-v03.sh
```

Script lần lượt chạy ca nộp mới kèm gửi lặp và ca gián đoạn RPC. Đọc kết quả theo thứ tự **mã hồ sơ → trạng thái API → mã giao dịch và ledger → hash**. Dùng mã giao dịch và mã bằng chứng vừa in để kiểm `SUCCESS`, số event và `get_proof` theo các lệnh ở phần 4. Với bài thử riêng về worker dừng sau khi gửi, dùng ca `restart` của hướng dẫn Backend.

| Kết quả đã ghi nhận | Hồ sơ | Ledger | Giao dịch |
|---|---|---:|---|
| Nộp mới và gửi lặp | `64aa95f4-d7e9-4df1-92cf-cd7294396c57` | `6142189` | [Xem trên Testnet](https://stellar.expert/explorer/testnet/tx/55395fe74fb3d3db88c95209252f5c6a3474c008a7d385ffae3237e7f75d666e) |
| RPC gián đoạn rồi hồi phục sau 3 lượt | `ff11c840-756e-4b6b-9196-15c6484f5b97` | `6142191` | [Xem trên Testnet](https://stellar.expert/explorer/testnet/tx/1657d65c3721891f547eca5f3a2eb3372e16eb45e48781026f936801d8623d34) |
| Worker dừng sau khi gửi rồi phục hồi | `a404f0c4-5695-4f1e-8e9c-05a6dac04365` | `6142106` | [Xem trên Testnet](https://stellar.expert/explorer/testnet/tx/9138f7b8d3c3cbce2ea2f1b95aece6dde790422c8e97d9127c14cf083051f532) |

Các giao dịch trong bảng là bằng chứng của lượt đã chạy. Để trình bày trực tiếp, dùng giao dịch mới và kiểm khả năng đọc contract trên Testnet trước buổi trình bày. Ca gián đoạn RPC mô phỏng lỗi kết nối có kiểm soát. Bài đưa dữ liệu thật vào trạng thái lưu trữ rồi khôi phục trên Stellar là một ca riêng, chưa được chạy trong đợt này. [Hướng dẫn phục hồi và TTL](../../../fintrust-worktree-blockchain/blockchain/docs/testnet-recovery.md)

## 8. Kịch bản nói khi demo Backend

> Ở ba phase đầu, tôi đã chứng minh hash từ PostgreSQL khớp với hash trên Stellar. Ở ba phase sau, tôi thử gửi lại cùng yêu cầu. Hệ thống trả lại đúng hồ sơ cũ và Stellar chỉ có một lần ghi. Tôi thử ngắt kết nối RPC. FinTrust vẫn nhận hồ sơ và trả trạng thái đang xác thực. Khi nối lại, worker xử lý tiếp chính hồ sơ đó. Tôi kiểm giao dịch thành công, đúng một event và hash đọc từ contract khớp với PostgreSQL.

Khi có bản tích hợp, mốc kiểm chung là nộp một hồ sơ mới trên Web, mở cùng hồ sơ trên iOS và đối chiếu trạng thái bằng chứng cùng mã giao dịch trên cả hai màn hình với API và Stellar.
