# FinTrust v0.2 Auth · `fintrust-v0.2-auth.1`

[OpenAPI](openapi.yaml) defines the current Auth API at `/api/v2`. [Fixture](fixture.json) contains requests and responses with placeholders only. The Phase 01 design remains available in [the Phase 01 report](../../../reports/codex/v02-p01-2026-12-04.md); Phase 03 implementation evidence is in [the Phase 03 report](../../../reports/codex/v02-p03-2026-12-05.md).

## Auth behavior

- `POST /auth/register` accepts a Gmail address and FinTrust password inside `credentials`, creating only a Borrower or a Lender Owner with a new `DRAFT` organization. The client cannot choose Admin, Manager, or Staff. Registration returns the new profile; the client then calls `POST /auth/login`.
- `POST /auth/login` delegates password verification to Supabase Auth. It maps the Auth subject to `fintrust.users.auth_subject`, then resolves role and organization from active database rows. The API does not trust role claims or user metadata from the Auth token.
- `GET /auth/session` checks the supplied bearer token with Supabase Auth and looks up its token digest and current role/membership in PostgreSQL. It accepts no client-selected organization.
- `POST /auth/logout` revokes the token digest in PostgreSQL, then asks Supabase Auth to end the local Auth session. The database revocation blocks the FinTrust API immediately and survives an API restart. The API does not return a refresh token.
- OTP is deferred. Supabase Auth email auto-confirm must be enabled for this demo before registration; otherwise the signup endpoint can send a confirmation email and no login session is returned. The FinTrust `emailVerified` field remains `false` until a later verification phase records proof in the business database.
- Retrying registration after Auth created an identity but the DB transaction failed authenticates with the same password, then retries the profile transaction. A linked email or subject returns `409 CONFLICT`; a second user/profile is not created.

## Errors

| HTTP | Code | Meaning |
|---:|---|---|
| 401 | `UNAUTHENTICATED` | Wrong password, missing/expired/revoked bearer token |
| 403 | `FORBIDDEN` | Auth subject has no active FinTrust profile or membership |
| 409 | `CONFLICT` | Email or Auth subject already has a FinTrust profile |
| 422 | `VALIDATION` | Invalid Gmail/password/registration fields or attempted privileged role |
| 429 | `RATE_LIMITED` | Auth provider rate limit; retry later |
| 503 | `TEMPORARILY_UNAVAILABLE` | Auth provider, DB, schema, role, or demo Auth configuration is unavailable |

## Local run and smoke

The v0.2 API uses PostgreSQL only; it does not load or fall back to the v1 snapshot. The launcher reads only `FINTRUST_ENV`, `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `PORT` from the chosen env file. It explicitly removes the migration URL and Auth secret key from the runtime child process.

```sh
npm run dev:api:v02 -- ../fintrust-pr/.env
```

The default local base URL is `http://127.0.0.1:4020/api/v2`. Set `FINTRUST_API_V02_PORT` to use another port. The command accepts `FINTRUST_ENV=demo` or `development` and requires `DATABASE_URL` to use the restricted `fintrust_runtime` DB role with all reviewed v0.2 migrations. The health endpoint checks PostgreSQL. Registration returns HTTP 503 until demo Auth allows email/password sign-up without confirmation mail. `MIGRATION_DATABASE_URL` and `SUPABASE_SECRET_KEY` are reserved for separate processes.

Run the isolated integration smoke with a local PostgreSQL server; it starts a fake Supabase Auth service and exercises the real API and PostgreSQL grants without touching the shared project:

```sh
PG_BIN=/path/to/postgres/bin \
PSQL_BIN=/path/to/psql \
npm run smoke:auth:v02
```

Replace the two `<controlled Gmail>` and `<FinTrust password>` fixture placeholders locally; no real credential belongs in this contract, repository, or client bundle.

## Phase 04

[Contract, bộ lọc và quy tắc phân quyền Phase 04](PHASE04.md) · [Fixture staff và catalog](phase04.fixture.json). Endpoint health giữ version Auth để tương thích với các client Phase 03.

## Phase 05

[Contract borrower onboarding](PHASE05.md) · [Fixture CCCD, consent, ngân hàng và FTS](phase05.fixture.json). Health tiếp tục trả version Auth cho các client Phase 03.

## Phase 06

[Contract hồ sơ, PDF và quyết định](PHASE06.md) · [Fixture Web/iOS](phase06.fixture.json).

## Xác minh căn cước trên iOS

[Hợp đồng hồ sơ và phiên xác minh mô phỏng](IDENTITY-API.md) · [Chạy migration, seed và smoke test](../../../services/api/docs/v04-identity.md).

## Liên kết ngân hàng, điểm FTS và điểm sàn

[Bank-link](BANK-LINK-API.md) · [Score](SCORE-API.md) · [Lender floor](LENDER-FLOOR-API.md) · [Chạy migration, seed và demo](../../../services/api/docs/v04-bank-score.md).
