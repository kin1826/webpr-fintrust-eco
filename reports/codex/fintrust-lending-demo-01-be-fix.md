# BE-FIX · Lending demo lượt 2

Nhánh `feat/lending-demo-backend`, baseline nghiệm thu `a9f046f`. Commit `b5fce98` công bố [hợp đồng HTTP và mẫu live](../../services/api/docs/lending-demo-http-handoff.md). Commit tiếp theo sửa recovery, quyền Staff, terms expiry và worker. Migration [202612100012](../../supabase/migrations/202612100012_lending_demo_recovery.sql) phụ thuộc v0.3 proof schema và lending `011`.

## PostgreSQL sạch và nâng cấp v0.4

PostgreSQL 16.16. Cả hai DB tạm áp dụng đủ migration, seed và qua D01/D02/D06–D13. DB nâng cấp giữ assessment 84, backfill thành phần 88/73 và giữ kết quả sàn của hồ sơ cũ.

- **Payout và payment.** Service test tiêm gián đoạn sau khi DB lưu PENDING và trước khi simulator nhận, rồi một lần khác ngay sau khi simulator nhận. Đối soát đọc theo khóa đã lưu và replay song song trả cùng kết quả. Một payout tạo một khoản vay, 12 kỳ và một dòng hoa hồng. Cùng key và terms ID khác trả `IDEMPOTENCY_CONFLICT`. Payout UNKNOWN giữ gate cho tới readback và cập nhật nghĩa vụ/FHS.
- **Terms và vay lại.** Terms hết hạn trả `INVALID_STATE` sau khi trạng thái `TERMS_EXPIRED` và `closed_at` đã commit. Submit tiếp theo thành công với revision mới sau cập nhật nghĩa vụ.
- **Thanh toán.** Manual và AutoPay chạy đồng thời chỉ tạo một debit cho kỳ. AutoPay UNKNOWN được readback qua lần trả tay kế tiếp, kể cả sau hủy ủy quyền. Hủy sau khi ghi PENDING nhưng trước provider khiến lần phục hồi kết thúc với `AUTOPAY_CANCELLED`, không có giao dịch tại simulator. Kỳ đã trả không phát debit. Phí AutoPay chỉ thu một lần. Thiếu số dư phát nhắc riêng. Hai ngày quá hạn tạo hai hash, retry nhắc cùng ngày không tạo bản ghi thứ hai.

## HTTP, WASM và proof worker

Smoke chạy Auth stub, API thật, DB tạm. TH1/TH2 gọi Soroban lending WASM và đối chiếu fingerprint khi đọc lại. Hai hồ sơ TH3 không evaluate. Staff đúng tenant và được giao hồ sơ MANUAL chỉ duyệt sau khi xác nhận xem PDF. Staff chưa được giao và lender khác tenant trả 404. Kiểm loan, receipt, quyền borrower, AutoPay và inbox có loan/kỳ trả. Dashboard Lender và Admin có cùng items/totals khi dùng cùng scope/filter, Excel chứa đúng các dòng và số tổng. Hồi quy Auth/v2 Phase 04–07 đạt.

Worker dùng ngày nghiệp vụ demo và đưa proof giải ngân/quá hạn qua outbox. Bằng chứng xác nhận từ adapter mock là `CONFIRMED`, outbox `DONE` và có transaction hash. Chạy lại ngày nghiệp vụ giữ nguyên hai proof. Gemini dùng stub. Suite primitive với WASM đạt 7/7.

| Ca HTTP | ID từ lượt chạy cuối |
| --- | --- |
| TH1 · CONTRACT_PASS | `26900120-907e-4952-8304-3bcb2b9c3d01` |
| TH2 · CONTRACT_FAIL | `1636703d-1669-49d6-a391-ddbbb90970fd` |
| TH3 · FLOOR_NOT_MET · Staff duyệt ngân hàng | `9d626e38-96d5-45cd-94ba-548abc0c7197` |
| Loan và kỳ nhắc nợ | `9b672f5e-6487-475a-ab11-e1527af02d81` và `e49d3e78-20a7-424f-b9af-1485bfc8604a` |
| Proof giải ngân · mock tx | `858470ad8e4130c86f7df82f74f0c03beccc93108b9bb2b9d423a4c61c000ade` |
| Proof quá hạn ngày 2027-02-11 · mock tx | `8623859a960fef03d1e519d537aba0c5a904d333a1fac05de31325dd5f72dfd3` |

## Chạy lại

```sh
PG_BIN=/opt/homebrew/opt/postgresql@16/bin bash services/api/test/smoke-lending-postgres-demo.sh

bc_root="$(cd ../fintrust-worktree-blockchain && pwd)"
PG_BIN=/opt/homebrew/opt/postgresql@16/bin \
FINTRUST_RUN_LENDING_REVIEW_SMOKE=1 \
FINTRUST_LENDING_MODE=soroban-local FINTRUST_BLOCKCHAIN_MODE=mock \
FINTRUST_LENDING_RUNNER="$bc_root/blockchain/target/debug/fintrust-lending-local" \
FINTRUST_LENDING_WASM="$bc_root/blockchain/target/wasm32v1-none/release/fintrust_lending.wasm" \
node scripts/smoke-auth-v02.mjs
```

[Runbook](../../services/api/docs/lending-demo-local.md) có biến cấu hình local. Harness tự dừng API và DB, nên UUID mẫu dùng để kiểm decode. Một API local cấu hình riêng mặc định dùng `http://127.0.0.1:4020/api/v2`. Chưa chạy Web/iOS và Simulator trên cùng hồ sơ, chưa áp migration lên Supabase hosted và chưa gửi giao dịch Testnet. Gián đoạn được kiểm bằng lỗi tiêm vào simulator.
