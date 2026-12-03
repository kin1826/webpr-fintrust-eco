const base = (process.env.API_BASE_URL || 'http://127.0.0.1:4000/api/v1').replace(/\/$/, '');

async function request(method, route, { body, token, expectedStatus } = {}) {
  const response = await fetch(base + route, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: 'Bearer ' + token } : {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  let payload;
  try { payload = await response.json(); } catch { throw new Error(method + ' ' + route + ' returned non-JSON (' + response.status + ')'); }
  const wanted = expectedStatus || 200;
  if (response.status !== wanted) throw new Error(method + ' ' + route + ' expected HTTP ' + wanted + ', got ' + response.status + ': ' + JSON.stringify(payload));
  if (wanted < 400 && payload.ok !== true) throw new Error(method + ' ' + route + ' failed: ' + JSON.stringify(payload));
  return payload;
}
async function data(method, route, options) { return (await request(method, route, options)).data; }
async function select(userId, client = 'web', orgId) {
  return data('POST', '/demo/sessions', { body: { client, userId, ...(orgId ? { orgId } : {}) }, expectedStatus: 201 });
}
async function lender(token, operation, body = {}) {
  return data('POST', '/lender/' + operation, { token, body });
}
async function admin(token, operation, body = {}) {
  return data('POST', '/admin/' + operation, { token, body });
}
function assert(condition, message) { if (!condition) throw new Error(message); }

async function main() {
  const mode = process.argv[2];
  const health = await data('GET', '/health');
  assert(health.service === 'fintrust-api' && health.storage === 'ready', 'health endpoint is not ready');

  if (mode === '--verify-persist') {
    const packageId = process.argv[3];
    const applicationId = process.argv[4];
    assert(packageId && applicationId, 'Usage: npm run smoke:api -- --verify-persist <packageId> <applicationId>');
    const pkg = await data('GET', '/public/packages/' + encodeURIComponent(packageId));
    const selected = await select('user-vs-owner');
    const applications = await lender(selected.token, 'listApplications', { q: applicationId });
    assert(applications.some((item) => item.id === applicationId), 'submitted application was not persisted across restart');
    console.log(JSON.stringify({ check: 'restart-persistence', health, packageId: pkg.id, applicationId, persisted: true }, null, 2));
    return;
  }

  if (mode === '--reset') {
    const packageId = process.argv[3];
    assert(packageId, 'Usage: npm run smoke:api -- --reset <packageId>');
    const selected = await select('user-admin');
    await request('POST', '/demo/reset', { token: selected.token });
    const expired = await request('GET', '/demo/session', { token: selected.token, expectedStatus: 401 });
    const hidden = await request('GET', '/public/packages/' + encodeURIComponent(packageId), { expectedStatus: 404 });
    console.log(JSON.stringify({ check: 'reset-invalidates-token-and-restores-seed', reset: true, expiredTokenCode: expired.error.code, removedPackageCode: hidden.error.code }, null, 2));
    return;
  }

  const webAccounts = await data('GET', '/demo/accounts?client=web');
  const iosAccounts = await data('GET', '/demo/accounts?client=ios');
  assert(webAccounts.some((account) => account.userId === 'user-admin') && !webAccounts.some((account) => account.role === 'BORROWER'), 'Web account filter failed');
  assert(iosAccounts.length >= 2 && iosAccounts.every((account) => account.role === 'BORROWER'), 'iOS account filter failed');

  const adminSession = await select('user-admin');
  const owner = await select('user-vs-owner');
  const submittedOrg = await lender(owner.token, 'submitOrganization', { summary: 'Tổ chức demo Codex smoke.' });
  assert(submittedOrg.status === 'PENDING_VERIFICATION', 'organization did not enter verification queue');
  const approvedOrg = await admin(adminSession.token, 'changeOrganizationStatus', { id: 'org-vuon-sang', action: 'APPROVE' });
  assert(approvedOrg.status === 'ACTIVE', 'admin approval failed');

  const runId = Date.now().toString();
  const packageInput = {
    name: 'Codex Smoke ' + runId,
    description: 'Gói giả lập tạo trong smoke test P0.',
    terms: {
      minAmountVnd: 1000000,
      maxAmountVnd: 20000000,
      annualRateBps: 0,
      minTermMonths: 1,
      maxTermMonths: 24,
      minFhs: null,
      repaymentMethod: 'AMORTIZED_FIXED',
      conditions: ['Dữ liệu smoke test tổng hợp.']
    },
    expiresAt: null
  };
  const draft = await lender(owner.token, 'createPackage', packageInput);
  const published = await lender(owner.token, 'changePackageStatus', { id: draft.id, action: 'PUBLISH' });
  assert(published.status === 'OPEN', 'package publish failed');
  const publicMatches = await data('GET', '/public/packages?q=codex%20smoke');
  assert(publicMatches.some((item) => item.id === draft.id), 'published package is missing from public marketplace');
  const freeRateEstimate = await data('POST', '/public/packages/' + draft.id + '/estimate', { body: { amountVnd: 12000000, termMonths: 12 } });
  assert(freeRateEstimate.monthlyVnd === 1000000 && freeRateEstimate.totalInterestVnd === 0 && freeRateEstimate.totalPaidVnd === 12000000, 'zero-interest estimator result is incorrect');
  const standardEstimate = await data('POST', '/public/packages/pkg-hd-flex/estimate', { body: { amountVnd: 10000000, termMonths: 12 } });
  assert(standardEstimate.monthlyVnd === 888488 && standardEstimate.totalInterestVnd === 661855, 'standard estimator result differs from contract example: ' + JSON.stringify(standardEstimate));

  const borrower = await select('user-borrower-1', 'ios');
  const requestBody = { packageId: draft.id, amountVnd: 12000000, termMonths: 12, requestId: 'smoke-' + runId };
  const application = await data('POST', '/borrower/applications', { token: borrower.token, body: requestBody, expectedStatus: 201 });
  const retried = await data('POST', '/borrower/applications', { token: borrower.token, body: requestBody });
  assert(retried.id === application.id, 'same requestId did not return same application');
  await request('POST', '/borrower/applications', { token: borrower.token, body: { ...requestBody, amountVnd: 13000000 }, expectedStatus: 409 });
  const borrowerTwo = await select('user-borrower-2', 'ios');
  await request('GET', '/borrower/applications/' + application.id, { token: borrowerTwo.token, expectedStatus: 404 });

  const lenderRows = await lender(owner.token, 'listApplications', { q: application.id });
  assert(lenderRows.some((item) => item.id === application.id), 'lender cannot query the submitted application');
  const otherOrg = await select('user-ma-owner');
  const otherOrgRows = await lender(otherOrg.token, 'listApplications', { q: application.id });
  assert(!otherOrgRows.some((item) => item.id === application.id), 'application leaked to another organization');
  await request('POST', '/lender/getApplication', { token: otherOrg.token, body: { id: application.id }, expectedStatus: 404 });
  const auditRows = await admin(adminSession.token, 'listAuditLogs', { orgId: 'org-vuon-sang' });
  assert(auditRows.some((item) => item.targetId === draft.id && item.action === 'PACKAGE_PUBLISH'), 'package audit record missing');

  console.log(JSON.stringify({
    check: 'api-p0-smoke',
    health,
    webAccounts: webAccounts.length,
    iosAccounts: iosAccounts.length,
    organizationStatus: approvedOrg.status,
    packageId: draft.id,
    packageName: packageInput.name,
    packagePublished: published.status,
    estimatorZeroRate: freeRateEstimate,
    estimatorContractExample: standardEstimate,
    applicationId: application.id,
    idempotentRetry: retried.id === application.id,
    otherBorrowerBlocked: true,
    otherOrganizationBlocked: true,
    auditRecorded: true
  }, null, 2));
}

main().catch((error) => {
  console.error(error.stack || error.message || error);
  process.exitCode = 1;
});
