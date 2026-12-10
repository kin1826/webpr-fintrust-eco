# READY BE-06 · Dashboard, Excel, organization intake and full-flow smoke

| Item | Evidence |
| --- | --- |
| Run | `fintrust-lending-demo-01` |
| Branch | `feat/lending-demo-backend` |
| Contract | [LENDING-DEMO-API.md](../../packages/contracts/v0.2/LENDING-DEMO-API.md) |
| Migration | `202612100011_lending_demo_lifecycle.sql` (`organizations.lending_status`) |
| Runbook | [lending-demo-local.md](../../services/api/docs/lending-demo-local.md) |
| Status | **READY** for Web/iOS connection on a local disposable database |

## Delivered

- `GET /lender/dashboard` and `GET /admin/dashboard` accept `from` (inclusive) and `to` (exclusive) local business dates. Lender scope comes from the session; Admin may pass `organizationId`.
- Metrics: application counts by status, confirmed payout count/amount, active/settled loans, overdue and late installment counts, and commission ledger totals for `ACCRUED`/`RECEIVED`/`OUTSTANDING`/`REVERSED`. Empty values are zero.
- `GET /lender/dashboard.xlsx` and `GET /admin/dashboard.xlsx` return the same scope as JSON with `Content-Disposition: attachment`. The workbook is generated without adding a dependency.
- `POST /admin/organizations/{id}/lending-status` toggles `ACTIVE`/`PAUSED`/`STOPPED`. Paused organizations disappear from the public catalog and reject new applications with `ORGANIZATION_INTAKE_PAUSED`; existing servicing stays available. Stop returns `409 ORGANIZATION_OBLIGATIONS_OPEN` while applications or active loans remain.
- Dashboard routes require Owner/Manager or Admin. Staff receives `403 FORBIDDEN`.

## Full-flow local evidence

`PG_BIN=/opt/homebrew/opt/postgresql@16/bin bash services/api/test/smoke-lending-postgres-demo.sh` passed on both databases:

- `D06` intake: two concurrent package requests produced one application; exact retry returned the original.
- `D07` AUTO disbursement and one loan/commission/proof; repeated acceptance did not create a second loan.
- `D08` manual payment, AutoPay with no debit for the already-paid installment.
- `D09` reminder and overdue-proof idempotency.
- `D10` insufficient-balance AutoPay.
- `D11` reloan pins a newer financial revision.
- `D12` repeated/unknown payout callback readback creates one loan.
- `D13` pause hides packages, stop is blocked while obligations are open, dashboard JSON and XLSX match, Staff is denied.

`unzip -t` validated the generated workbook container. `node scripts/smoke-auth-v02.mjs` passed Phase 04–07 and Auth regression with the new schema.

## Connect

- Base URL: `http://127.0.0.1:4020/api/v2`.
- Web/iOS fixtures: `lifecycle.dashboard`, `lifecycle.demoClock`, `lifecycle.demoJobRequest` and `lifecycle.errors.pausedIntake`/`stopWithObligations`.
- Excel is real `.xlsx` (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`).
- Error codes: `ORGANIZATION_INTAKE_PAUSED`, `ORGANIZATION_OBLIGATIONS_OPEN`, `VALIDATION`, `FORBIDDEN`, `NOT_FOUND`.
- Keep `FINTRUST_LENDING_DEMO_CONTROLS` unset outside disposable local demos.

## Limits

- Dashboard queries are demo-scale; no materialized views or pagination yet.
- Organization `lending_status` is separate from identity review `organizations.status`.
- Excel values are a single Dashboard sheet; no charts or pivot tables.
