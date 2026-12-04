const base = (process.env.API_BASE_URL || 'http://127.0.0.1:4010/api/v1').replace(/\/$/, '');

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
  const wanted = expectedStatus ?? 200;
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
    const selected = await select('user-hd-owner');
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

  // Start from a known seed and make sure reset invalidates the old admin token.
  const resetAdmin = await select('user-admin');
  await request('POST', '/demo/reset', { token: resetAdmin.token });
  await request('GET', '/demo/session', { token: resetAdmin.token, expectedStatus: 401 });

  const webAccounts = await data('GET', '/demo/accounts?client=web');
  const iosAccounts = await data('GET', '/demo/accounts?client=ios');
  assert(webAccounts.some((account) => account.userId === 'user-admin') && !webAccounts.some((account) => account.role === 'BORROWER'), 'Web account filter failed');
  assert(iosAccounts.length >= 2 && iosAccounts.every((account) => account.role === 'BORROWER'), 'iOS account filter failed');

  const adminSession = await select('user-admin');
  const newOrgOwner = await select('user-vs-owner');
  const submittedOrg = await lender(newOrgOwner.token, 'submitOrganization', { summary: 'Tổ chức demo Codex smoke.' });
  assert(submittedOrg.status === 'PENDING_VERIFICATION', 'organization did not enter verification queue');
  const approvedOrg = await admin(adminSession.token, 'changeOrganizationStatus', { id: 'org-vuon-sang', action: 'APPROVE' });
  assert(approvedOrg.status === 'ACTIVE', 'admin approval failed');

  const runId = Date.now().toString();
  const packageInput = {
    name: 'Codex Smoke ' + runId,
    description: 'Gói giả lập tạo trong smoke test API.',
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
  const draft = await lender(newOrgOwner.token, 'createPackage', packageInput);
  const published = await lender(newOrgOwner.token, 'changePackageStatus', { id: draft.id, action: 'PUBLISH' });
  assert(published.status === 'OPEN', 'package publish failed');
  const publicMatches = await data('GET', '/public/packages?q=codex%20smoke');
  assert(publicMatches.some((item) => item.id === draft.id), 'published package is missing from public marketplace');
  const freeRateEstimate = await data('POST', '/public/packages/' + draft.id + '/estimate', { body: { amountVnd: 12000000, termMonths: 12 } });
  assert(freeRateEstimate.monthlyVnd === 1000000 && freeRateEstimate.totalInterestVnd === 0 && freeRateEstimate.totalPaidVnd === 12000000, 'zero-rate estimator result is incorrect');
  const standardEstimate = await data('POST', '/public/packages/pkg-hd-flex/estimate', { body: { amountVnd: 10000000, termMonths: 12 } });
  assert(standardEstimate.monthlyVnd === 888488 && standardEstimate.totalInterestVnd === 661855, 'standard estimator result differs from contract example: ' + JSON.stringify(standardEstimate));

  // Model the iOS client: select a Borrower session, fetch FHS, submit, then retry.
  const borrower = await select('user-borrower-1', 'ios');
  const borrowerAssessment = await data('GET', '/borrower/assessment', { token: borrower.token });
  assert(borrowerAssessment.fhs === 720 && borrowerAssessment.mockInsight && borrowerAssessment.recordedAt, 'Borrower FHS DTO is incomplete');
  const requestBody = { packageId: 'pkg-hd-flex', amountVnd: 12000000, termMonths: 12, requestId: 'regression-ios-web-' + runId };
  const application = await data('POST', '/borrower/applications', { token: borrower.token, body: requestBody, expectedStatus: 201 });
  assert(application.status === 'WAITING_FINTRUST_ADMIN' && application.packageName === 'Hải Đăng Linh Hoạt' && application.organizationName === 'Hải Đăng Demo', 'Borrower application DTO is incomplete');
  const retried = await data('POST', '/borrower/applications', { token: borrower.token, body: requestBody });
  assert(retried.id === application.id, 'same requestId did not return the same application');
  await request('POST', '/borrower/applications', { token: borrower.token, body: { ...requestBody, amountVnd: 13000000 }, expectedStatus: 409 });
  const borrowerTwo = await select('user-borrower-2', 'ios');
  const secondBorrowerAssessment = await data('GET', '/borrower/assessment', { token: borrowerTwo.token });
  assert(secondBorrowerAssessment.fhs === null, 'missing Borrower FHS fixture should be represented by null');
  await request('GET', '/borrower/applications/' + application.id, { token: borrowerTwo.token, expectedStatus: 404 });

  // Model the Web client: the org-scoped Lender sees exactly the submitted code.
  const owner = await select('user-hd-owner');
  const lenderRows = await lender(owner.token, 'listApplications', { q: application.id });
  assert(lenderRows.some((item) => item.id === application.id && item.packageName === 'Hải Đăng Linh Hoạt'), 'Lender Web cannot query the iOS-submitted application code');
  const newApplicationDetail = await lender(owner.token, 'getApplication', { id: application.id });
  assert(newApplicationDetail.application.id === application.id && newApplicationDetail.application.packageName === 'Hải Đăng Linh Hoạt', 'new application detail DTO is incomplete');
  assert(newApplicationDetail.assessment === null && newApplicationDetail.transaction === null, 'new application should show assessment/evidence empty state');
  const assessedApplicationDetail = await lender(owner.token, 'getApplication', { id: 'app-demo-001' });
  assert(assessedApplicationDetail.assessment?.fhs === 720 && assessedApplicationDetail.transaction?.reference === 'SIM-TRANSFER-001', 'Lender detail assessment or simulated evidence is missing');
  await request('GET', '/borrower/assessment', { token: owner.token, expectedStatus: 403 });

  // Owner/Manager assignment and progress permissions; Staff sees assigned rows only.
  const manager = await select('user-hd-manager');
  const assignees = await lender(manager.token, 'getOrgMemberNames', { activeStaffOnly: true });
  assert(Object.keys(assignees).join(',') === 'user-hd-staff', 'assignee list must contain only active Staff in the current organization');
  const otherAssignees = await lender((await select('user-ma-owner')).token, 'getOrgMemberNames', { activeStaffOnly: true });
  assert(Object.keys(otherAssignees).length === 0, 'assignee list leaked members from another organization');
  const assignedByManager = await lender(manager.token, 'assignApplication', { id: application.id, userId: 'user-hd-staff' });
  assert(assignedByManager.assigneeUserId === 'user-hd-staff', 'Manager assignment failed');
  const assignedByOwner = await lender(owner.token, 'assignApplication', { id: 'app-demo-002', userId: 'user-hd-staff' });
  assert(assignedByOwner.assigneeUserId === 'user-hd-staff', 'Owner assignment failed');
  const ownerProgress = await lender(owner.token, 'updateProgress', { id: 'app-demo-002', progress: 'IN_PROGRESS' });
  assert(ownerProgress.workProgress === 'IN_PROGRESS', 'Owner could not update org application progress');
  const managerProgress = await lender(manager.token, 'updateProgress', { id: 'app-demo-003', progress: 'IN_PROGRESS' });
  assert(managerProgress.workProgress === 'IN_PROGRESS', 'Manager could not update org application progress');
  await request('POST', '/lender/assignApplication', { token: manager.token, body: { id: application.id, userId: 'user-ma-owner' }, expectedStatus: 422 });

  const staff = await select('user-hd-staff');
  const staffRows = await lender(staff.token, 'listApplications');
  assert(staffRows.some((item) => item.id === application.id) && staffRows.some((item) => item.id === 'app-demo-001') && !staffRows.some((item) => item.id === 'app-demo-003'), 'Staff application list is not assignment-scoped');
  const staffProgress = await lender(staff.token, 'updateProgress', { id: application.id, progress: 'NEEDS_MANAGER' });
  assert(staffProgress.workProgress === 'NEEDS_MANAGER', 'Staff could not update progress on assigned application');
  await request('POST', '/lender/updateProgress', { token: staff.token, body: { id: 'app-demo-003', progress: 'IN_PROGRESS' }, expectedStatus: 404 });
  await request('POST', '/lender/assignApplication', { token: staff.token, body: { id: application.id, userId: 'user-hd-staff' }, expectedStatus: 403 });
  await request('POST', '/lender/listPackages', { token: staff.token, expectedStatus: 403 });
  await request('POST', '/lender/getOrgMemberNames', { token: staff.token, expectedStatus: 403 });
  await request('POST', '/lender/getApplication', { token: staff.token, body: { id: 'app-demo-003' }, expectedStatus: 404 });

  const otherOrg = await select('user-ma-owner');
  const otherOrgRows = await lender(otherOrg.token, 'listApplications', { q: application.id });
  assert(!otherOrgRows.some((item) => item.id === application.id), 'application leaked to another organization');
  await request('POST', '/lender/getApplication', { token: otherOrg.token, body: { id: application.id }, expectedStatus: 404 });
  await request('POST', '/lender/assignApplication', { token: otherOrg.token, body: { id: application.id, userId: 'user-hd-staff' }, expectedStatus: 404 });
  await request('POST', '/lender/getApplication', { token: adminSession.token, body: { id: application.id }, expectedStatus: 403 });

  const auditRows = await admin(adminSession.token, 'listAuditLogs', { orgId: 'org-hai-dang' });
  assert(auditRows.some((item) => item.targetId === application.id && item.action === 'APPLICATION_ASSIGNED'), 'assignment audit record missing');
  assert(auditRows.some((item) => item.targetId === application.id && item.action === 'APPLICATION_PROGRESS_UPDATED'), 'progress audit record missing');

  console.log(JSON.stringify({
    check: 'fhs-lender-detail-assignment-ios-to-web-regression',
    health,
    apiBase: base,
    webAccounts: webAccounts.length,
    iosAccounts: iosAccounts.length,
    organizationStatus: approvedOrg.status,
    packageId: draft.id,
    packagePublished: published.status,
    estimatorZeroRate: freeRateEstimate,
    estimatorContractExample: standardEstimate,
    borrowerAssessment,
    applicationId: application.id,
    applicationRetryId: retried.id,
    lenderListMatch: lenderRows.find((item) => item.id === application.id),
    lenderDetailSample: assessedApplicationDetail,
    managerCanAssign: true,
    ownerCanAssign: true,
    ownerCanUpdateProgress: true,
    staffAssignedProgress: staffProgress.workProgress,
    staffUnassignedApplicationBlocked: true,
    staffPackageReadBlocked: true,
    crossOrganizationReadBlocked: true,
    auditRecorded: true
  }, null, 2));
}

main().catch((error) => {
  console.error(error.stack || error.message || error);
  process.exitCode = 1;
});
