# AUTO-01 · Bàn giao Backend

Mốc `READY AUTO-01-API` và `READY AUTO-01-BE` dùng code `0b7ce1fd5b59e65b6ace718d6049273220c11af9` trên `938eb6b`. [Hợp đồng và bảng inbox](../../packages/contracts/v0.2/AUTO-01-API.md) · [Mẫu HTTP](../../packages/contracts/v0.2/auto-01.http-samples.json).

| Ca HTTP | Hồ sơ | Kết quả |
| --- | --- | --- |
| SUCCESS | `3e0029af-b728-4fb4-91ec-285a1cbc2629` | Submit 201 ANALYZING. WASM PASS và fingerprint `f80db97084b7404232cc486952216f835799787c8fbc6eaa254b2c3fac145563` khớp readback. FinTrust APPROVE từ CONTRACT_AUTOMATION, ngân hàng AGREE từ BANK_DELEGATION, điều khoản ACCEPTED, DISBURSED. |
| UNKNOWN rồi đối soát | `f3f91b99-c245-48bc-9f99-b5b7c5a1dc86` | Ban đầu PAYOUT_UNKNOWN, không receipt hoặc loan, gate còn khóa. Admin đọc lại provider rồi nhận DISBURSED. |
| FAILED | `25749fd2-3270-46de-893f-dbb882d1de3b` | PAYOUT_FAILED, hồ sơ đóng. Không biên nhận, loan, lịch hoặc hoa hồng. |

Hồ sơ SUCCESS có loan `b2a77220-1d57-438b-ac01-c755f1c9c12d`, 12 kỳ, một hoa hồng 50.000 ₫ trên 10.000.000 ₫, revision tăng trước khi nhả gate, biên nhận đọc lại được. Submit/accept replay, reconcile song song và chạy lại job giữ một lần ghi provider, một khoản vay, một bộ lịch, một hoa hồng và một thông báo mỗi mốc/người nhận. Inbox đã kiểm với borrower, Owner, Manager, Admin, Staff và tenant ngoài. Trước handoff lender chỉ nhận thông tin tiếp nhận và metadata/PDF bị chặn. PASS có Admin detail và inbox, không có tác vụ trong review queue.

Ca UNKNOWN và FAILED dùng fixture buộc simulator trả trạng thái trên từng hồ sơ. Trigger fixture đã được gỡ sau smoke, trước khi bàn giao runtime. Phần kiểm dùng HTTP Backend và dữ liệu tổng hợp. Lượt UI chéo trên hồ sơ mới còn chờ Web/iOS.

## Runtime và lệnh chạy

- **API chung:** `http://127.0.0.1:4021/api/v2/`.
- **Gói AUTO đang công bố:** package `ef39c3fb-5bd4-4abb-8476-bd14d2975610`, version `b8e7335a-bb8e-4686-baf2-1ebd81133c6f`.
- File `ui-session.json` do harness in đường dẫn chứa login borrower đã onboarding và tài khoản Admin/Owner/Manager/Staff. Borrower có FHS 84 với BIDV mẫu `0000000001`, chưa nộp hồ sơ. Tạo hồ sơ mới cho mỗi lượt và dùng cùng ID trên Web/iOS trong lượt đó.

```sh
bc_root="$(cd ../fintrust-worktree-blockchain && pwd)"
PG_BIN=/opt/homebrew/opt/postgresql@16/bin \
FINTRUST_LENDING_KEEP_UI=1 FINTRUST_LENDING_UI_PORT=4021 FINTRUST_LENDING_SMOKE_PG_PORT=55468 \
FINTRUST_RUN_LENDING_REVIEW_SMOKE=1 FINTRUST_RUN_AUTO01_SMOKE=1 \
FINTRUST_LENDING_MODE=soroban-local \
FINTRUST_LENDING_RUNNER="$bc_root/blockchain/target/debug/fintrust-lending-local" \
FINTRUST_LENDING_WASM="$bc_root/blockchain/target/wasm32v1-none/release/fintrust_lending.wasm" \
node scripts/smoke-auth-v02.mjs
```

Auth/API Phase 04–07 và TH1–TH3 cũ đạt trong cùng smoke. PostgreSQL 16.16 cài mới và nâng cấp v0.4 đều qua `PG_BIN=/opt/homebrew/opt/postgresql@16/bin bash services/api/test/smoke-lending-postgres-demo.sh`. AUTO-01 dùng migration hiện hành qua `202612100013`.
