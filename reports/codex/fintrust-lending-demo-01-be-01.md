# READY BE-01 · HTTP contract and fixtures

| Item | Evidence |
| --- | --- |
| Run | `fintrust-lending-demo-01` |
| Branch and base | `feat/lending-demo-backend`, baseline and initial review HEAD `6ee7f27`. The branch is available after Leader prepared it. |
| Backend diff | Three new contract files below and this checkpoint. Git writes in this session previously failed on the shared worktree index lock. The existing `docs/prompts/CODEX.md` blob remains `757ef3d1fbb507138205d5c6a63426505a1d1672`. |
| Contract | [Markdown](../../packages/contracts/v0.2/LENDING-DEMO-API.md), [OpenAPI](../../packages/contracts/v0.2/lending-demo.openapi.yaml), [fixtures](../../packages/contracts/v0.2/lending-demo.fixture.json) |
| Profile and API port | Backend v2 PostgreSQL demo, default `127.0.0.1:4020`. BE-01 is a fixture and schema review. API routes tagged with later checkpoints are planned in this draft. |
| Fixture IDs | Existing demo actor IDs are from `supabase/seed.sql`. TH1/TH2/TH3 example application IDs have suffixes `001f`/`0020`/`0021`. Those application IDs are HTTP examples. |
| Migration | BE-01 adds no data migration. Local baseline PostgreSQL 16.16 initdb stopped at `shmget: Operation not permitted`. No hosted PostgreSQL call was made. |
| Status | Review. Leader and Blockchain review M0. BE-02 independently stages pieces that do not depend on finalized wire encoding. |

## Reproduce

- From this worktree, parse the OpenAPI with installed `js-yaml`, resolve internal component references, and validate fixture payloads against the named schemas using installed `ajv`. Checked 46 operations and 27 schema-validated payloads. Role seeds are fixture identifiers and carry no credentials.
- `node --test services/api/test/blockchain-proof-v03.test.mjs services/api/test/lender-floor-v04.test.mjs` returned 5 pass, 0 fail and 3 PostgreSQL-dependent tests skipped without `FINTRUST_SMOKE_RUNTIME_URL`.
- With the sibling Blockchain draft available, run `NODE_PATH="$PWD/node_modules" node ../fintrust-worktree-blockchain/blockchain/lending/check-vectors.mjs`. It passed 30 sequences, 54 calls and two lifecycle proof hashes. This is a wire/reference check, with zero on-chain transactions.
- Native local migration attempt used PostgreSQL 16.16 with an isolated data directory, `initdb`, role bootstrap, lexical migrations and the seed files, followed by unit suites using the local runtime URL. Initialization was blocked before schema creation. A local PostgreSQL process outside this restriction can run the remaining steps.

## Decisions for M0 review

- Preserve actual runtime paths and separately alias the two paths already documented for manual bank decision and disbursement summary. Preserve existing `versionNumber`, `ftsFloorAssessment`, and legacy application lookup. First release of the new workflow is selected by a pinned package policy.
- Model the lender's pre-handoff view as an ID/status/message notice. Keep decision, adjudication, payout and loan states distinct. Handoff is separate from a report existing in storage.
- BC-01 draft review mapped its absolute VND obligation ceiling, nullable overdue limits, nested component scores, 900-second snapshot validity, opaque policy family/version, and reconciliation fingerprint to HTTP/DB semantics. `ACK BC-01` for the wire and semantic interface. The Backend checker verified 30 sequences, 54 calls and two proof hashes. BC-02 is still required for live evaluation.
