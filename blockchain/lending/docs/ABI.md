# LendingRules · lending-rules-v1

**BC-01 · ABI đã được Backend ACK.** Run `fintrust-lending-demo-01`, baseline `6ee7f27`. Dữ liệu trên wire là dữ liệu tổng hợp giả lập. Backend lưu ánh xạ với hồ sơ, xác minh nguồn, tính FTS và xử lý TH3, ngoại lệ Admin, chuyển tiền và trả nợ. Contract áp dụng policy cho đầu vào có chữ ký của evaluator.

## Hàm và quyền

| Hàm Soroban và tham số theo thứ tự | Trả về | Quyền |
| --- | --- | --- |
| `__constructor(policy_writer: Address, revision_writer: Address, evaluator: Address)` | Void | Đặt ba địa chỉ khi tạo instance. |
| `register_policy(policy_ref: PolicyRef, policy: Policy)` | `Result<(), LendingError>` | `policy_writer.require_auth()`. |
| `get_policy(policy_ref: PolicyRef)` | `Option<Policy>` | Đọc công khai. |
| `sync_borrower_revision(borrower_ref: BytesN<32>, revision: u64)` | `Result<(), LendingError>` | `revision_writer.require_auth()`. |
| `get_borrower_revision(borrower_ref: BytesN<32>)` | `Option<u64>` | Đọc công khai. |
| `evaluate(request: EvaluationRequest)` | `Result<Decision, LendingError>` | `evaluator.require_auth()` trên toàn bộ request, kể cả retry. |
| `get_decision(application_ref: BytesN<32>, attempt: u32)` | `Option<Decision>` | Đọc công khai. |

Các địa chỉ là `SCV_ADDRESS`. Thiếu chữ ký hoặc ký bằng địa chỉ khác cho lời gọi yêu cầu quyền trả lỗi host auth. Bad XDR, sai loại hoặc sai độ dài byte trả lỗi host về kiểu/giá trị. Các credential cấu hình riêng theo role. V1 không có hàm đổi role, upgrade hay sửa quyết định. Khi đổi deployment, giữ deployment cũ cho hồ sơ/lần xét đã ghim trong DB và dùng Contract ID mới cho policy mới sau khi đồng bộ. Backend lưu Contract ID, ABI revision và ledger/network theo deployment đã chọn.

## Kiểu wire

Các struct là `SCV_MAP` có đúng tập trường bên dưới, key là `SCV_SYMBOL` theo thứ tự byte ASCII tăng dần. Bảng liệt kê theo thứ tự wire. Tất cả field hiện diện, kể cả option rỗng (`SCV_VOID`). Option có giá trị và `Result::Ok` dùng ScVal của giá trị trực tiếp. `BytesN<32>` là `SCV_BYTES` với đúng 32 byte. Vectors và JSON adapter dùng 64 chữ số hex thường, không có `0x`; mọi ID opaque do Backend cấp, ổn định trong namespace từng loại, dành riêng toàn zero. `u32` là `SCV_U32` (JSON number), `u64` là `SCV_U64` (JSON chuỗi thập phân chuẩn, không có dấu hay số 0 dẫn đầu, đưa vào SDK bằng `BigInt`), `bool` nếu dùng trên wire là `SCV_BOOL`. Mọi số tiền là VND nguyên. Timestamp là giây Unix UTC. Kỳ hạn là tháng nguyên. Điểm và ngưỡng trên thang 0–100; tối đa nghĩa vụ là VND/tháng.

| Struct | Trường |
| --- | --- |
| `PolicyRef` | `policy_id: BytesN<32>`, `policy_version: u32` |
| `ComponentScores` | `cash_flow: Option<u32>`, `debt_capacity: Option<u32>`, `income_stability: Option<u32>`, `reserve: Option<u32>`, `savings: Option<u32>` |
| `Policy` | `component_min: ComponentScores`, `fhs_floor: u32`, `max_active_overdue_days: Option<u32>`, `max_amount_vnd: u64`, `max_late_installments: Option<u32>`, `max_monthly_obligation_vnd: u64`, `max_term_months: u32`, `min_amount_vnd: u64`, `min_term_months: u32`, `rules_version: u32` |
| `EvaluationRequest` | `amount_vnd: u64`, `application_ref: BytesN<32>`, `attempt: u32`, `borrower_ref: BytesN<32>`, `policy_ref: PolicyRef`, `snapshot: Snapshot`, `term_months: u32` |
| `Snapshot` | `active_overdue_days: u32`, `borrower_ref: BytesN<32>`, `borrower_revision: u64`, `component_scores: ComponentScores`, `current_monthly_obligation_vnd: u64`, `expires_at: u64`, `fhs_total: u32`, `issued_at: u64`, `late_installments: u32`, `outstanding_debt_vnd: u64`, `policy_ref: PolicyRef`, `proposed_monthly_payment_vnd: u64` |
| `Decision` | `borrower_revision: u64`, `evaluated_at: u64`, `fingerprint: BytesN<32>`, `outcome: u32`, `policy_ref: PolicyRef`, `reasons: Vec<u32>` |

`policy_id` là ID chuỗi phiên bản của một gói. `policy_version`, `attempt` và revision bắt đầu từ 1. Backend chọn và phân bổ version/lần xét, có thể nhảy số. Một row policy gắn cố định với version gói đã duyệt. Kho lưu lịch sử theo cặp `(policy_id, policy_version)`. Ghi lại đúng giá trị cùng key thành công, khác giá trị trả lỗi. Backend giữ policy mới chờ công bố tới khi xác nhận sync, lịch sử còn đọc được khi gói ẩn hoặc đổi version. `rules_version` chỉ nhận 1. Mở rule semantics mới bằng version ABI có thông báo cho consumer, giữ phiên bản cũ cho retry/lookup.

`borrower_ref` ổn định cho một borrower trong môi trường demo. Đồng bộ revision dưới khóa DB hoặc một outbox có thứ tự, từ revision bất biến do DB cấp. Revision bằng hiện tại thành công idempotent, thấp hơn trả lỗi, cao hơn thay thế bằng revision lớn hơn. Backend xác nhận sync trước khi evaluate. Mỗi thay đổi ảnh hưởng dữ liệu xác nhận, gồm liên kết nguồn, giải ngân, cập nhật quá hạn hoặc trả bù, phải tạo revision mới trước khi dùng snapshot tiếp theo. Backend giữ phép ánh xạ application/borrower và attempt trong DB.

`issued_at` là lúc Backend chốt snapshot, `expires_at` lấy min của các hạn nguồn dữ liệu áp dụng và `issued_at + 900` giây. Dùng một đồng hồ UTC cho ghi assessment/outbox và mốc hết hạn. Ngày nghiệp vụ tại `Asia/Ho_Chi_Minh` dùng để tính chậm trả và proof. Contract dùng thời gian đóng ledger: `issued_at <= ledger.timestamp < expires_at`, `issued_at < expires_at` và TTL dữ liệu tối đa 900 giây. Nếu ledger còn đứng trước `issued_at`, đợi ledger hoặc thử lại sau đối soát với nguyên request; không đổi timestamp cho bản đã ký. Khi hết hạn, đối soát attempt cũ rồi cấp attempt mới với snapshot còn hiệu lực. Chế độ local đặt đồng hồ ledger từ fixture tương ứng với mốc UTC của Backend. Sau giải ngân, Backend giữ gate cho đến khi cập nhật nghĩa vụ/FTS và revision mới đã sẵn sàng.

## Thực thi và lỗi

- Kiểm chữ ký trước, sau đó kiểm application ref/lần xét đủ miền và tính fingerprint. Khóa quyết định là `(application_ref, attempt)` trong một Contract ID. Thấy cùng fingerprint thì trả quyết định cũ, kể cả policy mới, revision cũ hay snapshot đã hết hạn. Cùng key khác fingerprint trả `DECISION_CONFLICT`. Hai trường hợp này không ghi quyết định hoặc phát event mới.
- Với request mới, kiểm các ID/phiên bản, snapshot khớp borrower và policy của request, policy có bản đã đăng ký, revision đúng revision hiện hành của borrower, snapshot còn hiệu lực, các trường hợp lệ. Số tiền/kỳ hạn bằng 0 là lỗi dữ liệu; giá trị dương ngoài khoảng policy đóng hai đầu trả FAIL với mã rule tương ứng. Điểm thành phần bật mà thiếu thì `DATA_REQUIRED`. Điểm có mặt ngoài 0–100, khoản trả mới bằng 0, tổng nghĩa vụ bị tràn hoặc đang quá hạn mà lịch sử bằng 0 là dữ liệu sai. Số liệu tổng hợp do Backend xác nhận và gộp nguồn; contract cộng `current_monthly_obligation_vnd + proposed_monthly_payment_vnd` bằng số học kiểm tràn và so với giới hạn. Dư nợ gốc có thể dương khi đi qua tất cả rule.
- `active_overdue_days` là số ngày nghiệp vụ trễ lớn nhất trong các kỳ còn quá hạn, 0 khi đã xử lý hết. `late_installments` là số kỳ đã từng ghi quá hạn trong lịch sử xác nhận, gồm kỳ còn quá hạn và kỳ trả bù. Một kỳ tăng một lần ở ngày phát hiện, không tăng mỗi ngày. Ngưỡng option `None` tắt rule tương ứng, ngưỡng `0` bật rule với mức 0. Sau trả bù số ngày hiện tại về 0, số kỳ lịch sử được giữ. FTS sàn và giới hạn nghĩa vụ luôn bật.
- Kết quả `1 = PASS` có vector lý do rỗng. `2 = FAIL` có tất cả mã rule không đạt, một lần mỗi mã theo thứ tự tăng dần. Điểm bằng sàn và số liệu bằng giới hạn đạt rule. Backend ánh xạ PASS/FAIL thành `CONTRACT_PASS`/`CONTRACT_FAIL`. TH3 là `FLOOR_NOT_MET` trước `evaluate`. Vector dưới sàn gọi contract trực tiếp để kiểm guard.

| Mã reason | Rule | Điều kiện FAIL |
| --- | --- | --- |
| 1 | `FTS_FLOOR` | Tổng điểm thấp hơn sàn. |
| 2 | `CASH_FLOW` | Điểm dòng tiền thấp hơn sàn đã bật. |
| 3 | `REPAYMENT_CAPACITY` | Điểm khả năng trả nợ thấp hơn sàn đã bật. |
| 4 | `SAVINGS` | Điểm tiết kiệm thấp hơn sàn đã bật. |
| 5 | `RESERVE` | Điểm dự phòng thấp hơn sàn đã bật. |
| 6 | `INCOME_STABILITY` | Điểm ổn định thu nhập thấp hơn sàn đã bật. |
| 7 | `PROJECTED_OBLIGATION` | Tổng nghĩa vụ dự kiến lớn hơn giới hạn. |
| 8 | `ACTIVE_OVERDUE` | Số ngày trễ đang hoạt động lớn hơn giới hạn đã bật. |
| 9 | `LATE_HISTORY` | Số kỳ từng trễ lớn hơn giới hạn đã bật. |
| 10 | `AMOUNT` | Số tiền dương ngoài khoảng policy. |
| 11 | `TERM` | Số tháng dương ngoài khoảng policy. |

`LendingError` là `SCV_ERROR/Contract(u32)`. Giao dịch có lỗi không ghi outcome. Tách lỗi host/authorization/RPC khỏi lỗi contract và khỏi FAIL nghiệp vụ. Đọc error có trường XDR khi RPC cung cấp diagnostic events hoặc metadata tương ứng; nếu không có đủ bằng chứng về mã thì giữ trạng thái kỹ thuật, đối soát qua readback.

| Mã | LendingError | Ý nghĩa |
| --- | --- | --- |
| 1 | `INVALID_POLICY` | Policy sai miền, loại rules hoặc khoảng trên/dưới. |
| 2 | `POLICY_CONFLICT` | Ghi lại key policy với dữ liệu khác. |
| 3 | `POLICY_NOT_FOUND` | PolicyRef của request chưa có bản đã đăng ký. |
| 4 | `INVALID_TERMS` | Số tiền hoặc số tháng bằng 0. |
| 5 | `INVALID_INPUT` | Ref toàn zero, version/lần xét/revision bằng zero, hoặc dữ liệu sai miền/quan hệ. |
| 6 | `SNAPSHOT_POLICY_MISMATCH` | Hai PolicyRef khác nhau. |
| 7 | `SNAPSHOT_BORROWER_MISMATCH` | Hai BorrowerRef khác nhau. |
| 8 | `REVISION_NOT_FOUND` | Chưa đồng bộ borrower. |
| 9 | `REVISION_MISMATCH` | Evaluate khác revision hiện hành, hoặc sync thấp hơn hiện hành. |
| 10 | `INVALID_SNAPSHOT_WINDOW` | Khoảng thời gian rỗng/đảo hoặc dài hơn 900 giây. |
| 11 | `SNAPSHOT_NOT_YET_VALID` | Thời gian ledger thấp hơn `issued_at`. |
| 12 | `SNAPSHOT_EXPIRED` | Đã tới hoặc qua `expires_at`. |
| 13 | `DATA_REQUIRED` | Thiếu điểm thành phần của rule đang bật. |
| 14 | `DECISION_CONFLICT` | Attempt đã có fingerprint khác. |

## Fingerprint, event và đối soát

Fingerprint = `SHA-256(ASCII("fintrust/lending-rules-v1/evaluate") || 0x00 || XDR(SCVal(request)))`. Dùng một ScVal hoàn chỉnh có discriminator XDR và padding chuẩn, theo schema ở trên. Encoding XDR dùng thứ tự map đã quy định và option null hiện diện đầy đủ. Backend lưu byte payload và fingerprint trước khi ký/gửi để đối soát. Contract lưu fingerprint do contract tự tính; evaluator không truyền fingerprint riêng.

Event duy nhất của ABI v1 là contract event `[Symbol("decision_recorded"), BytesN<32>(application_ref), U32(attempt)]`, data single-value là `Decision` map có đúng schema trả về. Event chỉ thuộc lần tạo quyết định đầu tiên, không phát lại khi retry hoặc lookup. `evaluated_at` là thời gian ledger của lần tạo đó.

Policy, borrower revision, decision dùng persistent storage; ba role dùng instance storage. Gia hạn khi tạo/cập nhật tới tối đa `min(network_max_ttl, 518400)` ledgers (xấp xỉ 30 ngày nếu 5 giây/ledger). TTL theo ledger, tách khỏi hạn snapshot theo giây. Backend/ops theo dõi TTL của instance, WASM và keys cần giữ, extend trước khi hết hạn theo footprint. Quyết định giữ audit lâu dài trong DB và được restore từ archive khi cần. Đối với invoke có archive trên Protocol 23+, dùng simulation mới để lấy dữ liệu restore/resource footprint, gồm archived entries, rồi ký transaction. Với môi trường trả `restorePreamble`, restore footprint, đợi xác nhận và simulate lại. Giữ network/Contract ID gốc trong quá trình này. Testnet reset hoặc redeploy cần mapping deployment mới, không xem lookup ở deployment mới là chứng cứ về attempt cũ. [Stellar state archival](https://developers.stellar.org/docs/learn/fundamentals/contract-development/storage/state-archival), [Protocol 23 và automatic restore](https://stellar.org/blog/developers/announcing-protocol-23).

1. Sau submit, lưu tx hash và kiểm `getTransaction`. Khi SUCCESS, giải mã return value và đối chiếu fingerprint, policy và revision. Simulation thành công là dữ liệu dự kiến.
2. Khi timeout, submit/RPC mơ hồ hoặc tx hash đã ngoài cửa sổ RPC, tiếp tục giữ gate và mô phỏng `get_decision(application_ref, attempt)` trên đúng deployment. Nếu thấy đúng fingerprint, lưu outcome hiện có; khác fingerprint thì ghi xung đột và đối soát. Return value của lookup được đọc từ simulation có ScVal hợp lệ, tách khỏi lỗi host/RPC/archival.
3. Nếu lookup thành công trả `SCV_VOID`, kiểm kết quả giao dịch/expiry và theo dõi lần gửi cũ tới khi có thể retry an toàn. Gửi lại nguyên payload cùng attempt, mô phỏng mới và ký với sequence phù hợp. Nếu cần đổi snapshot hoặc input, đối soát attempt cũ và cấp attempt mới sau khi nó không còn khả năng ghi. [Stellar RPC getTransaction](https://developers.stellar.org/docs/data/rpc/api-reference/methods/getTransaction).

## Proof giải ngân và ngày quá hạn

Hai proof đi qua `record_proof(proof_ref, 1, digest)` của [Proof v1](../../docs/abi-v1.md). Hash SHA-256, domain ASCII chính xác, mỗi dấu `\0` là một byte NUL. Sau domain, các ID là raw 32 byte, số là big-endian độ dài cố định, không có JSON/XDR separator. Mọi ID là opaque, ánh xạ DB. Ghi preimage đã chốt hoặc đủ trường tái tạo và digest trong outbox.

| Loại | Preimage cho proof_ref | Preimage cho digest |
| --- | --- | --- |
| Giải ngân đã xác nhận | `"fintrust/proof/disbursement/ref/v1\0" || payout_ref` | `"fintrust/proof/disbursement/digest/v1\0" || payout_ref || application_ref || loan_ref || actual_amount_vnd:u64 || confirmed_at:u64` |
| Kỳ trả quá hạn trong ngày | `"fintrust/proof/overdue-day/ref/v1\0" || installment_ref || business_day` | `"fintrust/proof/overdue-day/digest/v1\0" || installment_ref || loan_ref || business_day || overdue_days:u32 || overdue_amount_vnd:u64` |

`payout_ref` ổn định cho cặp provider/payout đã đối soát. `business_day` đúng 10 byte ASCII `YYYY-MM-DD` theo lịch Gregory tại `Asia/Ho_Chi_Minh`. Một ngày/kỳ giữ đúng bản ghi chụp lúc job xác nhận; retry dùng lại giá trị đó. Khi RPC chưa rõ, gọi `get_proof(proof_ref, 1)` và đối chiếu digest cũ trước khi gửi lại. Trả bù giữ bản ghi các ngày trước. Proof cũ của hồ sơ giữ nguyên schema và namespace hiện có.

## Vector dùng chung

[Fixture JSON](../vectors.json) dùng trường snake_case cùng schema với ABI. Mỗi phần tử `cases` chạy trên instance vừa tạo ở `setup.ledger_time`, sau khi ghi policy và sync revision trong `setup`. Chạy `steps` theo thứ tự trong cùng instance: `patch` thay trường request theo deep merge, giữ option null rõ ràng; các patch `policy` và `policy_ref` cũng áp dụng trên mẫu setup. `ledger_time` thay mốc đồng hồ ledger tại bước đó và thời gian giữ nguyên đến bước tiếp theo. `auth` có trong ca cố tình dùng role sai. `new_events` là số event nghiệp vụ của riêng bước. `repeat` yêu cầu toàn bộ quyết định giống lần ghi ban đầu, gồm timestamp. `found` yêu cầu lookup khớp bản đã lưu hoặc trả void.

`wire` chứa XDR base64 kỳ vọng cho request, PASS, FAIL, một contract error và lookup chưa có. `proof_hashes` chứa output để đối chiếu preimage giải ngân/chậm trả. Checker dùng phiên bản `@stellar/stellar-sdk` như Backend, chạy từ gốc worktree:

```sh
node blockchain/lending/check-vectors.mjs
```

Nếu dependency nằm ở worktree khác, đặt `FINTRUST_LENDING_SDK_ROOT` là đường dẫn tuyệt đối tới thư mục dự án có `node_modules/@stellar/stellar-sdk`. Checker BC-01 kiểm bytes, fingerprint, decode fixture và proof hashes. Dùng [hướng dẫn chạy local](RUN.md) để kiểm thực thi contract và event trên WASM.

The v1 wire symbols `fhs_floor` and `fhs_total` are stable. FinTrust clients expose the corresponding FTS fields without changing XDR fingerprints.

## Hai vòng khi có yêu cầu tra cứu

Bản WASM bật feature `lookup-rounds` bổ sung `evaluate_lookup(EvaluationRequest)` và
`get_lookup_decision(application_ref, round)`. Hai hàm dùng các kiểu XDR hiện có và không
can thiệp vào storage của `evaluate` và `get_decision`.

- `attempt` trong lời gọi mới là vòng 1 hoặc 2. Vòng 2 cần biên nhận vòng 1, cùng
  borrower, khoản đề nghị, kỳ hạn và phiên bản chính sách. Revision tài chính phải tăng.
- Kết quả `1` là PASS, `2` là FAIL, `3` là DATA_REQUIRED. Trường hợp thiếu điểm
  thành phần bắt buộc ghi biên nhận với danh sách mã lý do rỗng. Vòng hai có thể làm kết quả tốt hơn hoặc xấu đi.
- Gọi lại cùng fingerprint trả biên nhận cũ. Đổi request của một vòng đã ghi trả `DecisionConflict`.
- Công thức fingerprint dùng tiền tố ASCII `fintrust/lending-rules-v1/evaluate-lookup\0`
  và XDR của request. `LookupRoundRecorded` chỉ xuất hiện ở lần ghi đầu tiên.
- Sandbox tái dựng vòng 1 từ request đã lưu trước khi gọi vòng 2 trên Soroban cục bộ.
  Postgres giữ biên nhận và các chi tiết tra cứu. Khi cấu hình Testnet được bật, Proof v1
  hiện có nhận tham chiếu ngẫu nhiên và digest đã salt của số vòng cùng fingerprint.
  Đọc lại giao dịch trên Testnet trước khi gắn tx hash đã xác nhận vào biên nhận.
