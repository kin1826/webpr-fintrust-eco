# FinTrust lending demo Backend · checkpoint runbook

Run `fintrust-lending-demo-01`. Use an isolated PostgreSQL instance or cluster for this run. The original v2 endpoints are under `/api/v2`. The default API port is `4020` on loopback. Set `PORT` to a free local port when running other demos.

## PostgreSQL verification

From the repository root, with a local PostgreSQL bin directory available:

```sh
PG_BIN=/absolute/path/to/postgresql/bin bash services/api/test/smoke-lending-postgres-demo.sh
```

The harness starts a disposable Unix-socket PostgreSQL cluster. It creates two databases, applies migrations `202612100001`–`202612100003` plus `202612100010`–`202612100011` as the schema owner, and uses `fintrust_runtime` for application operations. The clean path applies the lending migrations before seeds. The upgrade path installs the v0.4 seeds and a score captured before lending, then verifies that the score of 84 gains the expected 88/73 components and a historical application retains its floor result. Both databases run the Backend intake and lifecycle smoke. Each run prints its data directory and stops the instance at exit.

The intake smoke covers synthetic FHS inputs and model, manual/AI suggestion staleness, policy consent and sync, public visibility, tenant and Staff policy access, two concurrent package requests for one borrower, and idempotent replay. It runs on both the clean and v0.4 upgrade database. It then exercises the lifecycle: AUTO bank authorization and terms, one loan with a deterministic 12-installment schedule, exactly one 0.5% commission, one disbursement proof, repeated acceptance without a second loan, manual payment receipt, AutoPay activation with one 19.000 ₫ fee, obligation/FHS refresh, 3-day and 10/5/3/1 reminders without duplicates, one overdue proof per local day, insufficient-balance AutoPay alerts, reloan with a newer financial revision, UNKNOWN payout readback, organization pause/stop rules and dashboard JSON/Excel parity. It prints D06–D13 markers.

To run this smoke on an already-prepared disposable database, set `FINTRUST_LENDING_SMOKE_ADMIN_URL` and `FINTRUST_LENDING_SMOKE_RUNTIME_URL` in the terminal and run `node services/api/test/smoke-lending-intake-demo.mjs`. Both URLs must use the same local database with a `fintrust_lending_smoke_` name. The runtime connection uses the restricted runtime role.

## API and ledger profiles

Run `node services/api/src/v02-server.mjs` directly. Supply:

| Environment | Purpose |
| --- | --- |
| `FINTRUST_ENV`, `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `FINTRUST_INVITATION_SECRET` | v2 local API, restricted PostgreSQL runtime, local Auth demo and server invitation signing |
| `PORT` | Loopback API port, default 4020 |
| `FINTRUST_FLOOR_DEMO_FALLBACK=1` | Deterministic wizard suggestion fixtures |
| `FINTRUST_SCORE_ENGINE=backend-local` | Versioned integer FHS inputs and outputs. `soroban-local` uses the existing score WASM and corresponding score runner and WASM variables. |
| `FINTRUST_LENDING_MODE=soroban-local`, `FINTRUST_LENDING_RUNNER`, `FINTRUST_LENDING_WASM` | Actual LendingRules WASM inside the local runner, using absolute paths from BC-03 |
| `FINTRUST_LENDING_FIXTURE=1` | Alternative, explicit local fixture profile for exercising workflow with deterministic decisions |
| `FINTRUST_LENDING_GEMINI_KEY`, `FINTRUST_LENDING_GEMINI_MODEL` | Optional server-only narrative generation. Without these the PDF uses template fallback. |
| `FINTRUST_LENDING_DEMO_CONTROLS=1` | Enables the Admin-only local demo clock, servicing job and forced simulator scenarios. Leave unset outside a disposable local demo. |
| `FINTRUST_BLOCKCHAIN_MODE` | Existing application proof settings. Use `off` or `mock` for local smoke. |

## Lifecycle endpoints

These routes are available on the same loopback API. All state and role checks match the contract.

| Method and path | Notes |
| --- | --- |
| `POST /lender/applications/{id}/decision`, `POST /lender/applications/{id}/bank-decision` | Manual bank `AGREE`/`DECLINE`; `bank-decision` is the demo alias |
| `GET /borrower/applications/{id}/terms`, `POST /borrower/applications/{id}/terms/accept` | Accepted terms create the payout request; replay returns the same application |
| `GET /lender/applications/{id}/receipt` | Confirmed payout receipt |
| `GET /borrower/loans`, `GET /borrower/loans/{id}`, `GET /borrower/loans/{id}/installments` | Loan and schedule |
| `POST /borrower/loans/{id}/installments/{installmentId}/payments` | Manual payment, empty JSON body, `Idempotency-Key` required |
| `GET/POST /borrower/loans/{id}/autopay`, `POST /borrower/loans/{id}/autopay/cancel` | One 19.000 ₫ fee per loan |
| `GET /lender/dashboard`, `GET /admin/dashboard` | `from` inclusive, `to` exclusive, local business dates |
| `GET /lender/dashboard.xlsx`, `GET /admin/dashboard.xlsx` | Same filters, `Content-Disposition: attachment` |
| `POST /admin/organizations/{id}/lending-status` | `ACTIVE`, `PAUSED` or `STOPPED`; stop rejects `ORGANIZATION_OBLIGATIONS_OPEN` |
| `POST /admin/applications/{id}/payout/reconcile` | Bank simulator readback for `PAYOUT_UNKNOWN` |
| `GET/POST /admin/demo/clock` | Local tooling only; `{"offsetDays":n}` moves the business date |
| `POST /admin/demo/jobs` | Local tooling only; optional `businessDay` and `autopayScenario` |

Admin demo controls are disabled unless `FINTRUST_LENDING_DEMO_CONTROLS=1`. Set `offsetDays` so the first schedule date is near today, then run `/admin/demo/jobs` to create reminders and overdue proofs. Running the same business day again must not duplicate reminders or payments.

The lending review API smoke expects loopback `FINTRUST_LENDING_SMOKE_API` (default 4519), `FINTRUST_LENDING_SMOKE_DB` for an isolated test database owner, and `FINTRUST_LENDING_SMOKE_AUTH` for local demo Auth. Run `node services/api/test/smoke-lending-review.mjs` after local services are available. Use disposable data because this smoke provisions actors and changes fixture organizations. Server secrets belong in environment variables.

For the combined local review proof, use the same PostgreSQL bin and the Blockchain worktree's local runner and WASM:

```sh
bc_root="$(cd ../fintrust-worktree-blockchain && pwd)"
PG_BIN=/absolute/path/to/postgresql/bin \
FINTRUST_RUN_LENDING_REVIEW_SMOKE=1 \
FINTRUST_LENDING_MODE=soroban-local \
FINTRUST_BLOCKCHAIN_MODE=mock \
FINTRUST_LENDING_RUNNER="$bc_root/blockchain/target/debug/fintrust-lending-local" \
FINTRUST_LENDING_WASM="$bc_root/blockchain/target/wasm32v1-none/release/fintrust_lending.wasm" \
node scripts/smoke-auth-v02.mjs
```

The auth harness creates a disposable local PostgreSQL DB, starts a local Auth stub and the API, applies the v0.2/v0.4 and `202612100001`–`202612100003` plus `202612100010`–`202612100011` migrations, then runs the lending review API smoke with new borrowers. It checks precheck, concurrent submit, idempotent replay/conflict, TH1/TH2/TH3, real local WASM evaluation/readback, zero TH3 evaluations, Admin decisions, PDF scope and lender handoff. It also checks a Staff bank decision after PDF acknowledgement, borrower loan/payment/AutoPay/inbox and dashboard JSON/XLSX over HTTP. In proof mock mode it waits for disbursement and overdue proofs to reach `CONFIRMED` with outbox `DONE`. The same Auth regression also exercises the v0.4 and identity API paths.

The combined smoke preloads a Gemini HTTP stub only in the test API process. TH2 approval checks the successful narrative and `GEMINI` source in lender metadata and PDF. TH3 approval forces a 429 and checks the fallback. The smoke also runs separate TH2 and TH3 declines, checks PDF access before handoff and for unassigned Staff and other tenants, checks assigned manual Staff redaction, and verifies one initial inbox notice per Owner/Manager plus a separate notice at handoff. Production PDF generation uses the pinned assessment and narrative. The demo PDF renderer displays Vietnamese narrative without diacritics, while JSON metadata retains them.

## Tests that run without PostgreSQL

```sh
bc_root="$(cd ../fintrust-worktree-blockchain && pwd)"
FINTRUST_LENDING_RUNNER="$bc_root/blockchain/target/debug/fintrust-lending-local" \
FINTRUST_LENDING_WASM="$bc_root/blockchain/target/wasm32v1-none/release/fintrust_lending.wasm" \
node --test services/api/test/lending-demo-primitives.test.mjs \
  services/api/test/blockchain-proof-v03.test.mjs services/api/test/lender-floor-v04.test.mjs

FINTRUST_LENDING_SDK_ROOT="$PWD" \
node ../fintrust-worktree-blockchain/blockchain/lending/check-vectors.mjs --wasm
```

Local Soroban runner executions verify XDR, contract output, replay, event data and lookup. They generate zero Stellar network transactions. A Testnet proof needs a separate transaction hash and network record.

## Lượt 2

Use [HTTP handoff](lending-demo-http-handoff.md) for live response samples and contract fields. Set `FINTRUST_LENDING_SMOKE_SAMPLES` to a writable path to capture fresh samples. The smoke uses disposable actors and IDs and shuts down its API and Auth stub after verification. The standalone local API defaults to `http://127.0.0.1:4020/api/v2` with an independently configured local DB and Auth.

Apply `202612100012_lending_demo_recovery.sql` after the v0.3 blockchain proof migration and lending migrations through `011`. The normal API starts servicing and recovery automatically. `FINTRUST_LENDING_DEMO_CONTROLS=1` enables the Admin clock and manual job controls on a local DB. The two provider interruption cases in the PostgreSQL smoke inject an exception just before and after the local simulator records a request. Its deterministic provider key is preserved across retry. Proof delivery in the combined smoke uses the local mock proof adapter. TH1/TH2 use the Soroban WASM lending adapter.


## Bật API chung cho Web và iOS

Chạy lệnh smoke HTTP ở trên với thêm `FINTRUST_LENDING_KEEP_UI=1`. Khi smoke qua, harness giữ Auth stub, PostgreSQL tạm và API ở `http://127.0.0.1:4020/api/v2/`. Dòng `Local lending UI API` in đường dẫn file `ui-session.json` có quyền đọc dành cho người chạy, chứa login mẫu Admin, Owner, Staff, package ID và dữ liệu ngân hàng mô phỏng. Đăng ký borrower mới, dùng package trong file và tài khoản BIDV mẫu của VN03 để chạy hồ sơ qua Admin rồi Staff. Dừng bằng Ctrl+C để đóng API và dọn DB tạm. Các ID chỉ có hiệu lực trong phiên đó.

Migration `202612100013_lending_demo_terminal_states.sql` đặt ràng buộc một phí AutoPay đang xử lý hoặc đã thành công cho mỗi loan, và đóng các payout cũ đã xác nhận thất bại. Các key cấp quyền AutoPay phát sinh từ phiên bản này được lưu cho replay. Dữ liệu từ phiên bản trước không có lịch sử key cấp quyền để backfill.
