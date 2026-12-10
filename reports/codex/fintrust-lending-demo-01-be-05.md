# READY BE-05 · Payments, AutoPay, reminders and overdue proofs

| Item | Evidence |
| --- | --- |
| Run | `fintrust-lending-demo-01` |
| Branch | `feat/lending-demo-backend` |
| Contract | [LENDING-DEMO-API.md](../../packages/contracts/v0.2/LENDING-DEMO-API.md) |
| Migration | `202612100011_lending_demo_lifecycle.sql` |
| Runbook | [lending-demo-local.md](../../services/api/docs/lending-demo-local.md) |
| Status | **READY** for Web/iOS connection on a local disposable database |

## Delivered

- Manual payment: `POST /borrower/loans/{id}/installments/{installmentId}/payments`, empty body, `Idempotency-Key` required. Success marks the installment `PAID`, returns a receipt and updates the loan/obligation state.
- One in-flight guard per installment. Pending/unknown retries reuse the provider key; an unknown result is reconciled on the next request. An already-paid installment is a no-op.
- Loan `SETTLED` only after every installment has a confirmed payment. Catch-up and settlement recompute the FinTrust obligation source and FHS revision.
- AutoPay: `GET/POST /borrower/loans/{id}/autopay`, `POST /borrower/loans/{id}/autopay/cancel`. Separate authorization plus a `19000` VND fee once per loan; the agreement is `ACTIVE` only after the fee is confirmed.
- Reminders use `lending_business_date()` (`Asia/Ho_Chi_Minh` plus the demo offset). Free loans get `FREE_T3`/`FREE_T1`; AutoPay loans get `AUTOPAY_T10`, `T5`, `T3`, `T1`, `DUE`, `INSUFFICIENT` and `LATE`. Insufficient balance does not mark the installment paid.
- One overdue proof per installment and local business day, stored in `lending_lifecycle_proofs` with the ABI-compatible hash helper. Running the same day twice does not duplicate reminders or proofs.
- Daily jobs are idempotent through unique keys and `lending_daily_runs` counters.

## Local evidence

The PostgreSQL smoke passed on clean and v0.4 upgrade databases:

- `D08` manual payment receipt, AutoPay active, one `19000` fee across two enable calls, no AutoPay debit for the installment already paid manually, and an FHS obligation refresh.
- `D09` a single `AUTOPAY_T3` reminder after two runs for the same day, two overdue daily proofs on consecutive days, and `OVERDUE`/`overdue_days=2`.
- `D10` forced `INSUFFICIENT_FUNDS` created an `AUTOPAY_INSUFFICIENT` reminder and left the installment `DUE` with no payment.
- The auth regression (`scripts/smoke-auth-v02.mjs`) passed with the new tables and joins.

## Connect

- All routes are under `http://127.0.0.1:4020/api/v2`.
- Web/iOS fixtures: `lifecycle.manualPayment`, `lifecycle.autopay`, `lifecycle.reminders` and `lifecycle.loan.installments` in `lending-demo.fixture.json`; IDs are illustrative.
- Set `FINTRUST_LENDING_DEMO_CONTROLS=1` only for local demos. `GET/POST /admin/demo/clock` moves the business date and `POST /admin/demo/jobs` runs servicing for an optional `businessDay`/`autopayScenario`.
- Demo clock sequence: set `offsetDays` so the first due date is near today, run `/admin/demo/jobs`, then repeat the same day to prove no duplicate reminders. Move forward one day at a time to collect overdue proofs.
- Error codes: `INVALID_STATE`, `CONFLICT`, `IDEMPOTENCY_CONFLICT`, `VALIDATION`, `NOT_FOUND`, `FORBIDDEN`.

## Limits

- Reminder delivery is in-app notifications only; no email/SMS/push provider is wired.
- The AutoPay debit is a simulator operation; real account debits are out of scope.
- Late fees and penalty interest are not part of this demo.
