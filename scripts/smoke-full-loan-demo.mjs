const base = (process.env.API_BASE_URL || 'http://127.0.0.1:4051/api/v1').replace(/\/$/, '');
const runId = Date.now().toString(36);

async function request(method, route, { body, token, expectedStatus = 200 } = {}) {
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
  if (response.status !== expectedStatus) throw new Error(method + ' ' + route + ' expected HTTP ' + expectedStatus + ', got ' + response.status + ': ' + JSON.stringify(payload));
  if (expectedStatus < 400 && payload.ok !== true) throw new Error(method + ' ' + route + ' failed: ' + JSON.stringify(payload));
  return payload;
}
const data = async (method, route, options) => (await request(method, route, options)).data;
const select = async (userId, client = 'web') => data('POST', '/demo/sessions', { body: { userId, client }, expectedStatus: 201 });
const lender = (token, operation, body = {}, options = {}) => data('POST', '/lender/' + operation, { token, body, ...options });
const admin = (token, operation, body = {}, options = {}) => data('POST', '/admin/' + operation, { token, body, ...options });
const assert = (condition, message) => { if (!condition) throw new Error(message); };
async function expectError(method, route, token, body, status, code) {
  const result = await request(method, route, { token, body, expectedStatus: status });
  assert(result.error?.code === code, route + ' expected ' + code + ', got ' + JSON.stringify(result));
  return result.error;
}

async function main() {
  const health = await data('GET', '/health');
  assert(health.service === 'fintrust-api' && health.storage === 'ready', 'API health failed');
  const resetSession = await select('user-admin');
  await request('POST', '/demo/reset', { token: resetSession.token });
  await expectError('GET', '/demo/session', resetSession.token, undefined, 401, 'UNAUTHENTICATED');
  await expectError('POST', '/auth/register', undefined, { kind: 'BORROWER', email: 'real@example.com', password: 'demo-password-01', displayName: 'Real Person' }, 422, 'VALIDATION');

  const lenderEmail = 'codex-owner-' + runId + '@example.invalid';
  const lenderRegistration = await data('POST', '/auth/register', {
    body: { kind: 'LENDER', email: lenderEmail, password: 'demo-password-01', displayName: 'Demo Owner', organizationName: 'Ngân hàng Run Demo', organizationKind: 'BANK' },
    expectedStatus: 201
  });
  assert(lenderRegistration.session.role === 'LENDER_OWNER' && lenderRegistration.organization.status === 'DRAFT', 'lender registration did not create a DRAFT Owner organization');
  await expectError('POST', '/auth/register', undefined, { kind: 'LENDER', email: lenderEmail, password: 'demo-password-01', displayName: 'Duplicate', organizationName: 'Duplicate Bank', organizationKind: 'BANK' }, 409, 'CONFLICT');
  await expectError('POST', '/auth/login', undefined, { email: lenderEmail, password: 'wrong-demo-password', client: 'web' }, 401, 'UNAUTHENTICATED');
  const lenderLogin = await data('POST', '/auth/login', { body: { email: lenderEmail, password: 'demo-password-01', client: 'web' } });
  assert(lenderLogin.session.userId === lenderRegistration.session.userId && lenderLogin.session.role === 'LENDER_OWNER', 'local login did not restore Owner session');
  await expectError('POST', '/auth/login', undefined, { email: lenderEmail, password: 'demo-password-01', client: 'ios' }, 403, 'FORBIDDEN');

  const adminSession = await select('user-admin');
  const lenderToken = lenderLogin.token;
  const submittedOrganization = await lender(lenderToken, 'submitOrganization', { summary: 'Hồ sơ tổ chức tổng hợp cho smoke demo.' });
  assert(submittedOrganization.status === 'PENDING_VERIFICATION', 'new organization did not enter manual verification');
  const activatedOrganization = await admin(adminSession.token, 'changeOrganizationStatus', { id: submittedOrganization.id, action: 'APPROVE' });
  assert(activatedOrganization.status === 'ACTIVE', 'Admin could not manually activate the new lender organization');

  const borrowerEmail = 'codex-borrower-' + runId + '@example.invalid';
  const borrowerRegistration = await data('POST', '/auth/register', {
    body: { kind: 'BORROWER', email: borrowerEmail, password: 'demo-password-02', displayName: 'Borrower Demo' },
    expectedStatus: 201
  });
  const borrowerToken = borrowerRegistration.token;
  let currentPrimaryAccountId = null;
  const profile = await data('PUT', '/borrower/profile', { token: borrowerToken, body: { fullName: 'Borrower Demo Updated', phone: '+84900000000' } });
  assert(profile.version === 2 && profile.fullName === 'Borrower Demo Updated', 'profile update/version failed');
  const retryVerification = await data('POST', '/borrower/identity/verify', { token: borrowerToken, body: { reference: 'ID-DEMO-RETRY' } });
  assert(retryVerification.status === 'RETRY_REQUIRED', 'demo retry verification outcome missing');
  await expectError('POST', '/borrower/identity/verify', borrowerToken, { reference: 'ID-REAL-123' }, 422, 'VALIDATION');
  await expectError('POST', '/borrower/applications', borrowerToken, { packageId: 'pkg-hd-flex', amountVnd: 10000000, termMonths: 12, requestId: 'gate-' + runId }, 409, 'CONFLICT');

  const verified = await data('POST', '/borrower/identity/verify', { token: borrowerToken, body: { reference: 'ID-DEMO-001' } });
  assert(verified.status === 'VERIFIED', 'demo identity verification failed');
  const bankAccounts = await data('GET', '/borrower/bank-accounts', { token: borrowerToken });
  assert(bankAccounts.length === 2 && bankAccounts.every((account) => account.linked === false), 'registered Borrower bank accounts are not scoped and unlinked');
  await expectError('POST', '/borrower/bank-accounts/link', borrowerToken, { accountId: bankAccounts[0].id, consentId: 'missing-consent' }, 403, 'FORBIDDEN');
  await expectError('POST', '/borrower/bank-accounts/link', borrowerToken, { accountId: 'bank-account-demo-002', consentId: 'missing-consent' }, 403, 'FORBIDDEN');
  const declinedConsent = await data('POST', '/borrower/bank-consents', {
    token: borrowerToken,
    body: { purpose: 'LOAN_APPLICATION_ASSESSMENT', scope: ['ACCOUNT_BALANCE', 'TRANSACTION_HISTORY'], version: 'demo-v1', accepted: false },
    expectedStatus: 201
  });
  await expectError('POST', '/borrower/bank-accounts/link', borrowerToken, { accountId: bankAccounts[0].id, consentId: declinedConsent.id }, 403, 'FORBIDDEN');
  const consent = await data('POST', '/borrower/bank-consents', {
    token: borrowerToken,
    body: { purpose: 'LOAN_APPLICATION_ASSESSMENT', scope: ['ACCOUNT_BALANCE', 'TRANSACTION_HISTORY'], version: 'demo-v1', accepted: true },
    expectedStatus: 201
  });
  await expectError('POST', '/borrower/bank-accounts/link', borrowerToken, { accountId: 'bank-account-demo-002', consentId: consent.id }, 404, 'NOT_FOUND');
  const initialLink = await data('POST', '/borrower/bank-accounts/link', { token: borrowerToken, body: { accountId: bankAccounts[0].id, consentId: consent.id } });
  assert(initialLink.status === 'LINKED' && initialLink.isPrimary, 'consented demo bank link failed');
  currentPrimaryAccountId = initialLink.accountId;
  const borrowerScore = await data('GET', '/borrower/score', { token: borrowerToken });
  assert(borrowerScore.fhs === null && !('components' in borrowerScore) && !('cashflow' in borrowerScore), 'Borrower score exposed components');

  const appIds = [];
  const recipientAccountByApplication = new Map();
  async function submitApplication(suffix) {
    const requestId = suffix + '-' + runId;
    const body = { packageId: 'pkg-hd-flex', amountVnd: 10000000, termMonths: 12, requestId };
    const app = await data('POST', '/borrower/applications', { token: borrowerToken, body, expectedStatus: 201 });
    assert(app.status === 'WAITING_FINTRUST_ADMIN', 'report generation should finish at manual Admin review');
    const retry = await data('POST', '/borrower/applications', { token: borrowerToken, body });
    assert(retry.id === app.id, 'same requestId created another application');
    await expectError('POST', '/borrower/applications', borrowerToken, { ...body, amountVnd: 11000000 }, 409, 'CONFLICT');
    assert(!('assessmentReport' in app) && !('components' in app) && !('cashflow' in app), 'Borrower application DTO leaked report components');
    appIds.push(app.id);
    recipientAccountByApplication.set(app.id, currentPrimaryAccountId);
    return app;
  }
  const approvedApp = await submitApplication('approve');
  const secondLink = await data('POST', '/borrower/bank-accounts/link', { token: borrowerToken, body: { accountId: bankAccounts[1].id, consentId: consent.id } });
  currentPrimaryAccountId = secondLink.accountId;
  assert(secondLink.isPrimary && secondLink.accountId !== recipientAccountByApplication.get(approvedApp.id), 'could not change primary account after application submission');
  await expectError('POST', '/lender/getAssessmentReport', lenderToken, { applicationId: approvedApp.id }, 404, 'NOT_FOUND');

  const bankOwner = await select('user-hd-owner');
  const bankManager = await select('user-hd-manager');
  const bankStaff = await select('user-hd-staff');
  const otherOrg = await select('user-ma-owner');
  const report = await admin(adminSession.token, 'getAssessmentReport', { applicationId: approvedApp.id });
  assert(report.report.generatedBy === 'SIMULATED_AI' && report.report.version === 'demo-ai-v1' && report.report.components.cashflow === null, 'simulated versioned report is missing');
  const reportQueue = await admin(adminSession.token, 'listReviewQueue');
  assert(reportQueue.some((row) => row.application.id === approvedApp.id), 'Admin review queue did not contain the submitted app');
  const bankReport = await lender(bankOwner.token, 'getAssessmentReport', { applicationId: approvedApp.id });
  assert(bankReport.report.id === report.report.id, 'Admin and bank did not receive the same report version');
  await expectError('POST', '/lender/getAssessmentReport', otherOrg.token, { applicationId: approvedApp.id }, 404, 'NOT_FOUND');
  await lender(bankOwner.token, 'assignApplication', { id: approvedApp.id, userId: 'user-hd-staff' });
  const staffReport = await lender(bankStaff.token, 'getAssessmentReport', { applicationId: approvedApp.id });
  assert(staffReport.report.id === report.report.id, 'assigned Staff cannot read its application report');
  await expectError('POST', '/admin/recordFinTrustAdminDecision', bankOwner.token, { applicationId: approvedApp.id, decision: 'APPROVE', reason: 'x', requestId: 'bank-cannot-approve' }, 403, 'FORBIDDEN');
  await expectError('POST', '/admin/recordFinTrustAdminDecision', borrowerToken, { applicationId: approvedApp.id, decision: 'APPROVE', reason: 'x', requestId: 'borrower-cannot-approve' }, 403, 'FORBIDDEN');
  await expectError('POST', '/lender/confirmDemoDisbursement', bankStaff.token, { applicationId: approvedApp.id, requestId: 'staff-cannot-credit' }, 403, 'FORBIDDEN');
  await expectError('POST', '/lender/confirmDemoDisbursement', otherOrg.token, { applicationId: approvedApp.id, requestId: 'other-org-cannot-credit' }, 404, 'NOT_FOUND');

  const ownerReportNotifications = await lender(bankOwner.token, 'listNotifications');
  const managerReportNotifications = await lender(bankManager.token, 'listNotifications');
  const adminReportNotifications = await admin(adminSession.token, 'listNotifications');
  assert(ownerReportNotifications.some((item) => item.targetId === approvedApp.id && item.kind === 'ASSESSMENT_REPORT_READY'), 'bank Owner did not receive report notification');
  assert(managerReportNotifications.some((item) => item.targetId === approvedApp.id && item.kind === 'ASSESSMENT_REPORT_READY'), 'bank Manager did not receive report notification');
  assert(adminReportNotifications.some((item) => item.targetId === approvedApp.id && item.kind === 'ASSESSMENT_REPORT_READY'), 'Admin did not receive report notification');

  const approval = await admin(adminSession.token, 'recordFinTrustAdminDecision', { applicationId: approvedApp.id, decision: 'APPROVE', reason: 'Đạt tiêu chí demo; Admin duyệt thủ công.', requestId: 'admin-approve-' + runId });
  assert(approval.application.status === 'FINTRUST_APPROVED' && approval.disbursement.status === 'PENDING_BANK_CONFIRMATION', 'manual Admin approval did not open bank decision');
  const approvalRetry = await admin(adminSession.token, 'recordFinTrustAdminDecision', { applicationId: approvedApp.id, decision: 'APPROVE', reason: 'Đạt tiêu chí demo; Admin duyệt thủ công.', requestId: 'admin-approve-' + runId });
  assert(approvalRetry.decision.id === approval.decision.id, 'Admin decision idempotency failed');
  await expectError('POST', '/admin/recordFinTrustAdminDecision', adminSession.token, { applicationId: approvedApp.id, decision: 'DECLINE', reason: 'changed', requestId: 'admin-approve-' + runId }, 409, 'CONFLICT');
  await expectError('POST', '/admin/recordFinTrustAdminDecision', adminSession.token, { applicationId: approvedApp.id, decision: 'APPROVE', reason: '', requestId: 'missing-reason' }, 422, 'VALIDATION');

  const loansBefore = await lender(bankManager.token, 'listLoans');
  const firstCredit = await lender(bankManager.token, 'confirmDemoDisbursement', { applicationId: approvedApp.id, requestId: 'bank-credit-' + runId });
  assert(firstCredit.disbursement.status === 'DISBURSED' && firstCredit.receipt.accountId === recipientAccountByApplication.get(approvedApp.id), 'Manager did not credit the locked recipient account');
  const creditRetry = await lender(bankManager.token, 'confirmDemoDisbursement', { applicationId: approvedApp.id, requestId: 'bank-credit-' + runId });
  assert(creditRetry.receipt.id === firstCredit.receipt.id, 'repeated bank confirmation did not return the same receipt');
  const loansAfter = await lender(bankManager.token, 'listLoans');
  assert(loansAfter.length === loansBefore.length + 1 && loansAfter.some((item) => item.loan.applicationId === approvedApp.id && item.repayments.length === 12), 'one credit did not create exactly one loan with 12 repayment rows');
  const borrowerOutcome = await data('GET', '/borrower/applications/' + encodeURIComponent(approvedApp.id) + '/outcome', { token: borrowerToken });
  assert(borrowerOutcome.receipt.id === firstCredit.receipt.id && borrowerOutcome.balanceVnd === firstCredit.receipt.balanceAfterVnd, 'Borrower receipt or demo balance is incorrect');
  await expectError('GET', '/borrower/applications/' + encodeURIComponent(approvedApp.id) + '/outcome', (await select('user-borrower-2', 'ios')).token, undefined, 404, 'NOT_FOUND');

  const declinedBankApp = await submitApplication('bank-decline');
  await admin(adminSession.token, 'recordFinTrustAdminDecision', { applicationId: declinedBankApp.id, decision: 'APPROVE', reason: 'FinTrust approved; bank decides next.', requestId: 'admin-bank-decline-' + runId });
  const balanceBeforeDecline = await data('GET', '/borrower/applications/' + encodeURIComponent(declinedBankApp.id) + '/outcome', { token: borrowerToken });
  const bankDecline = await lender(bankOwner.token, 'declineDemoDisbursement', { applicationId: declinedBankApp.id, requestId: 'bank-decline-' + runId, reason: 'Ngân hàng demo từ chối theo kịch bản.' });
  assert(bankDecline.disbursement.status === 'BANK_DECLINED' && bankDecline.receipt === null, 'bank decline unexpectedly credited an account');
  const declinedOutcome = await data('GET', '/borrower/applications/' + encodeURIComponent(declinedBankApp.id) + '/outcome', { token: borrowerToken });
  assert(declinedOutcome.status === 'FINTRUST_APPROVED' && declinedOutcome.decision.decision === 'APPROVE' && declinedOutcome.disbursement.status === 'BANK_DECLINED' && declinedOutcome.receipt === null && declinedOutcome.balanceVnd === balanceBeforeDecline.balanceVnd, 'bank decline did not preserve Admin history or balance');
  await expectError('POST', '/lender/confirmDemoDisbursement', bankOwner.token, { applicationId: declinedBankApp.id, requestId: 'confirm-after-decline' }, 409, 'CONFLICT');

  const adminDeclinedApp = await submitApplication('admin-decline');
  const declinedDecision = await admin(adminSession.token, 'recordFinTrustAdminDecision', { applicationId: adminDeclinedApp.id, decision: 'DECLINE', reason: 'Admin từ chối thủ công trong smoke.', requestId: 'admin-decline-' + runId });
  assert(declinedDecision.application.status === 'FINTRUST_DECLINED' && declinedDecision.disbursement === null, 'Admin decline created a bank disbursement');
  await expectError('POST', '/lender/confirmDemoDisbursement', bankOwner.token, { applicationId: adminDeclinedApp.id, requestId: 'confirm-admin-decline' }, 409, 'CONFLICT');
  const moreInfoApp = await submitApplication('admin-more-info');
  const moreInfo = await admin(adminSession.token, 'recordFinTrustAdminDecision', { applicationId: moreInfoApp.id, decision: 'NEEDS_MORE_INFO', reason: 'Cần bổ sung dữ liệu demo.', requestId: 'admin-more-info-' + runId });
  assert(moreInfo.application.status === 'NEEDS_MORE_INFO' && moreInfo.disbursement === null, 'request-more-info opened bank disbursement');

  const deferredApp = await submitApplication('deferred');
  await admin(adminSession.token, 'recordFinTrustAdminDecision', { applicationId: deferredApp.id, decision: 'APPROVE', reason: 'Duyệt trước; kiểm kết nối nhận.', requestId: 'admin-deferred-' + runId });
  const deferredRecipientAccountId = recipientAccountByApplication.get(deferredApp.id);
  await data('POST', '/borrower/bank-accounts/unlink', { token: borrowerToken, body: { accountId: deferredRecipientAccountId } });
  const deferred = await lender(bankManager.token, 'confirmDemoDisbursement', { applicationId: deferredApp.id, requestId: 'bank-deferred-' + runId });
  assert(deferred.disbursement.status === 'PENDING_BANK_CONFIRMATION' && deferred.disbursement.deferredReason && deferred.receipt === null, 'inactive recipient account was not deferred without a credit');
  await data('POST', '/borrower/bank-accounts/link', { token: borrowerToken, body: { accountId: deferredRecipientAccountId, consentId: consent.id } });
  const retriedCredit = await lender(bankManager.token, 'confirmDemoDisbursement', { applicationId: deferredApp.id, requestId: 'bank-deferred-retry-' + runId });
  assert(retriedCredit.disbursement.status === 'DISBURSED' && retriedCredit.receipt.accountId === deferredRecipientAccountId, 'controlled retry did not credit the locked account');

  await data('POST', '/borrower/bank-consents', {
    token: borrowerToken,
    body: { purpose: 'LOAN_APPLICATION_ASSESSMENT', scope: ['ACCOUNT_BALANCE', 'TRANSACTION_HISTORY'], version: 'demo-v1', accepted: false },
    expectedStatus: 201
  });
  const unlinkedAccounts = await data('GET', '/borrower/bank-accounts', { token: borrowerToken });
  assert(unlinkedAccounts.every((account) => !account.linked && !account.isPrimary), 'consent withdrawal did not unlink demo accounts');
  await expectError('POST', '/borrower/applications', borrowerToken, { packageId: 'pkg-hd-flex', amountVnd: 10000000, termMonths: 12, requestId: 'after-consent-withdrawal-' + runId }, 409, 'CONFLICT');

  const ownerApplicationRows = await lender(bankOwner.token, 'listApplications', { q: approvedApp.id });
  assert(ownerApplicationRows.some((row) => row.id === approvedApp.id), 'Lender Web cannot find exact iOS application code');
  const ownerDetail = await lender(bankOwner.token, 'getApplication', { id: approvedApp.id });
  assert(ownerDetail.application.id === approvedApp.id, 'Lender Web details the wrong iOS application code');
  const reportAfterDecision = await lender(bankOwner.token, 'getAssessmentReport', { applicationId: approvedApp.id });
  assert(reportAfterDecision.report.id === report.report.id && reportAfterDecision.finTrustDecision.decision === 'APPROVE', 'shared report or FinTrust decision was not preserved');
  const audit = await admin(adminSession.token, 'listAuditLogs', { orgId: 'org-hai-dang' });
  for (const action of ['APPLICATION_SUBMITTED', 'FINTRUST_ADMIN_APPROVE', 'FINTRUST_ADMIN_DECLINE', 'FINTRUST_ADMIN_NEEDS_MORE_INFO', 'DEMO_DISBURSEMENT_CONFIRMED', 'DEMO_DISBURSEMENT_DECLINED', 'DEMO_DISBURSEMENT_DEFERRED']) {
    assert(audit.some((row) => row.action === action), 'audit missing action ' + action);
  }

  console.log(JSON.stringify({
    check: 'fintrust-full-loan-demo-auth-application-admin-decision-bank-disbursement',
    apiBase: base,
    health,
    runId,
    registeredOrganization: { id: submittedOrganization.id, approved: activatedOrganization.status },
    borrowerProfileVersion: profile.version,
    retryIdentityStatus: retryVerification.status,
    consentedAccountId: initialLink.accountId,
    totalFhsOnly: borrowerScore,
    applicationIds: appIds,
    reportId: report.report.id,
    reportVersion: report.report.version,
    adminReviewQueueCount: reportQueue.length,
    authorizedBankRoles: ['LENDER_OWNER', 'LENDER_MANAGER'],
    creditedReceipt: firstCredit.receipt,
    repeatCreditReceiptId: creditRetry.receipt.id,
    createdRepaymentCount: loansAfter.find((item) => item.loan.applicationId === approvedApp.id).repayments.length,
    bankDeclineStatus: declinedOutcome.disbursement.status,
    adminDeclineStatus: declinedDecision.application.status,
    moreInfoStatus: moreInfo.application.status,
    deferredThenRetried: retriedCredit.disbursement.status,
    p1IosApplicationIdFoundByLender: ownerApplicationRows[0]?.id || approvedApp.id,
    auditActions: audit.map((row) => row.action).filter((action) => action.startsWith('FINTRUST_ADMIN_') || action.startsWith('DEMO_DISBURSEMENT_'))
  }, null, 2));
}

main().catch((error) => {
  console.error(error.stack || error.message || error);
  process.exitCode = 1;
});
