# FinTrust lending demo Backend · implementation checkpoint

| Item | Evidence |
| --- | --- |
| Run | `fintrust-lending-demo-01` |
| Branch | `feat/lending-demo-backend` |
| Baseline and committed contract | `6ee7f27` and `34277fa` |
| HTTP contract | [BE-01 contract and fixtures](fintrust-lending-demo-01-be-01.md) |
| Code under review | Worktree changes in `services/api/`, `supabase/` and Backend smoke files. Shared prompt contents remained at blob `757ef3d1fbb507138205d5c6a63426505a1d1672`. |
| Verified runtime | PostgreSQL 16.16, local Auth demo and API, local Soroban WASM. The exact run commands and limits are in the [runbook](../../services/api/docs/lending-demo-local.md). |
| Local execution | [Runbook and reproduction](../../services/api/docs/lending-demo-local.md) |

## Handoff

- `ACK BC-02` `ef3431e37f8107bd0962ff6d8eedeb79ced2dd6a` and `ACK BC-03` `2fb6bf33b8df6bc22d3ee2158ede348f065978c8`. Backend verified the WASM checksum `bb3f9b0aee3ca73950a452f802c4e81e83e17872b6952ead002973ecb945e2cc`, called policy sync/evaluate and read back TH1/TH2 decisions with matching request fingerprints. The shared BC checker passed 32 sequences/62 calls for XDR and local Soroban WASM, including event topics/data and lifecycle hash vectors. Backend checked per-call events and `DATA_REQUIRED` separately. Evidence is local; no Testnet transaction was sent.
- **READY BE-02 ·** FTS v0.4 component backfill, obligation provenance/revision snapshots, immutable policy/version consent, draft/update/hide/publish and sync worker, atomic intake and one-open-app gate are implemented. The PostgreSQL smoke passed both clean install and upgrade from a v0.4 database with a pre-existing assessment and submitted application. It preserved the old floor result and backfilled the old score 84 to components 88/73. Both databases passed concurrent submission (one application) and exact idempotent replay. See [local runbook](../../services/api/docs/lending-demo-local.md).
- **READY BE-03 ·** API and Contract smoke passed on PostgreSQL 16.16, local Auth/API and the actual local Soroban runner/WASM. Package fixture floor 84 precheck returned `84/84` for VN01 and `32/84` for VN03; both remain submittable for downstream policy review. TH1 `79ae080d-dc52-40a9-953c-c7331a7a7337` read `CONTRACT_PASS`, fingerprint `244f10007caf70368ac068001d31c94421acc845b43f158a9eb3ed5a75f1d228`. TH2 `2ddb696a-7e31-468a-9200-536369ca1231` read `CONTRACT_FAIL`, fingerprint `6feacad7b8557d3920147702744b56edfdc4c9150234fde70126d7adb78f8ab1`. TH3 `02a0c785-2c09-42a2-b98a-bd566ebb6f7c` was `FLOOR_NOT_MET` and had zero evaluation attempts. Only TH1/TH2 had durable XDR attempts; both stored fingerprints matched readback. TH2 was declined with a reason; TH3 was manually approved and handed off. Lender report/PDF/view routes were denied before handoff. Same-key replay returned the original application; changed body returned `IDEMPOTENCY_CONFLICT`. Concurrent submissions produced one application.
- PDF coverage used a synthetic Gemini 429 and a valid structured Gemini response. Fallback metadata and Admin/lender audience separation were checked. This was a local stub response, not a live Gemini request.
- **READY BE-04 ·** Terms acceptance, AUTO/MANUAL bank authorization, Bank simulator submit/readback, single loan with deterministic schedule, one 50 bps commission (`50000000 → 250000`), disbursement proof, `PAYOUT_UNKNOWN` reconcile and obligation/FTS refresh before gate release. Evidence: `D07`, `D12` and the auth regression. See [BE-04 report](fintrust-lending-demo-01-be-04.md).
- **READY BE-05 ·** Manual installment payment, AutoPay authorization with one `19000` VND fee per loan, free/AutoPay reminder schedules, insufficient-balance alert, no duplicate payments/reminders and one overdue proof per local day. Evidence: `D08`–`D10` and the auth regression. See [BE-05 report](fintrust-lending-demo-01-be-05.md).
- **READY BE-06 ·** Lender/Admin dashboard, matching `.xlsx` export, organization pause/stop with `ORGANIZATION_INTAKE_PAUSED`/`ORGANIZATION_OBLIGATIONS_OPEN`, reloan revision and full-flow smoke `D06`–`D13`. See [BE-06 report](fintrust-lending-demo-01-be-06.md).

## Tests and blockers

- Unit and local Soroban set returned **11 pass, 0 fail, 4 skip** in the final run. The skips need a supplied runtime URL or local Soroban runner. The FTS suite checked every v0.4 golden vector and the 84-point fixture's 88/73 components. A worker fixture simulated an ambiguous RPC after durable attempt creation; the job entered `RPC_RETRY`, then completed from readback without another evaluate. Fixtures are in [lending-demo.fixture.json](../../packages/contracts/v0.2/lending-demo.fixture.json).
- Lifecycle smoke passed on clean and v0.4 upgrade databases with PostgreSQL 16.16: `D06`–`D13` cover intake, AUTO disbursement, repeated callback, commission/proof, manual payment, AutoPay fee plus already-paid protection, reminders, two-day overdue, insufficient balance, reloan revision, UNKNOWN readback, pause/stop and Excel parity.
- Full local Auth/API regression also passed through Phase 04–07 with migrations `202612100001`–`003` and `202612100010`–`011`. No Supabase demo or production database was used.
- No live Gemini or Testnet request was made. The BE-03 HTTP/WASM integration uses synthetic accounts and local contract execution only.
