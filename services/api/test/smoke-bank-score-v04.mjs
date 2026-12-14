import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { createApplicationsService } from '../src/applications-v02.mjs';
import { createApplicationReports } from '../src/application-reports-v02.mjs';

const api = process.env.FINTRUST_V04_API_URL || 'http://127.0.0.1:4021/api/v2';
const checkScore = process.env.FINTRUST_V04_CHECK_SCORE !== '0';
const expectedEngine = process.env.FINTRUST_V04_EXPECTED_ENGINE || 'soroban-local';
const testAdminUrl = process.env.FINTRUST_V04_TEST_ADMIN_URL;
const root = '/borrower/bank-link';
const sessions = root + '/sessions';

async function request(method, path, { token, body, status = 200, code, key } = {}) {
  const response = await fetch(api + path, {
    method,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(key ? { 'Idempotency-Key': key } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const payload = await response.json();
  assert.equal(response.status, status, `${method} ${path}: ${payload.error?.code ?? 'success'}`);
  if (code) assert.equal(payload.error.code, code);
  return payload.data;
}

async function borrower() {
  const credentials = { email: `bank-smoke-${randomUUID()}@gmail.com`, password: randomUUID() };
  await request('POST', '/auth/register', {
    body: { kind: 'BORROWER', credentials, displayName: 'Bank Smoke Test' }, status: 201
  });
  const login = async () => (await request('POST', '/auth/login', { body: credentials })).token;
  return { token: await login(), login };
}

async function verify(token) {
  const saved = await request('PUT', '/borrower/profile', { token, body: {
    fullName: 'Trần Minh An', dateOfBirth: '1994-04-21', phone: '0912345678', occupationSummary: 'Kiểm thử'
  } });
  const { id } = await request('POST', '/borrower/identity/sessions', { token, body: { profileVersion: saved.profileVersion } });
  const root = '/borrower/identity/sessions/' + id;
  for (const side of ['front', 'back']) await request('PUT', root + '/captures/' + side, { token, body: { captured: true } });
  await request('POST', root + '/complete', { token, body: { confirmed: true } });
}

async function createOffer(borrowerToken) {
  assert.equal(new URL(testAdminUrl).hostname, '127.0.0.1', 'The lender test requires an isolated local database.');
  const credentials = { email: `floor-smoke-${randomUUID()}@gmail.com`, password: randomUUID() };
  const lender = await request('POST', '/auth/register', {
    status: 201, body: { kind: 'LENDER', credentials, displayName: 'Floor Smoke',
      organizationName: 'Floor Smoke Demo', organizationKind: 'BANK' }
  });
  const { token } = await request('POST', '/auth/login', { body: credentials });
  const body = {
    name: 'Gói smoke', minAmountVnd: 1000000, maxAmountVnd: 20000000, minTermMonths: 6,
    maxTermMonths: 24, annualInterestPct: 12, repaymentMethod: 'EQUAL_PRINCIPAL',
    productType: 'Tín chấp', conditions: 'Dữ liệu tổng hợp'
  };
  const suggestionPath = '/lender/fts-floor/suggestions';
  await request('POST', suggestionPath, { token, body, status: 403, code: 'FORBIDDEN' });
  const db = new Pool({ connectionString: testAdminUrl });
  try {
    await db.query("UPDATE fintrust.organizations SET status='ACTIVE' WHERE id=$1 AND status='DRAFT'", [lender.organization.id]);
  } finally {
    await db.end();
  }
  await request('POST', suggestionPath, { token: borrowerToken, body, status: 403, code: 'FORBIDDEN' });
  const suggestion = await request('POST', suggestionPath, { token, body });
  assert.equal(suggestion.source, 'DEMO_FALLBACK');
  assert.equal(suggestion.suggestedMinFts, 55);
  const path = '/lender/package-versions';
  const draftBody = { ...body, packageId: null, minFts: 70, floorConfirmed: true };
  await request('POST', path, { token, key: randomUUID(), body: { ...draftBody, floorConfirmed: false },
    status: 422, code: 'VALIDATION' });
  await request('POST', path, { token, key: randomUUID(),
    body: { ...draftBody, annualInterestPct: 13, suggestionFingerprint: suggestion.suggestionFingerprint },
    status: 409, code: 'FTS_SUGGESTION_STALE' });
  const draft = await request('POST', path, { token, key: randomUUID(),
    body: { ...draftBody, suggestionFingerprint: suggestion.suggestionFingerprint } });
  const manual = await request('POST', path, { token, key: randomUUID(), body: { ...draftBody, minFts: 0 } });
  assert.equal(manual.minFts, 0);
  const published = await request('POST', path + '/' + draft.packageVersionId + '/publish', { token, key: randomUUID() });
  assert.equal(published.minFts, 70);
  assert.equal((await request('GET', '/public/packages/' + published.id)).minFts, 70);
  return { id: published.packageVersionId, token };
}

function assertFloor(application, score, outcome) {
  assert.match(application.id, /^[\da-f-]{36}$/);
  assert.equal(application.status, 'WAITING_FINTRUST_ADMIN');
  assert.deepEqual(application.ftsFloorAssessment, { score, minFts: 70, outcome });
}

async function reviewBelowFloor(application, lenderToken) {
  const db = new Pool({ connectionString: testAdminUrl, options: '-c role=fintrust_runtime' });
  try {
    const { rows: [user] } = await db.query("SELECT id FROM fintrust.users WHERE fixture_key='user-admin'");
    const admin = { userId: user.id, role: 'PLATFORM_ADMIN' };
    const apps = createApplicationsService(db);
    const reports = createApplicationReports(db);
    const waiting = (await apps.adminQueue(admin)).find(row => row.id === application.id);
    assertFloor(waiting, 60, 'BELOW_FLOOR');
    const path = '/lender/applications/' + application.id;
    assertFloor(await request('GET', path, { token: lenderToken }), 60, 'BELOW_FLOOR');
    const { pdfVersionId } = await reports.metadata(admin, 'admin', application.id);
    await request('POST', path + '/decision', {
      token: lenderToken, key: randomUUID(),
      body: { decision: 'AGREE', reason: 'Kiểm thử trước Admin', reportVersionId: pdfVersionId },
      status: 409, code: 'INVALID_STATE'
    });
    const decision = { decision: 'APPROVE', reason: 'Xét duyệt thủ công', reportVersionId: pdfVersionId };
    await assert.rejects(apps.decide(admin, application.id, decision, randomUUID()), { code: 'REPORT_VIEW_REQUIRED' });
    await reports.confirm(admin, 'admin', application.id, pdfVersionId);
    const advanced = await apps.decide(admin, application.id, decision, randomUUID());
    assert.equal(advanced.status, 'PENDING_BANK_CONFIRMATION');
    assert.deepEqual(advanced.ftsFloorAssessment, application.ftsFloorAssessment);
  } finally {
    await db.end();
  }
}

const a = await borrower();
let { token } = a;
const other = await borrower();
const start = (bankCode, accountNumber, options = {}) => request('POST', sessions, {
  token, body: { bankCode, accountNumber }, ...options
});
const confirm = (id, options = {}) => request('POST', sessions + '/' + id + '/confirm', {
  token, body: { accepted: true, consentPolicyVersion: 'FINTRUST-BANK-DEMO-2' }, ...options
});
const calculate = (options = {}) => request('POST', '/borrower/score/calculate', { token, ...options });
const score = () => request('GET', '/borrower/score', { token });
const unlink = id => request('POST', root + '/links/' + id + '/cancel', { token });
const submit = async (packageVersionId, options = {}) => {
  const { accounts } = await request('GET', '/borrower/onboarding', { token });
  const payoutAccountId = accounts.find(account => account.primary)?.id;
  return request('POST', '/borrower/applications', {
    token, body: { packageVersionId, amountVnd: 10000000, termMonths: 12, payoutAccountId, consentPolicyVersion: 'DEMO-1' },
    key: randomUUID(), status: 201, ...options
  });
};
await start('BIDV', '0000000001', { status: 422, code: 'PRECONDITION_FAILED' });
await verify(token);

const { banks } = await request('GET', '/borrower/banks', { token });
assert.deepEqual(banks.map(bank => bank.code), ['BIDV', 'OCB', 'VPBANK']);
assert.equal(banks.flatMap(bank => bank.sampleAccounts).length, 15);
await start('BIDV', '0000000005', { status: 422, code: 'SAMPLE_ACCOUNT_NOT_FOUND' });

const first = await start('BIDV', '0000000001');
assert.equal(first.status, 'PENDING');
assert.equal(first.accountMask, '****0001');
assert.equal(first.consent.scopes.length, 8);
assert.equal((await start('BIDV', '0000000001')).id, first.id);
assert.equal((await request('GET', root, { token })).pendingSession.id, first.id);
assert.equal((await request('GET', root, { token })).link, null);
await confirm(first.id, { token: other.token, status: 404, code: 'NOT_FOUND' });
const cancelled = await request('POST', sessions + '/' + first.id + '/cancel', { token });
assert.equal(cancelled.status, 'CANCELLED');
await confirm(first.id, { status: 409, code: 'INVALID_STATE' });
const next = await start('BIDV', '0000000001');
assert.notEqual(next.id, first.id);
await confirm(next.id, { body: { accepted: true, consentPolicyVersion: 'old' }, status: 409, code: 'CONSENT_POLICY_STALE' });
await confirm(next.id, { body: { accepted: false, consentPolicyVersion: 'FINTRUST-BANK-DEMO-2' }, status: 422, code: 'VALIDATION' });

const [linked, replay] = await Promise.all([confirm(next.id), confirm(next.id)]);
assert.deepEqual(linked, replay);
assert.equal(linked.status, 'LINKED');
const { accounts } = await request('GET', '/borrower/onboarding', { token });
assert.equal(linked.payoutAccountId, accounts.find(account => account.primary)?.id);
assert.notEqual(linked.payoutAccountId, linked.id);
assert.notEqual(linked.consentId, linked.id);
const alreadyLinked = await start('BIDV', '0000000001');
assert.deepEqual(await confirm(alreadyLinked.id), linked);
const different = await start('BIDV', '0000000003');
await confirm(different.id, { status: 409, code: 'BANK_LINK_ACTIVE' });
await request('POST', '/auth/logout', { token });
token = await a.login();
assert.deepEqual((await request('GET', root, { token })).link, linked);
await request('POST', root + '/links/' + linked.id + '/cancel', { token: other.token, status: 404, code: 'NOT_FOUND' });

let offer;
let application;
if (checkScore) {
  const pending = await score();
  assert.equal(pending.readiness, 'PENDING');
  assert.equal(pending.assessmentId, null);
  assert.deepEqual(await score(), pending);
  if (testAdminUrl) {
    offer = await createOffer(token);
    await submit(offer.id, { status: 422, code: 'PRECONDITION_FAILED' });
  }
  const [scored, duplicate] = await Promise.all([calculate(), calculate()]);
  assert.equal(scored.score, 92);
  assert.equal(scored.band, 'GOOD');
  assert.equal(scored.engineSource, expectedEngine);
  assert.equal(scored.snapshotId, linked.snapshotId);
  assert.deepEqual(scored, duplicate);
  assert.deepEqual(await score(), scored);
  if (offer) {
    application = await submit(offer.id);
    assertFloor(application, 92, 'MEETS_FLOOR');
  }
}
assert.equal((await unlink(linked.id)).status, 'CANCELLED');
assert.equal((await unlink(linked.id)).status, 'CANCELLED');
assert.equal((await confirm(next.id)).status, 'CANCELLED');
if (checkScore) {
  await calculate({ status: 422, code: 'PRECONDITION_FAILED' });
  assert.equal((await score()).readiness, 'NOT_LINKED');
  if (application) {
    assert.equal((await request('GET', '/borrower/applications/' + application.id, { token })).application.id, application.id);
  }
}
const low = await confirm(different.id);
assert.notEqual(low.snapshotId, linked.snapshotId);
let belowFloor;
if (checkScore) {
  const scored = await calculate();
  assert.equal(scored.score, 60);
  assert.equal(scored.band, 'AVERAGE');
  assert.equal(scored.engineSource, expectedEngine);
  if (offer) {
    const key = randomUUID();
    const results = await Promise.all([submit(offer.id, { key }), submit(offer.id, { key })]);
    belowFloor = results[0];
    assertFloor(belowFloor, 60, 'BELOW_FLOOR');
    assert.deepEqual(results[1], belowFloor);
    await submit(offer.id, { status: 409, code: 'CONFLICT' });
    assert.equal((await request('GET', '/borrower/applications', { token })).length, 2);
    await reviewBelowFloor(belowFloor, offer.token);
  }
}
await unlink(low.id);
if (offer) {
  const exact = await confirm((await start('BIDV', '0000000002')).id);
  // Adjust this isolated snapshot to hit the equality boundary through the real score engine.
  const db = new Pool({ connectionString: testAdminUrl });
  try {
    await db.query(`UPDATE fintrust.financial_snapshots
      SET synthetic_inputs=synthetic_inputs || '{"monthlyExpenseExcludingDebtVnd":"21500000","reserveBalanceVnd":"6000000"}'::jsonb
      WHERE id=$1`, [exact.snapshotId]);
    await assert.rejects(db.query(`UPDATE fintrust.applications SET fts_score_at_submission=33
      WHERE id=$1`, [belowFloor.id]), { code: '23514', message: 'Submitted application snapshot is immutable' });
  } finally {
    await db.end();
  }
  assert.equal((await calculate()).score, 70);
  assertFloor(await submit(offer.id), 70, 'MEETS_FLOOR');
  const persisted = (await request('GET', '/borrower/applications/' + belowFloor.id, { token })).application;
  assert.equal(persisted.status, 'PENDING_BANK_CONFIRMATION');
  assert.deepEqual(persisted.ftsFloorAssessment, belowFloor.ftsFloorAssessment);
  await unlink(exact.id);
}
const missing = await confirm((await start('OCB', '0000000005')).id);
if (checkScore) {
  const insufficient = await calculate();
  assert.equal(insufficient.readiness, 'INSUFFICIENT_DATA');
  assert.equal(insufficient.score, null);
  assert.equal(insufficient.snapshotId, missing.snapshotId);
  assert.deepEqual(await calculate(), insufficient);
  if (offer) await submit(offer.id, { status: 422, code: 'PRECONDITION_FAILED' });
}
console.log(`PASS bank link${checkScore ? ' + score' : ''}${offer ? ' + floor manual review (60 / 70 / 92, missing data, replay, snapshot)' : ''}: registration, verification, consent, cancellation, relogin, cross-owner rejection and retries`);
