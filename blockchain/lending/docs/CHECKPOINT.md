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
