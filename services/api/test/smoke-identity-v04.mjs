import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const api = process.env.FINTRUST_IDENTITY_API_URL || 'http://127.0.0.1:4020/api/v2';
const borrower = '/borrower';
const sessions = borrower + '/identity/sessions';

async function request(method, path, { token, body, status = 200, code } = {}) {
  const response = await fetch(api + path, {
    method,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const payload = await response.json();
  assert.equal(response.status, status, `${method} ${path}: ${payload.error?.code ?? 'success'}`);
  assert.equal(payload.ok, status < 400);
  if (code) assert.equal(payload.error.code, code);
  return payload.data;
}

async function register(kind, email) {
  const credentials = {
    email: email || `fintrust-identity-${randomUUID()}@gmail.com`,
    password: randomUUID()
  };
  await request('POST', '/auth/register', {
    body: {
      kind, credentials, displayName: 'FinTrust Smoke',
      ...(kind === 'LENDER' ? { organizationName: 'FinTrust Smoke', organizationKind: 'BANK' } : {})
    },
    status: 201
  });
  return credentials;
}

const login = async body => (await request('POST', '/auth/login', { body })).token;
const account = await register('BORROWER', process.env.FINTRUST_IDENTITY_BORROWER_EMAIL);
let token = await login(account);
const statusPath = borrower + '/identity/status';
const profilePath = borrower + '/profile';
const start = profileVersion => request('POST', sessions, { token, body: { profileVersion } });
const capture = (id, side) => request('PUT', `${sessions}/${id}/captures/${side}`, { token, body: { captured: true } });
const complete = (id, options = {}) => request('POST', `${sessions}/${id}/complete`, {
  token, body: { confirmed: true }, ...options
});
const profile = {
  fullName: 'Nguyễn Minh An', dateOfBirth: '1995-04-21', phone: '090 123 4567', occupationSummary: 'Nhân viên văn phòng'
};

await request('GET', profilePath, { status: 401, code: 'UNAUTHENTICATED' });
assert.deepEqual(await request('GET', profilePath, { token }), {
  fullName: null, dateOfBirth: null, phone: null, occupationSummary: null, profileVersion: 0
});
assert.deepEqual(await request('GET', statusPath, { token }), { identityStatus: 'UNVERIFIED', verifiedAt: null, session: null });
await request('POST', borrower + '/identity/verify', { token, body: { scenario: 'PASS' }, status: 409, code: 'INVALID_STATE' });
await request('POST', sessions, { token, body: { profileVersion: 0 }, status: 422, code: 'PRECONDITION_FAILED' });
await request('PUT', profilePath, { token, body: { ...profile, dateOfBirth: '1995-02-29' }, status: 422, code: 'VALIDATION' });

const saved = await request('PUT', profilePath, { token, body: profile });
assert.deepEqual(saved, { ...profile, phone: '+84901234567', profileVersion: 1 });
assert.deepEqual(await request('PUT', profilePath, { token, body: { ...profile, phone: '84901234567' } }), saved);
await request('POST', sessions, { token, body: { profileVersion: 0 }, status: 409, code: 'PROFILE_VERSION_STALE' });

const [first, retry] = await Promise.all([start(1), start(1)]);
assert.equal(first.id, retry.id);
assert.equal(first.preview, null);
assert.equal((await capture(first.id, 'front')).preview, null);
await complete(first.id, { status: 422, code: 'PRECONDITION_FAILED' });

const other = await login(await register('BORROWER', process.env.FINTRUST_IDENTITY_OTHER_EMAIL));
await request('GET', `${sessions}/${first.id}`, { token: other, status: 404, code: 'NOT_FOUND' });
await request('PUT', `${sessions}/${first.id}/captures/back`, {
  token: other, body: { captured: true }, status: 404, code: 'NOT_FOUND'
});
const lender = await login(await register('LENDER', process.env.FINTRUST_IDENTITY_LENDER_EMAIL));
await request('GET', profilePath, { token: lender, status: 403, code: 'FORBIDDEN' });

const preview = (await capture(first.id, 'back')).preview;
assert.equal(preview.fullName, saved.fullName);
assert.equal(preview.dateOfBirth, saved.dateOfBirth);
assert.match(preview.sampleIdentityNumber, /^04\d{10}$/);
assert.deepEqual((await capture(first.id, 'front')).preview, preview);
const contactEdit = { ...profile, phone: '0912345678', occupationSummary: 'Kế toán' };
assert.equal((await request('PUT', profilePath, { token, body: contactEdit })).profileVersion, 2);
assert.equal((await start(2)).id, first.id);
await complete(first.id, { body: { confirmed: false }, status: 422, code: 'VALIDATION' });

const result = await complete(first.id);
assert.equal(result.status, 'VERIFIED');
assert.ok(result.verifiedAt);
assert.deepEqual(await complete(first.id), result);
await request('POST', '/auth/logout', { token });
await request('GET', statusPath, { token, status: 401, code: 'UNAUTHENTICATED' });
token = await login(account);
assert.deepEqual(await request('GET', profilePath, { token }), { ...contactEdit, phone: '+84912345678', profileVersion: 2 });
assert.deepEqual(await request('GET', statusPath, { token }), {
  identityStatus: 'VERIFIED', verifiedAt: result.verifiedAt, session: result
});

const reverify = await start(2);
assert.notEqual(reverify.id, first.id);
assert.equal(reverify.status, 'PENDING');
assert.equal(reverify.frontCaptured, false);
assert.equal(reverify.backCaptured, false);
assert.equal((await start(2)).id, reverify.id);
assert.deepEqual((await request('GET', statusPath, { token })).session, result);
await capture(reverify.id, 'front');
assert.deepEqual((await capture(reverify.id, 'back')).preview, preview);
assert.equal((await complete(reverify.id)).status, 'VERIFIED');
assert.equal((await request('GET', statusPath, { token })).session.id, reverify.id);

const afterVerification = { ...contactEdit, occupationSummary: 'Kiểm toán' };
assert.equal((await request('PUT', profilePath, { token, body: afterVerification })).profileVersion, 3);
assert.equal((await request('GET', statusPath, { token })).identityStatus, 'VERIFIED');
const changed = { ...afterVerification, fullName: 'Nguyễn Minh Anh', dateOfBirth: '1995-04-22' };
assert.equal((await request('PUT', profilePath, { token, body: changed })).profileVersion, 4);
assert.equal((await request('GET', statusPath, { token })).identityStatus, 'UNVERIFIED');
await complete(first.id, { status: 409, code: 'PROFILE_VERSION_STALE' });

const second = await start(4);
const cancel = () => request('POST', `${sessions}/${second.id}/cancel`, { token });
assert.equal((await cancel()).status, 'CANCELLED');
assert.equal((await cancel()).status, 'CANCELLED');
await complete(second.id, { status: 409, code: 'INVALID_STATE' });
const third = await start(4);
assert.notEqual(third.id, second.id);
await capture(third.id, 'back');
const updatedPreview = (await capture(third.id, 'front')).preview;
assert.deepEqual(updatedPreview, { fullName: changed.fullName, dateOfBirth: changed.dateOfBirth, sampleIdentityNumber: preview.sampleIdentityNumber });
assert.equal((await complete(third.id)).status, 'VERIFIED');

const { accounts } = await request('GET', borrower + '/onboarding', { token });
assert.deepEqual(accounts, []);
console.log('PASS v4 identity HTTP smoke: registration, profile, captures, confirmation, re-login, reverification, isolation, cancellation, and profile changes');
