# FinTrust · Bàn giao Blockchain đợt A

Run `fintrust-lending-demo-01`. Worktree `fintrust-worktree-blockchain`, nhánh `feat/lending-demo-blockchain`, HEAD và baseline `6ee7f27`. Cây làm việc ban đầu sạch. Nhánh cũ `feat/v03-stellar-contract` giữ tại `d1fe65d`, là tổ tiên của baseline. Leader đã chuẩn bị nhánh sau khi sandbox từ chối `git switch -c`. Lệnh `git add` cũng bị từ chối tại `.git/worktrees/fintrust-worktree-blockchain/index.lock`, nên checkpoint dùng diff.

## READY BC-01 · Draft để Backend và Leader review

- [ABI lending-rules-v1](ABI.md), [vectors JSON](../vectors.json), [checker Stellar SDK](../check-vectors.mjs).
- ABI đề xuất 32 byte cho mỗi ID opaque, policy version/lần xét `u32`, revision và tiền VND `u64`. Request dùng XDR map ký bởi evaluator. Dùng fingerprint cho retry và lookup, riêng role cho policy/revision, thời gian ledger và hạn snapshot tối đa 900 giây. Decision dùng số outcome/reason và lỗi riêng `SCV_ERROR/Contract`. Mã 3 map thành `REPAYMENT_CAPACITY` theo BE-01; số tiền hoặc kỳ hạn dương ngoài policy map thành lý do `AMOUNT` hoặc `TERM`.
- Kết quả local với Node 26.4.0 và Stellar SDK 17.5.0. Chạy `node blockchain/lending/check-vectors.mjs` từ thư mục gốc. `FINTRUST_LENDING_SDK_ROOT` cho phép chỉ rõ nơi cài SDK nếu cần.
  ```text
  Wire check: 30 sequences, 54 calls, PASS/FAIL/contract error/void decoded, 2 proof hashes matched
  ```
- Event dự kiến `decision_recorded(application_ref, attempt)`, data là `Decision` map. Hai quy ước lifecycle dùng Proof Contract đã được đặc tả và có expected SHA-256.
- Baseline local `cargo test --manifest-path blockchain/Cargo.toml --workspace` qua 5/5 test Proof. Dùng cache khả dụng với `CARGO_HOME=/private/tmp/fintrust-v03-cargo CARGO_NET_OFFLINE=true` trên máy này. Build workspace `wasm32v1-none --release --locked` thành công; scorer qua 18/18 vectors trên local Soroban WASM. Hash baseline Proof `2056e6ef1bf823ccd4530ca9525bcfafeb0e228ebd66517f661e09616d77554a`; scorer `e0a74ce8e65cf3d7b635ee8481cf7406abbbc0b4dc6dbe3f9dfa22de2dcc7be0`. Đây là regression tại baseline, trước khi thêm crate LendingRules.
- `ACK BC-01` · Backend xác nhận tại `../fintrust-coordination/mes.md` cùng mốc `READY BE-01` (`34277fa`). Đã đối chiếu chữ ký, revision, lỗi, thời hạn tối đa 900 giây, fingerprint và lookup. Hai fixture dùng giới hạn nghĩa vụ theo từng policy. BC-02 tiếp tục theo ABI v1 đã chốt.

## BC-02 và BC-03 · Bằng chứng triển khai

- BC-02 đã bàn giao ở `ef3431e`. ABI `lending-rules-v1` đã được Backend ACK cùng BE-01 `34277fa`. Chữ ký hàm, wire schema, mã lỗi, fingerprint và hai proof hash mẫu giữ cùng version.
- [Build, artifact và cách gọi runner](RUN.md) · [Checksum WASM](../SHA256SUMS) · [ABI và quyết định đọc lại](ABI.md) · [Fixture tổng hợp](../vectors.json).
- Checker với Stellar SDK kiểm **32 chuỗi, 62 lời gọi**, XDR PASS/FAIL/lỗi/void và hai cặp hash cho proof giải ngân và proof quá hạn. Mode `--wasm` chạy cùng 32 chuỗi trên Soroban host với WASM release. Số lời gọi trên chưa tính đăng ký policy và đồng bộ revision để setup mỗi chuỗi.
- Ca chạy thật gồm đúng sàn, dưới sàn, trượt điểm thành phần, vay hiện hữu tại/vượt trần nghĩa vụ, trễ hiện tại và lịch sử sau trả bù, revision cũ, snapshot hết hạn đúng biên, quyền sai trên các role, retry sau hết hạn, trùng key khác payload, event lần đầu và lookup. XDR của PASS/FAIL/lỗi khớp bytes fixture đã duyệt.
- `cargo test --locked --manifest-path blockchain/Cargo.toml --workspace` qua 5 test Proof Contract. Build WASM workspace thành công. Scoring cũ qua 18/18 vector chạy WASM local. Hash WASM Proof và scorer khớp baseline BC-01.
- Bằng chứng BC-03 đo trên **Soroban WASM local** với ba địa chỉ giả lập. Checker XDR là bước kiểm wire riêng. Report này chưa có lượt Testnet simulation hoặc transaction Stellar được gửi và xác nhận.
- Backend cần ACK đã gọi evaluate và đọc lại quyết định với fingerprint khớp, rồi Leader kiểm mốc bàn giao đợt A.
