# Lending demo · HTTP v2

`lending-demo-api-v1` · `fintrust-lending-demo-01` · BE-01 contract for Web and iOS · baseline `6ee7f27`.

- [AUTO-01 · trạng thái, inbox và mẫu HTTP](AUTO-01-API.md)
- [OpenAPI](lending-demo.openapi.yaml) · [role and response fixtures](lending-demo.fixture.json)
- [Base v2 contract](openapi.yaml) · [FTS](SCORE-API.md) · [bank link](BANK-LINK-API.md) · [legacy floor assessment](FLOOR-MANUAL-REVIEW.md)

The OpenAPI file describes the lending demo changes and reused workflow operations. Identity, bank link, Auth and legacy v2 routes retain their base contracts. The entries tagged `x-fintrust-phase` indicate the first implementation checkpoint. Fixture IDs are illustrative and do not require live seed accounts. Select the new workflow by the package version's pinned lending policy. A version without a lending policy uses the historical v2 workflow.

## Conventions

- Paths use `/api/v2`. Success is `{"ok":true,"data":…}`; errors are `{"ok":false,"error":{"code":"…","message":"…"}}`. Clients branch on `error.code`. PDF and Excel successes are binary.
- IDs on HTTP are UUIDs. Monetary fields ending in `Vnd` are whole, nonnegative VND within the JS safe integer range. Positive amount inputs have minimum 1. `Bps` values are integers, with 100 bps equal to 1%. Existing `annualInterestPct` remains a percentage. Timestamps are UTC ISO 8601; date-only values use the business calendar `Asia/Ho_Chi_Minh`.
- `Idempotency-Key` is an opaque, nonblank value up to 120 characters. The server scopes it by actor, resource and operation. Exact replay returns the original successful response, including the application ID. Current state comes from GET. Reusing the key with a different normalized request returns `409 IDEMPOTENCY_CONFLICT`. Provider payout and payment keys belong to server-side operations and remain stable across uncertainty and retry.
- `403` denotes an authenticated role outside the operation. `404` masks missing ownership, tenant, assignment or Admin application scope. The same access check precedes metadata, PDF bytes and view acknowledgement.

## Routes

| Method and path | Consumer | Existing behavior and demo additions |
| --- | --- | --- |
| `GET /health` | Runtime | Preserve `contractVersion`. Add `lendingDemo` with contract name and active profiles when enabled. |
| `POST /auth/login`, `GET /auth/session` | All roles | Reuse v2 session. Role/tenant come from the session. |
| `GET /borrower/identity/status`, `POST /borrower/identity/sessions`, `PUT /borrower/identity/sessions/{id}/captures/{side}`, `POST /borrower/identity/sessions/{id}/complete` | Borrower | Reuse v0.4 synthetic CCCD flow. |
| `GET /borrower/bank-link`, `POST /borrower/bank-link/sessions`, `POST /borrower/bank-link/sessions/{id}/confirm` | Borrower | Reuse v0.4 bank link and consent. |
| `POST /borrower/score/calculate`, `GET /borrower/score` | Borrower | Reuse v0.4 score response. Add current borrower state revision for refreshed demo assessments. |
| `GET /public/packages`, `GET /public/packages/{id}` | Public | Keep public package ID and package version ID. Add disbursement mode for lending demo packages. |
| `GET/POST /lender/package-versions`, `PATCH /lender/package-versions/{id}` | Owner/Manager | Create or copy to draft with POST, passing `packageId` for a new version of an existing package. PATCH accepts the complete editable draft input. |
| `POST /lender/fts-floor/suggestions` | Owner/Manager | Legacy terms still work. `expectations` participates in the demo suggestion fingerprint when sent. |
| `GET /lender/package-versions/{id}/policy`, `POST /lender/package-versions/{id}/publish`, `POST /lender/package-versions/{id}/hide` | Owner/Manager | Publish returns the requested version, which may be pending synchronization. Poll the policy or version list. Hide withdraws from public lookup and new submissions. |
| `GET /borrower/application-eligibility?packageVersionId=…`, `POST /borrower/applications` | Borrower | Eligibility is advisory. Existing submit shape, 201 and ID remain. Demo rechecks under lock. A validated FTS below floor can submit. |
| `GET /borrower/applications`, `GET /borrower/applications/{id}` | Borrower | List is an array; detail contains `application` and `receipt`. |
| `GET /admin/review-queue`, `GET /admin/applications/{id}`, `POST /admin/applications/{id}/decision` | Admin with scope | Queue for actionable exceptions once their reports exist. PASS is visible in Admin detail. |
| `GET /lender/applications`, `GET /lender/applications/{id}`, `PUT /lender/applications/{id}/assignment` | Tenant | Owner/Manager assign active Staff to handed-off manual cases. Staff read and decide only assigned manual cases. |
| `GET /{audience}/applications/{id}/report`, `GET /{audience}/applications/{id}/report/versions/{versionId}/pdf`, `PUT /{audience}/applications/{id}/report/versions/{versionId}/viewed` | `admin` or `lender` | Keep PDF endpoints. Lender requires handoff. Admin reissue remains `POST /admin/applications/{id}/report/versions`. |
| `POST /lender/applications/{id}/decision`, `GET /lender/applications/{id}/receipt` | Tenant | The baseline runtime uses `/decision`; `/bank-decision` is documented in the older OpenAPI and is a demo alias. Manual decision body stays `AGREE\|DECLINE` with reason and viewed report version. |
| `GET /borrower/applications/{id}/terms`, `POST /borrower/applications/{id}/terms/accept` | Borrower | Terms acceptance preserves response shape. Demonstration payout may remain pending with `receipt: null`. |
| `GET /borrower/disbursement-summary` | Borrower | The baseline runtime uses this singular path. Demo also accepts the older documented `/borrower/disbursements/summary`. |
| `GET /borrower/loans`, `GET /borrower/loans/{id}`, `GET /borrower/loans/{id}/installments`, `POST /borrower/loans/{id}/installments/{installmentId}/payments` | Borrower | List, details, schedule and manual payment. An installment payment returns its processing status and receipt when confirmed. |
| `GET/POST /borrower/loans/{id}/autopay`, `POST /borrower/loans/{id}/autopay/cancel` | Borrower | Confirm fee and authority with an Idempotency-Key. After cancel, a new key is required to authorize again. |
| `GET /inbox`, `PUT /inbox/{id}/read` | Authenticated | Lending submit emits one `APPLICATION_ANALYZING` per active Owner/Manager in the package tenant, with `applicationId`, `status: ANALYZING`, and `reportId: null` plus normal inbox bookkeeping. `REPORT_READY` is a separate notice upon handoff. |
| `GET /lender/dashboard`, `GET /lender/dashboard.xlsx`, `GET /admin/dashboard`, `GET /admin/dashboard.xlsx` | Owner/Manager or Admin respectively | Apply identical filters to JSON and Excel. Lender tenant comes from the session. Optional Admin organization filter. |
| `POST /admin/organizations/{id}/lending-status`, `POST /admin/applications/{id}/payout/reconcile` | Admin | Separate intake pause/stop from identity status. Payout reconcile performs Bank simulator readback. |

The demo clock, forced simulator responses and job triggers run from Backend local tooling against an isolated database. They are not exposed to borrower and lender sessions. Seed/reset applies only to a disposable local database.

## Admin demo preview

`GET /api/v2/admin/demo-preview/events` requires a Bearer token for an active `PLATFORM_ADMIN`.
It serves `text/event-stream` with `event: preview` frames and decimal-string IDs. Save the ID after
processing each frame and send it back in the `Last-Event-ID` header on reconnect. The cursor is
exclusive. The stream sends heartbeat comments and rotates connections after about one minute.
The available history consists of transitions captured since migration 202612110003.

The payload contains application ID, package name, phase, status and event time. For
`CONTRACT_RESULT`, checks are derived from the saved decision and pinned policy. Active checks
with no failure reason pass when a receipt verifies that the contract completed all evaluations.
Later lifecycle milestones carry the same checks. Disabled optional checks are skipped. Without evidence a check is unknown. `RPC_RETRY`,
`DATA_REQUIRED` and `REPORT_RETRY` describe technical processing and have no checks.
Use the [SSE fixture](demo-preview.fixture.sse) and the `DemoPreviewEvent` schema in the OpenAPI document.

## Application, decisions and disbursement

`status` is the application lifecycle. `adjudication.processingStatus` tracks analysis and recovery. `adjudication.outcome` holds the immutable credit outcome. `decisions.fintrust` and `decisions.bank` are independent authorizations. `payout.status` describes the provider operation. The loan has its own status and schedule. Demo rows carry these additive fields; clients tolerate absent fields on historical responses. See fixtures for exact examples.

| Application `status` | Trigger | Outcome and decision | UI label |
| --- | --- | --- | --- |
| `DRAFT` | Historical unsubmitted record | No outcome | Bản nháp |
| `ANALYZING` | Submission accepted with snapshot and policy | `QUEUED` / `EVALUATING` / `DATA_REQUIRED` / `RPC_RETRY` / `REPORT_PENDING`. Outcome can already be set while PDF is pending. | Đang phân tích |
| `WAITING_FINTRUST_ADMIN` | TH2/TH3 report generated | Both return `CONTRACT_FAIL` from `CONTRACT`. The below-floor case includes `FTS_FLOOR`. | Chờ Admin |
| `FINTRUST_DECLINED` | Scoped Admin declines | Preserve the outcome. Append decision `DECLINE` from `FINTRUST_ADMIN`. Release gate. | Đã từ chối |
| `PENDING_BANK_CONFIRMATION` | TH1 auto approval or Admin approval, and mode `MANUAL` | TH1 `CONTRACT_PASS`; FinTrust `APPROVE` by `CONTRACT_AUTOMATION`. For TH2/TH3 append `FINTRUST_ADMIN` approval and retain the outcome. Publish handoff. | Chờ ngân hàng |
| `BANK_DECLINED` | Authorized bank operator declines manual case | Append `DECLINE` from `BANK_MEMBER`. Release gate. | Đã từ chối |
| `AWAITING_TERMS_ACCEPTANCE` | Bank member agrees or the version delegates `AUTO` | Append bank `AGREE` from `BANK_MEMBER` or `BANK_DELEGATION`. Pin terms. AUTO uses both TH1 and Admin exception approvals. | Chờ chấp thuận điều khoản |
| `TERMS_EXPIRED` / `CANCELLED` | Closing transition before transfer, with audit | Release gate after closing. Time alone cannot release an accepted payout. | Điều khoản hết hạn / Đã hủy |
| `PAYOUT_PENDING` | Terms accepted and payout requested | `PENDING` or `SENT`. Gate stays closed to new applications. | Đợi giải ngân |
| `PAYOUT_UNKNOWN` | Provider ambiguous | `UNKNOWN`. Reconcile by provider key. Gate stays closed. | Đang đối soát |
| `PAYOUT_FAILED` | Provider has a definitive failure | Confirmed `FAILED` closes the application, retains the failed payout and releases the gate. | Giải ngân chưa thành công |
| `DISBURSED` | Provider confirmed and settlement committed | `SUCCESS`. Loan `ACTIVE`. Gate releases after obligation state and refreshed assessment are ready. | Đang vay, then Đã tất toán when loan is `SETTLED` |

Adjudication processing ends with `COMPLETE` once the outcome and report have been persisted and routed. Decision entries contain stage, decision, source, actor ID when applicable, reason and timestamp. Reasons are required for existing Admin and manual bank decision calls. Borrower receives a permitted decline reason. Internal rule detail and technical diagnostics are scoped.

Lender Owner/Manager can receive an `AnalysisNotice` shaped as `{ id, status: "ANALYZING", message: "FinTrust đang phân tích hồ sơ." }` until handoff. Lists accept either this notice or the full application DTO; lender detail follows the same union. Before handoff, report, PDF and viewed endpoints return 404, including when the Admin report exists. Borrower cannot call those routes. After handoff, Lender Owner/Manager receive the pinned assessment and narrative in the lender PDF and metadata, with source `GEMINI` or `TEMPLATE_FALLBACK`. Assigned manual Staff receives a reduced lender PDF and metadata with source `TEMPLATE_FALLBACK`, with scores, rule details and the generated narrative excluded. Admin reads a separate PDF under an Admin scope. Official outputs are pinned from the assessment and credit decision. PDF version IDs are checked against the audience, app and view acknowledgement prior to manual decisions.

Older lending records may still return `FLOOR_NOT_MET` with source `BACKEND_FLOOR`.
New applications for LendingRules-managed packages always queue an evaluate job.

## Policy, snapshots and ABI boundary

- Draft accepts bounded package terms, expectations, manual or suggested floor, mode, and rule settings. The policy is frozen at the publish request with a confirmed policy text version `LENDING-DEMO-POLICY-1`, confirmer user ID and timestamp. The same text version is required for confirmation of AUTO delegation. Both consents are recorded when AUTO is selected. A fingerprint stale on any normalized suggestion input returns 409. Manual entry uses explicit floor confirmation without an AI fingerprint.
- Managed version states are `DRAFT`, `PENDING_POLICY_SYNC`, `PUBLISHED`, `HIDDEN`, `SUPERSEDED`. Policy sync is `PENDING`, `SYNCED` or `RETRY`. The previous public version stays available until publish of the new version commits after sync. Already-pinned applications and loans keep the original version.
- Under a borrower-row lock, replay is checked, the gate is checked across organizations, the offer and active consent are revalidated, and the package version, immutable policy, assessment, obligation revision and financial snapshot are pinned in one transaction with the job record. Uniqueness enforces the single new open application, even across packages. A valid successful replay precedes the gate check. During migration, any still-open historical application also blocks new demo submission. Legacy DTOs and legacy-only retry behavior stay available when using historical packages outside the demo.
- Obligations are keyed by confirmed source and reference, with a canonical debt ID for verified cross-source matches. A provider item matched to a FinTrust loan is counted once using the FinTrust amount and schedule. Unmatched verified external items remain distinct with provenance. Conflicting or incomplete required provenance enters `DATA_REQUIRED`. Revisions advance with the effective obligation or repayment state; each assessment stores the originating bank snapshot and revision. Current monthly obligation and the first proposed scheduled payment are separate integer VND inputs. The contract adds them and compares to the absolute monthly limit in VND. Principal-only debt estimation used by FTS and the contractual installment used for policy projection are versioned independently.
- `FTS-DEMO-5-V1`: expose the model's cash flow and repayment capacity scores internally. For the v0.4 inputs, estimated monthly payment is `ceil(outstandingDebtVnd / remainingDebtMonths)` when debt exists; monthly payment zero when there is no debt. For positive income, `cashFlow = clamp(floor(200 * max(income - essentials - estimatedPayment, 0) / income), 0, 100)`, `repaymentCapacity = clamp(100 - floor(200 * estimatedPayment / income), 0, 100)`. Total is `floor((7*cashFlow + 3*repaymentCapacity + 5)/10)`. Savings, reserve and income stability are nullable and disabled in demo fixture v1. Missing required rules never produce a credit FAIL.
- ABI `lending-rules-v1` uses the verified BC-01 wire format. The semantic input includes isolated demo application and borrower references, policy version, attempt/revision, freshness, total and enabled components, outstanding/current/projected obligation, active overdue and late history, amount and term. The BC-01 draft specifies `register_policy`, `sync_borrower_revision`, `evaluate` and `get_decision`. Backend projects `repaymentCapacity` to `component_scores.debt_capacity`, uses the package family opaque ID and version as `PolicyRef`, and starts borrower revision and attempt at 1. The projection uses absolute `max_monthly_obligation_vnd`, nullable `max_active_overdue_days`, and nullable `max_late_installments`. Late installments count each distinct confirmed late installment across retained history, including cured and active overdue installments. Active overdue days are the maximum days late among unpaid installments. Snapshot validity is at most 900 seconds; retry compares XDR request fingerprints on the original deployment. The BC-01 draft owns wire order, types, digest, TTL and error IDs. Backend excludes wire identifiers from HTTP.
- Rule reasons exposed to Admin are stable domain codes `FTS_FLOOR`, `CASH_FLOW`, `REPAYMENT_CAPACITY`, `SAVINGS`, `RESERVE`, `INCOME_STABILITY`, `PROJECTED_OBLIGATION`, `ACTIVE_OVERDUE`, `LATE_HISTORY`, `AMOUNT`, `TERM`. Soroban uses reason IDs 1–11 in that order and ID 12 for `PROJECTED_DTI`. Final translation is reviewed with Blockchain. Inclusive threshold comparisons pass at equality. Report templates and technical processing do not change the outcome.
- `rules.maxProjectedDtiBps` is an optional, versioned threshold. `3500` means 35%. A missing key or `null` keeps the existing evaluation policy. When the threshold is configured, the report provides `projectedDti` with its formula, assessed percentage, limit and status to authorized Admins and lender reviewers.

The ABI vectors use their own policies to exercise boundaries, including a 3,000,000 VND example ceiling. The HTTP wizard fixture uses a 5,000,000 VND ceiling. Both project as decimal `u64` values without scaling.

## Loan, commission and reports

- The confirmed payout transaction creates one loan, deterministic installment schedule, one commission ledger entry, audit and proof outbox. A second callback with the same confirmed provider/payout key returns the same result. Fee is 50 bps, rounded half up in VND with integer arithmetic. The amount is the amount actually disbursed. `50000000` VND → `250000` VND commission.
- The borrower pays one scheduled installment at a time. Success marks `PAID` and produces a receipt. Pending or unknown manual/automatic processing shares a single in-flight installment guard. Dates move from `DUE` to `OVERDUE` during daily processing. One overdue event per installment and local calendar day. An already-paid installment produces no AutoPay debit, including after job retry. A loan is `SETTLED` after all installments have confirmed payments.
- AutoPay has a versioned 19000 VND fee charged successfully at most once per loan. Keep the same key while the fee is `PENDING` or `UNKNOWN`. A new key after terminal `feeStatus: FAILED` permits a fresh fee attempt. After cancellation, replay returns current state without renewing the authorization. A new key can authorize again and reuses an already confirmed fee. Free reminders occur at 3/1 days and AutoPay reminders at 10/5/3/1 days before due, with insufficient balance alerts for AutoPay and late reminders for both. Jobs use local business days and stable per-installment keys.
- Dashboard `from` inclusive and `to` exclusive, as local business dates. Counts are grouped by application status. Paid out totals use confirmed payouts. Loan snapshots expose active/overdue counts. Ledger totals are separated as accrued, received, outstanding and reversed. Empty counts and totals are zero. Excel returns the same scope as JSON with `Content-Disposition: attachment`. Paused intake hides packages and blocks new applications while preserving servicing access. Stopping requires zero in-flight applications and zero active/unsettled loans under the organization lock.

## Error mapping

| HTTP | Code | Handling |
| --- | --- | --- |
| 401 | `UNAUTHENTICATED` | Renew session. |
| 403 / 404 | `FORBIDDEN` / `NOT_FOUND` | Role denied / inaccessible entity or report. |
| 409 | `APPLICATION_IN_PROGRESS` | Exact message “Bạn đang có gói vay cần xử lý, vui lòng đợi”. Show existing application list. |
| 409 | `IDEMPOTENCY_CONFLICT`, `INVALID_STATE`, `CONFLICT` | Keep original keys for retries, refresh resource if state changed. |
| 409 | `FTS_SUGGESTION_STALE`, `CONSENT_POLICY_STALE` | Refresh inputs and confirm the current version. |
| 409 | `POLICY_SYNC_PENDING`, `ORGANIZATION_INTAKE_PAUSED`, `ORGANIZATION_OBLIGATIONS_OPEN` | Refresh offer/organization. Stop is blocked while obligations are open. |
| 409 | `REPORT_VERSION_STALE`, `REPORT_VIEW_REQUIRED` | Fetch and acknowledge the current report. |
| 422 | `VALIDATION`, `PRECONDITION_FAILED`, `SCORE_INPUT_INVALID` | Correct input or finish identity, consent, bank link or score. |
| 503 | `SCORE_ENGINE_UNAVAILABLE`, `FTS_SUGGESTION_UNAVAILABLE`, `TEMPORARILY_UNAVAILABLE` | Retry with same key where applicable. |
| 200 / 201 | `RPC_RETRY`, `DATA_REQUIRED`, `PAYOUT_UNKNOWN` in DTO | Accepted and recoverable; no business failure or denial. Gemini 429 selects the template fallback. |

## Migration and reuse

Apply PostgreSQL migrations in lexical order as `fintrust_migrator`, following `bootstrap_demo_roles.sql` when initializing a database. Start the API as restricted `fintrust_runtime` after schema verification. Install the demo seed only in an isolated local DB. Introducing immutable lending rows retains legacy assessments, floor snapshots, idempotency responses, prices, approvals and payouts. Historical rows remain readable by their existing IDs, including historical receipt/PDF links under their established rules. Demo decision/payout metadata is populated only where the new workflow has evidence. Historical finalized applications are not reopened; legacy unresolved rows remain visible to the transition gate. Report any pre-existing multiple open applications before enabling new intake; do not rewrite historical decisions to resolve them.

Implementation entry points reviewed at baseline:

| Reuse | Current service |
| --- | --- |
| Submit, lists, decisions, assignment, tenant DTO | `applications-v02.mjs`, `application-access-v02.mjs`, `phase06-routes-v02.mjs` |
| PDF storage, render, per-actor view and audit | `application-reports-v02.mjs`, `report-template-v02.mjs`, `report-pdf-v02.mjs` |
| Draft, publish, public selectors, normalized suggestion input | `catalog-v02.mjs`, `lender-floor-v04.mjs` |
| Active consent, snapshot, model, local/Soroban scoring | `bank-link-v04.mjs`, `score-v04.mjs`, `score-engine-v04.mjs` |
| Terms and payout history | `disbursements-v02.mjs`, migrations `202612040002`, `202612040008` |
| Stable idempotency and proof delivery | `phase04-db.mjs`, `blockchain-proof-v03.mjs`, `blockchain-worker-v03.mjs` |

Review anchors are the ABI-to-domain projection, policy bounds, demo fixture thresholds, processing/status strings, report audience fields, obligation merge provenance and due-date/rounding conventions. The profile defaults to API port `4020` on loopback. Server configuration names include `FINTRUST_ENV`, `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `FINTRUST_INVITATION_SECRET`, `FINTRUST_SCORE_ENGINE`, `FINTRUST_FLOOR_DEMO_FALLBACK` and the existing `FINTRUST_BLOCKCHAIN_MODE`. Final lending adapter and simulator configuration belongs in the implementation runbook.
