# READY BE-TERMINAL-FIX

Nhánh `feat/lending-demo-backend`, baseline `9d0929c`. Migration [202612100013](../../supabase/migrations/202612100013_lending_demo_terminal_states.sql) chạy sau `012`.

| Ca | Kết quả |
| --- | --- |
| Replay enable sau hủy | Cùng key trả `CANCELLED`. Key mới trả `ACTIVE` cùng phí `SUCCESS`, không thêm debit. |
| Thử lại phí | Lần thiếu số dư trả `feeStatus: FAILED`, replay giữ kết quả. Hai yêu cầu mới song song cùng dùng một attempt thành công. Ledger có đúng một phí đã thu và giữ bản ghi lần thất bại. |
| Phí UNKNOWN | Cùng key và key mới giữ đúng provider key. Readback thành công sau hủy cập nhật phí, giữ ủy quyền `CANCELLED`. |
| Payout FAILED/UNKNOWN | FAILED giữ provider reference, đóng hồ sơ, ghi một audit và cho phép submit mới. Không sinh khoản vay hay hoa hồng. UNKNOWN giữ gate tới lúc readback. |
| Hồi quy gián đoạn | Payout/payment qua lỗi tiêm trước và sau khi simulator nhận. Replay và đối soát song song giữ một kết quả. |

Probe chạy đạt trên cả PostgreSQL 16.16 cài mới và nâng cấp từ v0.4. Smoke HTTP ở runtime dành cho UI qua v2 Phase 04–07 và TH1–TH3 với Soroban WASM thật. HTTP kiểm cùng key sau hủy và key mới cấp lại quyền. [Phản hồi HTTP thật](../../packages/contracts/v0.2/lending-demo.terminal-http-samples.json).

## Chạy lại

```sh
PG_BIN=/opt/homebrew/opt/postgresql@16/bin bash services/api/test/smoke-lending-postgres-demo.sh

bc_root="$(cd ../fintrust-worktree-blockchain && pwd)"
PG_BIN=/opt/homebrew/opt/postgresql@16/bin \
FINTRUST_RUN_LENDING_REVIEW_SMOKE=1 FINTRUST_LENDING_KEEP_UI=1 \
FINTRUST_LENDING_MODE=soroban-local \
FINTRUST_LENDING_RUNNER="$bc_root/blockchain/target/debug/fintrust-lending-local" \
FINTRUST_LENDING_WASM="$bc_root/blockchain/target/wasm32v1-none/release/fintrust_lending.wasm" \
node scripts/smoke-auth-v02.mjs
```

Runtime đang chạy ở [API local](http://127.0.0.1:4020/api/v2/health). Package `48eaaa92-0cc1-4f9e-95bd-4004cab2dde8`, version `e8c559fc-a0eb-49f5-9210-d676d9e44d2d`. File `ui-session.json` do harness in đường dẫn có login Admin/Owner/Staff. Dùng borrower đăng ký mới với BIDV `0000000003` để tạo mã hồ sơ cho lượt UI chéo. Loan dùng lấy mẫu HTTP là `91b18e3f-2882-4cdd-95de-6410806817d0`. Tích hợp UI Web/Simulator trên cùng hồ sơ còn chờ nghiệm thu.

Các key enable ghi trước migration chưa được ứng dụng cũ lưu nên không thể backfill. Cam kết replay dựa trên các key được ghi từ bản sửa này.
