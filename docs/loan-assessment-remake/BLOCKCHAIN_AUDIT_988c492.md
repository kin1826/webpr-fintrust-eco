# Kiểm chứng triển khai Blockchain tại 988c492

Tài liệu bàn giao REMAKE-PROOFS. Các giá trị thực tế và ngưỡng dưới đây lấy từ request đã ghim, phiên bản gói và chính sách tương ứng. Không lấy trạng thái tài chính hiện tại để điền ngược một kết quả cũ.

| Mã | Nhãn | Giá trị trong request | Ngưỡng trong Policy v1 |
|---|---|---|---|
| 1 FHS_FLOOR | Điểm FHS | snapshot.fhs_total | fhs_floor, tối thiểu |
| 2 CASH_FLOW | Điểm dòng tiền | snapshot.component_scores.cash_flow | component_min.cash_flow, tối thiểu |
| 3 REPAYMENT_CAPACITY | Khả năng trả nợ | snapshot.component_scores.debt_capacity | component_min.debt_capacity, tối thiểu |
| 4 SAVINGS | Điểm tiết kiệm | snapshot.component_scores.savings | component_min.savings, tối thiểu |
| 5 RESERVE | Điểm dự phòng | snapshot.component_scores.reserve | component_min.reserve, tối thiểu |
| 6 INCOME_STABILITY | Ổn định thu nhập | snapshot.component_scores.income_stability | component_min.income_stability, tối thiểu |
| 7 PROJECTED_OBLIGATION | Nghĩa vụ dự kiến | snapshot.current_monthly_obligation_vnd + snapshot.proposed_monthly_payment_vnd | max_monthly_obligation_vnd, VND/tháng, tối đa |
| 8 ACTIVE_OVERDUE | Ngày quá hạn hiện tại | snapshot.active_overdue_days | max_active_overdue_days, ngày, tối đa |
| 9 LATE_HISTORY | Số kỳ từng quá hạn | snapshot.late_installments | max_late_installments, kỳ, tối đa |
| 10 AMOUNT | Số tiền đề nghị | amount_vnd | min_amount_vnd đến max_amount_vnd, VND |
| 11 TERM | Kỳ hạn đề nghị | term_months | min_term_months đến max_term_months, tháng |

Các ngưỡng bao gồm hai đầu. Ô ngưỡng tùy chọn chỉ tắt nếu null, giá trị 0 vẫn bật. Worker hiện chỉ gửi điểm dòng tiền và khả năng trả nợ, ba thành phần còn lại là null. Hàng KYC hoặc liên kết ngân hàng nếu UI cần hiển thị phải được ghi nguồn Backend riêng. Rule 7 là số tiền VND/tháng, không phải DTI phần trăm. Dư nợ hiện tại là dữ kiện và không tạo điều kiện từ chối riêng. Một lần trả bù lưu lịch sử từng trễ nhưng có thể đưa ngày đang quá hạn về 0.

- Dùng `lending_evaluation_attempts.request`, `decision`, `fingerprint`, `deployment_ref` và `lending_policies` hoặc projection policy cùng version. Decision khớp attempt khi fingerprint, policy ref và revision khớp dữ liệu đã ghim.
- Với decision hợp lệ, lý do có trong receipt là FAIL, điều kiện bị tắt là SKIPPED, điều kiện bật không có mã lỗi là PASS. Mã lý do chỉ phát sinh ở lần xét hoàn thành. Thiếu điểm thành phần đang bật là `DATA_REQUIRED`, không có decision. Hồ sơ đang chạy hiển thị PENDING, lỗi kỹ thuật giữ ERROR hoặc trạng thái đối soát phù hợp, hồ sơ cũ có bằng chứng bỏ qua evaluate là NOT_RUN. Thiếu chứng cứ thì UNKNOWN.
- `capture_lending_preview` đã chiếu trạng thái check vào SSE bằng policy và receipt. Backend detail cần chiếu thêm actual/threshold từ dữ liệu cùng attempt và RBAC phù hợp. Tách kết quả contract khỏi quyết định ngoại lệ. Hồ sơ mới dưới sàn đã evaluate rồi trả FHS_FLOOR, đoạn TH3 bỏ qua trong ABI.md mô tả luồng cũ.
- Event LendingRules là `decision_recorded` theo application ref và attempt. `get_decision` đọc lại bằng ref/attempt. Fingerprint băm ScVal request, không phải mã giao dịch. Retry cùng fingerprint không phát lại event. Contract có thể trả FAIL trong transaction SUCCESS.

## Coverage tại baseline

| Nghiệp vụ | Nguồn và cách xác nhận |
|---|---|
| Đồng bộ policy | `lending_policy_sync`, deployment ref, LendingRules `register_policy` và `get_policy`. Runtime chỉ có adapter Soroban local hoặc fixture. Không có bằng chứng Testnet cho policy ở baseline. |
| Xét duyệt | `lending_evaluation_attempts` và `lending_application_states`. LendingRules `evaluate` và `get_decision`; local runner có receipt/event, không có Stellar transaction. Fixture chỉ dự kiến. |
| Tiếp nhận hồ sơ | `enqueueProof` tạo `blockchain_proofs` và `outbox_jobs` nếu cấu hình proof. Proof v1 `record_proof` và `get_proof`; locator gồm network, contract ID, proof ref, version, digest và tx hash nếu còn. API detail đang trả một proof tiếp nhận. Đã kiểm bằng chứng Testnet lịch sử bên dưới. |
| Giải ngân | Quyết định giải ngân lấy từ xác nhận provider. `lending_lifecycle_proofs` loại DISBURSEMENT, có proof ref/digest. Khi generic proof adapter bật, worker đẩy lên `blockchain_proofs` và outbox; lookup qua `lifecycle_key`. Chưa xác minh giao dịch Testnet thực tế cho giải ngân trong lượt này. |
| Chậm trả theo ngày | Cùng đường proof với loại OVERDUE_DAY, lookup theo kỳ + ngày nghiệp vụ hoặc `lifecycle_key`. Không dùng bằng chứng của ngày quá hạn để gắn cho giao dịch khoản trả. Chưa xác minh giao dịch Testnet thực tế cho nghiệp vụ này trong lượt này. |
| Duyệt ngoại lệ, hoa hồng, kỳ trả, trả bù, tất toán | Có nguồn logic DB/audit tương ứng nhưng không có hook proof riêng trong baseline; không hiển thị Stellar CONFIRMED cho các mục này. |
| Dữ liệu định danh, sao kê, PDF, diễn giải | Off-chain theo phân quyền. Proof công khai dùng ref và digest, không trả raw snapshot, salt hay dữ liệu định danh cho Inspector. |

Proof DTO giữ độc lập network, trạng thái đồng bộ, method, hash, ledger, thời điểm, proof reference theo dữ liệu thực. API hiện chiếu status/network/contractId/txHash/confirmedAt của intake. Các trường chưa cấp hoặc không có giữ null. Proof CONFIRMED do readback có thể thiếu tx hash; vẫn ghi nguồn readback nếu đủ bằng chứng, không dựng link Explorer. Proof pending/disabled và kết quả chưa biết hiển thị trạng thái riêng.

## Bằng chứng kiểm thử

- Dùng checker trong worktree tại baseline với `FINTRUST_LENDING_SDK_ROOT` trỏ dependency của bản tích hợp, `FINTRUST_LENDING_RUNNER` và `FINTRUST_LENDING_WASM` trỏ artifact cục bộ được bàn giao. Chạy `node blockchain/lending/check-vectors.mjs --wasm`. SHA-256 WASM khớp SHA256SUMS (`bb3f9b0aee3ca73950a452f802c4e81e83e17872b6952ead002973ecb945e2cc`). 32 chuỗi, 62 lời gọi và 2 proof hash đạt. Gồm dưới sàn, nhiều mã, thiếu điểm, replay sau đổi revision và quá hạn, đối chiếu XDR và event.
- Đọc RPC `getTransaction` trên Stellar Testnet và giải mã event XDR bằng Stellar SDK của repo. Kiểm 2 giao dịch lịch sử thuộc Proof contract `CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND`.
  - `7ac1dd21bbb804fc4241511eac8cfdaff3526011285639dcefb52b2bddb198f5`: SUCCESS, ledger 6140423, event `proof_recorded` v1; proof ref/digest khớp checkpoint trong `blockchain/docs/testnet.md`.
  - `9138f7b8d3c3cbce2ea2f1b95aece6dde790422c8e97d9127c14cf083051f532`: SUCCESS, ledger 6142106, event `proof_recorded` v1; proof ref `d5c92acc913f9e4a334fef8e5f43ad7c0f722919a7c2e98ea385f3af7dcf34ec`, digest `7d7bd52f040a039dcda03e8d12b708fed04699335253c830cdd4896463fff6af`. Đây là proof tiếp nhận được liệt kê trong fixture Backend, không phải giao dịch xét duyệt.
- Lượt audit chỉ đọc RPC và chạy WASM local. Không deploy mới. Giữ khả năng trình diễn local và Testnet lịch sử theo đúng nguồn. Muốn trình diễn LendingRules Testnet cho hồ sơ mới phải có adapter RPC, deployment và kiểm readback riêng đã được duyệt.

## Fixture gọn cho bảng Web

Với vector `below-fhs-floor-direct`, hiển thị `CONTRACT_FAIL` và `FHS_FLOOR: FAIL` dựa vào receipt. Với `missing-required-component`, hiển thị `DATA_REQUIRED` và UNKNOWN/NOT_RUN cho điều kiện chưa có decision. Với `identical-retry-after-revision-and-expiry`, giữ nguyên bộ check của lần cũ, một event gốc. Dùng `blockchain/lending/vectors.json` cho actual/threshold thay vì sao chép số minh họa.
