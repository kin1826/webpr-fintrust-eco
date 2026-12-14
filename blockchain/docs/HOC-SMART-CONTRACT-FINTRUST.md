# Học Smart Contract FinTrust từ mã nguồn

Tài liệu mô tả mã trong workspace được đọc ngày 14/12/2026. Đọc theo thứ tự **LendingRules → FinTrustScore → FinTrustProof** để theo dõi một hồ sơ từ lúc tính điểm đến lúc ghi bằng chứng.

| Thành phần | Trách nhiệm | Nơi thực thi trong demo |
|---|---|---|
| **LendingRules** | So dữ liệu hồ sơ với chính sách, trả kết quả và mã lý do | Script Web/iOS chọn Soroban cục bộ |
| **FinTrustScore** | Tính điểm tài chính từ các dữ liệu đầu vào | Backend mặc định tính bằng JavaScript. Có cấu hình dùng FinTrustScore trên Soroban cục bộ và đối chiếu kết quả |
| **FinTrustProof** | Ghi và đọc hash bằng chứng theo mã tham chiếu và phiên bản | Backend gọi Stellar Testnet khi bật chế độ `testnet`. Script mặc định dùng `mock` nếu chưa cấu hình |

Mã khởi chạy và chọn adapter nằm trong [run-web-ios.sh](../../scripts/run-web-ios.sh), [v02-server.mjs](../../services/api/src/v02-server.mjs) và [score-engine-v04.mjs](../../services/api/src/score-engine-v04.mjs).

## 1. LendingRules xét hồ sơ như thế nào?

Hãy bắt đầu từ hàm `evaluate`. Nó nhận một `EvaluationRequest` gồm mã tham chiếu hồ sơ và người vay, lần xét, phiên bản chính sách, số tiền đề nghị, kỳ hạn và một `Snapshot`. Snapshot là bộ số liệu Backend đã chốt cho lần xét, gồm điểm tổng, điểm thành phần, nghĩa vụ hiện tại, tiền trả kỳ đầu dự kiến, dư nợ, lịch sử trễ hạn và phiên bản dữ liệu người vay. Các mã tham chiếu là giá trị 32 byte.

Tên trường trên ABI Rust vẫn dùng `fhs_floor` và `fhs_total`. Backend hiện dùng `fts_floor` và `fts_total`, rồi ánh xạ sang tên ABI khi mã hóa XDR. Mô hình điểm hiện hành có mã `FTS-DEMO-0.2`. [Mã contract](../lending/src/lib.rs) · [Mã hóa XDR](../../services/api/src/lending-wire.mjs) · [Mô hình FTS](../../services/api/src/score-engine-fts.mjs)

### Các hàm và quyền gọi

| Hàm | Vai trò | Tác dụng |
|---|---|---|
| `__constructor` | Khởi tạo | Lưu ba địa chỉ được ủy quyền cho chính sách, phiên bản dữ liệu và xét duyệt |
| `register_policy` | PolicyWriter | Lưu chính sách theo mã và phiên bản. Gửi lại nội dung giống hệt thành công, đổi nội dung dưới cùng khóa trả `PolicyConflict` |
| `sync_borrower_revision` | RevisionWriter | Cập nhật phiên bản dữ liệu người vay. Chấp nhận phiên bản hiện tại hoặc mới hơn và từ chối số nhỏ hơn |
| `evaluate` | Evaluator | Xét yêu cầu, lưu quyết định theo hồ sơ và số lần xét, phát sự kiện `decision_recorded` khi ghi mới |
| `get_policy`, `get_borrower_revision`, `get_decision` | Đọc | Đọc lại dữ liệu theo khóa, trả giá trị rỗng nếu khóa chưa có |
| `evaluate_lookup`, `get_lookup_decision` | Evaluator với hàm ghi | Xét và đọc kết quả theo vòng tra cứu. Hai hàm có trong bản build bật `lookup-rounds` |

Contract dùng `require_auth` cho các thao tác ghi. Địa chỉ trên contract và vai trò Admin hoặc ngân hàng trên Web thuộc hai lớp phân quyền khác nhau. [Hàm và storage](../lending/src/lib.rs) · [Vòng tra cứu](../lending/src/lookup.rs)

### Đọc từng bước trong evaluate

1. Kiểm tra quyền Evaluator, mã hồ sơ khác 0 và số lần xét lớn hơn 0. Tạo **fingerprint SHA-256** từ tiền tố riêng của hàm và toàn bộ yêu cầu đã mã hóa XDR.
2. Tra kết quả theo cặp **mã hồ sơ, lần xét**. Cùng fingerprint thì trả kết quả cũ. Khác fingerprint dưới cùng khóa thì trả `DecisionConflict`. Nhánh trả kết quả cũ chạy trước bước kiểm tra hạn snapshot và không phát sự kiện mới.
3. Với yêu cầu mới, kiểm tra snapshot khớp người vay và chính sách. Chính sách phải tồn tại. Phiên bản snapshot phải bằng phiên bản người vay đã đồng bộ. Thời gian ledger phải nằm trong khoảng `issued_at ≤ now < expires_at`, với cửa sổ dài từ 1 đến 900 giây.
4. Kiểm tra các ngưỡng trong bảng bên dưới. Trả `outcome = 1` nếu không có mã lỗi nghiệp vụ và `outcome = 2` nếu trượt ít nhất một điều kiện. Lưu quyết định gồm phiên bản dữ liệu, chính sách, thời điểm, fingerprint và mã lý do.

| Mã | Điều kiện bị trượt |
|---|---|
| 1 `FHS_FLOOR` | Điểm tổng thấp hơn sàn |
| 2–6 | Dòng tiền, khả năng trả nợ, tiết kiệm, dự phòng, ổn định thu nhập thấp hơn ngưỡng tương ứng |
| 7 `PROJECTED_OBLIGATION` | Nghĩa vụ hàng tháng hiện có cộng tiền trả kỳ đầu dự kiến vượt trần |
| 8 `ACTIVE_OVERDUE` | Số ngày quá hạn hiện tại vượt giới hạn |
| 9 `LATE_HISTORY` | Số kỳ từng trả trễ vượt giới hạn |
| 10 `AMOUNT` | Số tiền vay nằm ngoài khoảng của gói |
| 11 `TERM` | Kỳ hạn nằm ngoài khoảng của gói |

Bằng ngưỡng vẫn đạt. Nếu chính sách bỏ trống ngưỡng thành phần hoặc giới hạn quá hạn tùy chọn thì contract bỏ qua phép kiểm tra đó. Nếu ngưỡng thành phần được đặt mà điểm tương ứng thiếu, `evaluate` trả lỗi `DataRequired`. Dư nợ được đưa vào snapshot và fingerprint. Phép so trần dùng **nghĩa vụ hàng tháng**, với phép cộng có kiểm tra tràn số. [Quy tắc chính xác](../lending/src/eligibility.rs) · [Ánh xạ mã lý do](../../services/api/src/lending-wire.mjs)

**Ví dụ đọc kết quả.** Giả sử policy yêu cầu điểm tổng tối thiểu 84 và nghĩa vụ tối đa 5 triệu đồng mỗi tháng. Hồ sơ có điểm 84, nghĩa vụ hiện có 2,5 triệu và kỳ trả đầu dự kiến 2,8 triệu. Điểm tổng đạt, nhưng 5,3 triệu vượt trần. Nếu các tiêu chí khác đều đạt, contract trả `outcome = 2` và `reasons = [7]`.

### Vòng tra cứu bổ sung

`evaluate_lookup` dùng khóa và fingerprint riêng, chỉ nhận vòng 1 hoặc 2. Vòng 2 cần có vòng 1, giữ nguyên người vay, chính sách, số tiền và kỳ hạn, đồng thời dùng phiên bản snapshot mới hơn vòng 1. Cả hai vòng đều kiểm tra phiên bản hiện hành và hạn snapshot. Khi thiếu điểm thành phần bắt buộc, hàm lưu quyết định `outcome = 3` với danh sách lý do rỗng. Backend quản lý yêu cầu tra cứu, quyền truy cập dữ liệu và snapshot mới. Khi chốt hồ sơ thiếu dữ liệu, worker có thể lưu `CONTRACT_FAIL` kèm mã `DATA_REQUIRED` trong database. [Contract tra cứu](../lending/src/lookup.rs) · [Worker xử lý hai vòng](../../services/api/src/lending-review-worker.mjs) · [Yêu cầu tra cứu](../../services/api/src/lending-lookup.mjs)

## 2. FinTrustScore tính điểm gì?

- `calculate_score` nhận thu nhập, chi phí thiết yếu, cờ có nợ, dư nợ và số tháng nợ còn lại. Với khoản nợ hợp lệ, tiền trả ước tính mỗi tháng bằng dư nợ chia số tháng rồi làm tròn lên. Điểm cũ kết hợp **70% dòng tiền và 30% khả năng trả nợ**. Thiếu đầu vào hoặc thu nhập bằng 0 trả giá trị rỗng. Bộ thông tin nợ mâu thuẫn trả `InvalidDebt`.
- `calculate_score_v2` cần đủ sáu tháng thu nhập, chi phí, số dư dự phòng và tiền trả nợ hàng tháng. Nó chấm từng thành phần theo bậc 100, 85, 65, 40 hoặc 0, rồi tính điểm tổng theo tỷ trọng **30% trả nợ, 25% tiết kiệm, 25% dự phòng, 20% ổn định thu nhập**. Đầu vào không đầy đủ hoặc không hợp lệ trả giá trị rỗng.

Có thể đọc trực tiếp các mốc trong những lời gọi `grade`. Cả hai hàm trả kết quả tính toán để Backend dùng khi chuẩn bị dữ liệu xét vay. [Mã FinTrustScore](../scoring/src/lib.rs) · [Mã đối chiếu FTS](../../services/api/src/score-engine-fts.mjs)

## 3. FinTrustProof ghi gì lên Stellar?

`__constructor` lưu địa chỉ writer. `record_proof` yêu cầu writer xác thực và lưu **digest 32 byte** theo khóa **proof_ref 32 byte, version**. Gửi lại hash giống hệt thành công. Hash khác dưới cùng khóa trả `DigestConflict`. Lần ghi đầu phát sự kiện `ProofRecorded`. `get_proof` đọc lại digest theo khóa.

Với bằng chứng tiếp nhận, Backend tạo SHA-256 từ tiền tố, salt ngẫu nhiên và bản chụp gồm phiên bản gói, số tiền, kỳ hạn. Backend giữ bản chụp và salt trong PostgreSQL. Khi cấu hình Testnet, worker Backend chuẩn bị, ký và gửi giao dịch `record_proof`, rồi đọc lại digest để đối soát. Mã nguồn cũng tạo bằng chứng vòng đời khi xác nhận giải ngân và ghi nhận ngày quá hạn. Hash bằng chứng tiếp nhận chỉ cam kết các trường nằm trong bản chụp dùng để băm. [Contract bằng chứng](../src/lib.rs) · [Tạo hash và đưa vào hàng đợi](../../services/api/src/blockchain-proof-v03.mjs) · [Ký và gửi Testnet](../../services/api/src/blockchain-adapter-v03.mjs) · [Xử lý vòng đời khoản vay](../../services/api/src/lending-lifecycle.mjs)

## 4. Theo dõi một hồ sơ từ đầu đến cuối

1. **Người vay nộp hồ sơ.** Backend kiểm tra quyền và điều kiện nộp, lưu hồ sơ, ghim chính sách và phiên bản dữ liệu tài chính. Backend có thể tạo yêu cầu tra cứu tự động và đưa công việc xét vào hàng đợi.
2. **Worker gọi LendingRules.** Adapter demo dựng Soroban host cục bộ, nạp chính sách, đồng bộ revision và chạy xét. Worker kiểm tra fingerprint, phiên bản chính sách, phiên bản dữ liệu và mã lý do rồi lưu kết quả vào PostgreSQL.
3. **Backend tạo báo cáo và điều phối duyệt.** Hồ sơ đạt được bàn giao cho ngân hàng. Hồ sơ trượt chờ Admin FinTrust xem xét. Ngân hàng xử lý theo chế độ thủ công hoặc ủy quyền tự động của gói.
4. **Người vay xác nhận điều khoản.** Backend xử lý giải ngân qua bộ mô phỏng, lưu khoản vay và lịch trả sau khi xác nhận thành công. Worker bằng chứng chạy theo hàng đợi riêng. Muốn kiểm chứng lần ghi trên Testnet cụ thể, dùng transaction hash và trạng thái xác nhận của bản ghi bằng chứng đó.

Đọc theo thứ tự [API nộp hồ sơ](../../services/api/src/applications-v02.mjs) → [worker xét duyệt](../../services/api/src/lending-review-worker.mjs) → [adapter Soroban cục bộ](../../services/api/src/lending-soroban-local.mjs) → [điều khoản](../../services/api/src/lending-terms.mjs) → [worker bằng chứng](../../services/api/src/blockchain-worker-v03.mjs).

## Tự kiểm tra khi học

1. Tìm trong `eligibility.rs` dấu so sánh cho điểm sàn và trần nghĩa vụ để giải thích vì sao bằng ngưỡng vẫn đạt.
2. Theo dõi cùng một yêu cầu được gửi hai lần trong `lending-soroban-local.mjs` và tìm chỗ adapter kiểm tra lần gửi lại không phát thêm event.
3. Dùng bộ vector của repo để đọc đầu vào và kết quả mong đợi, rồi đối chiếu hàm, mã lỗi và sự kiện theo hướng dẫn chạy WASM. [Vector xét vay](../lending/vectors.json) · [Hướng dẫn chạy](../lending/docs/RUN.md)
