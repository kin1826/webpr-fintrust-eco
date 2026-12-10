# READY BE-04 · Terms, disbursement, loan and commission

| Item | Evidence |
| --- | --- |
| Run | `fintrust-lending-demo-01` |
| Branch | `feat/lending-demo-backend` |
| Base | commit `Implement lending demo BE-04 to BE-06 lifecycle`, parent `9a1f2bc` |
| Contract | [LENDING-DEMO-API.md](../../packages/contracts/v0.2/LENDING-DEMO-API.md) |
| Migration | `supabase/migrations/202612100010_lending_demo_bank_simulator.sql`, `202612100011_lending_demo_lifecycle.sql` |
| Runbook | [lending-demo-local.md](../../services/api/docs/lending-demo-local.md) |
| Status | **READY** for Web/iOS connection on a local disposable database |

## Delivered

- Terms offer and acceptance for lending applications: `GET /borrower/applications/{id}/terms`, `POST /borrower/applications/{id}/terms/accept`; exact replay returns the same application and a missing receipt while the provider result is uncertain.
- `AUTO` policies use the delegated bank agreement (`CONTRACT_AUTOMATION`) after TH1 PASS or an Admin exception approval. `MANUAL` policies wait for an Owner/Manager bank decision through `POST /lender/applications/{id}/decision` (alias `/bank-decision`).
- Bank simulator provider (`FINTRUST_BANK_SIMULATOR`) with a separate durable operation ledger, stable provider key, `SUCCESS`/`UNKNOWN`/`FAILED` acknowledgements and readback.
- Unknown payout sets `PAYOUT_UNKNOWN` and keeps the borrower gate closed. `POST /admin/applications/{id}/payout/reconcile` reads the provider result and settles.
- Confirmed payout creates exactly one `lending_loans` row, a deterministic `lending_installments` schedule, one `lending_commissions` row at 50 bps rounded half up, one disbursement proof, audit and notification. `50000000` VND produces `250000` VND commission.
- Settlement updates the FinTrust obligation source and pins a new `lending_financial_states` revision before the application becomes `DISBURSED` and the open-application gate releases.
- Application DTO now carries additive `decisions.bank`, `payout` and `loan` fields; legacy v2 applications keep their old DTOs because the new workflow is selected by the pinned lending policy.

## Local evidence

`PG_BIN=/opt/homebrew/opt/postgresql@16/bin bash services/api/test/smoke-lending-postgres-demo.sh` passed on clean and v0.4 upgrade databases:

- `D07` AUTO authorization, one loan, 12 installments, `50000` commission and one proof. A repeated acceptance returned the same loan.
- `D12` `UNKNOWN` payout stayed in `PAYOUT_UNKNOWN` with `receipt: null`; Admin readback created exactly one loan.
- `PG_BIN=/opt/homebrew/opt/postgresql@16/bin node scripts/smoke-auth-v02.mjs` passed Phase 04–07 and the Auth regression with the new schema and DTO joins.

## Connect

- Base URL: `http://127.0.0.1:4020/api/v2`.
- Demo controls need `FINTRUST_LENDING_DEMO_CONTROLS=1`; the simulator copy runs only when `DATABASE_URL` points to localhost.
- Web/iOS can use the existing role/application examples plus the additive `lifecycle.terms`, `lifecycle.accept`, `lifecycle.loan`, `lifecycle.unknownPayout` and `lifecycle.demoClock` blocks in `lending-demo.fixture.json`. IDs are illustrative, not seeded rows.
- Error codes used by this phase: `INVALID_STATE`, `CONFLICT`, `PRECONDITION_FAILED`, `NOT_FOUND`, `FORBIDDEN`, `TEMPORARILY_UNAVAILABLE`.

## Limits

- PostgreSQL 16.16 local and local Auth/API only. No hosted Supabase or network payment was used.
- The simulator is a provider stub; a real bank adapter is out of scope.
- `202612100010`/`011` must be applied as `fintrust_migrator` before starting the runtime.
