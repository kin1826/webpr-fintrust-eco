const base = (process.env.API_BASE_URL || 'http://127.0.0.1:4010/api/v1').replace(/\/$/, '');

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
const select = async (userId, client = 'web', orgId) => data('POST', '/demo/sessions', { body: { client, userId, ...(orgId ? { orgId } : {}) }, expectedStatus: 201 });
const lender = (token, operation, body = {}) => data('POST', '/lender/' + operation, { token, body });
const admin = (token, operation, body = {}) => data('POST', '/admin/' + operation, { token, body });
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const expectError = async (method, route, token, body, status, code) => {
  const response = await request(method, route, { token, body, expectedStatus: status });
  assert(response.error?.code === code, route + ' expected ' + code + ' but got ' + JSON.stringify(response));
  return response.error;
};

async function main() {
  const health = await data('GET', '/health');
  assert(health.service === 'fintrust-api' && health.storage === 'ready', 'API health failed');
  const runId = Date.now().toString();
  const resetSession = await select('user-admin');
  await request('POST', '/demo/reset', { token: resetSession.token });
  const resetToken = await request('GET', '/demo/session', { token: resetSession.token, expectedStatus: 401 });
  assert(resetToken.error?.code === 'UNAUTHENTICATED', 'reset should invalidate the prior Admin session');

  const owner = await select('user-hd-owner');
  const initialDirectory = await lender(owner.token, 'listStaff');
  assert(initialDirectory.members.length === 3 && initialDirectory.invitations.length === 0, 'seed member directory mismatch');
  await expectError('POST', '/lender/setMemberRole', owner.token, { userId: 'user-hd-owner', role: 'LENDER_MANAGER' }, 403, 'FORBIDDEN');
  await expectError('POST', '/lender/revokeMember', owner.token, { userId: 'user-hd-owner' }, 403, 'FORBIDDEN');

  const manager = await select('user-hd-manager');
  const managerDirectory = await lender(manager.token, 'listStaff');
  assert(managerDirectory.members.length === 3, 'Manager cannot read own organization directory');
  await expectError('POST', '/lender/invite', manager.token, { email: 'blocked@example.invalid', role: 'LENDER_STAFF' }, 403, 'FORBIDDEN');
  await expectError('POST', '/lender/setMemberRole', manager.token, { userId: 'user-hd-staff', role: 'LENDER_MANAGER' }, 403, 'FORBIDDEN');

  const moveEmail = 'p1.move.' + runId + '@example.invalid';
  const moveInvite = await lender(owner.token, 'invite', { email: '  ' + moveEmail.toUpperCase() + '  ', role: 'LENDER_STAFF' });
  assert(moveInvite.email === moveEmail && moveInvite.status === 'PENDING', 'invite normalization or pending status failed');
  await expectError('POST', '/lender/invite', owner.token, { email: moveEmail, role: 'LENDER_STAFF' }, 409, 'CONFLICT');
  await expectError('POST', '/lender/invite', owner.token, { email: 'person@real.example', role: 'LENDER_STAFF' }, 422, 'VALIDATION');
  await expectError('POST', '/lender/acceptDemoInvitation', manager.token, { invitationId: moveInvite.id }, 403, 'FORBIDDEN');
  const movedMember = await lender(owner.token, 'acceptDemoInvitation', { invitationId: moveInvite.id });
  assert(movedMember.role === 'LENDER_STAFF' && movedMember.status === 'ACTIVE', 'invitation acceptance did not create active Staff');
  await expectError('POST', '/lender/invite', owner.token, { email: moveEmail, role: 'LENDER_STAFF' }, 409, 'CONFLICT');

  const managerEmail = 'p1.manager.' + runId + '@example.invalid';
  const managerInvite = await lender(owner.token, 'invite', { email: managerEmail, role: 'LENDER_MANAGER' });
  const acceptedManager = await lender(owner.token, 'acceptDemoInvitation', { invitationId: managerInvite.id });
  assert(acceptedManager.role === 'LENDER_MANAGER' && acceptedManager.status === 'ACTIVE', 'Manager invitation acceptance failed');
  const invitedManager = await select(acceptedManager.userId);
  assert(invitedManager.session.role === 'LENDER_MANAGER', 'invited Manager session role mismatch');
  await expectError('POST', '/lender/revokeMember', invitedManager.token, { userId: movedMember.userId }, 403, 'FORBIDDEN');

  const invitedStaff = await select(movedMember.userId);
  await expectError('POST', '/lender/listStaff', invitedStaff.token, {}, 403, 'FORBIDDEN');
  await expectError('POST', '/lender/invite', invitedStaff.token, { email: 'blocked.staff@example.invalid', role: 'LENDER_STAFF' }, 403, 'FORBIDDEN');
  await expectError('POST', '/lender/setMemberRole', invitedStaff.token, { userId: 'user-hd-manager', role: 'LENDER_STAFF' }, 403, 'FORBIDDEN');
  await expectError('POST', '/lender/revokeMember', invitedStaff.token, { userId: movedMember.userId }, 403, 'FORBIDDEN');
  const emptyLoans = await lender(invitedStaff.token, 'listLoans');
  const emptyNotifications = await lender(invitedStaff.token, 'listNotifications');
  assert(Array.isArray(emptyLoans) && emptyLoans.length === 0, 'Staff with no assigned applications should see an empty loan list');
  assert(Array.isArray(emptyNotifications) && emptyNotifications.length === 0, 'new Staff should see an empty notification list');

  const assigned = await lender(owner.token, 'assignApplication', { id: 'app-demo-001', userId: movedMember.userId });
  assert(assigned.assigneeUserId === movedMember.userId, 'Owner could not assign an application to active Staff');
  const assignedApps = await lender(invitedStaff.token, 'listApplications');
  assert(assignedApps.length === 1 && assignedApps[0].id === 'app-demo-001', 'Staff application scope is not assignment-only');
  const staffLoans = await lender(invitedStaff.token, 'listLoans');
  assert(staffLoans.length === 1 && staffLoans[0].loan.id === 'loan-demo-001' && staffLoans[0].repayments.length === 2, 'Staff loan scope or repayment DTO is incorrect');
  await expectError('POST', '/lender/getApplication', invitedStaff.token, { id: 'app-demo-002' }, 404, 'NOT_FOUND');

  const ownerLoans = await lender(owner.token, 'listLoans');
  const managerLoans = await lender(manager.token, 'listLoans');
  assert(ownerLoans.length === 1 && managerLoans.length === 1, 'Owner/Manager loan scope is incorrect');
  const ownerNotifications = await lender(owner.token, 'listNotifications');
  const managerNotifications = await lender(manager.token, 'listNotifications');
  assert(ownerNotifications.length === 1 && ownerNotifications[0].id === 'notice-demo-001', 'Owner notification fixture missing');
  assert(managerNotifications.length === 0, 'notifications leaked to another user in the same organization');

  const bystanderInvite = await lender(owner.token, 'invite', { email: 'p1.revoke.' + runId + '@example.invalid', role: 'LENDER_STAFF' });
  const bystanderMember = await lender(owner.token, 'acceptDemoInvitation', { invitationId: bystanderInvite.id });
  const bystanderSession = await select(bystanderMember.userId);
  assert((await lender(bystanderSession.token, 'listLoans')).length === 0, 'unassigned Staff can see a loan');
  assert((await lender(bystanderSession.token, 'listNotifications')).length === 0, 'new Staff inherited another user notification');

  const promoted = await lender(owner.token, 'setMemberRole', { userId: movedMember.userId, role: 'LENDER_MANAGER' });
  assert(promoted.role === 'LENDER_MANAGER' && promoted.status === 'ACTIVE', 'Owner could not promote Staff to Manager');
  const unassignedAfterPromotion = await lender(owner.token, 'getApplication', { id: 'app-demo-001' });
  assert(unassignedAfterPromotion.application.assigneeUserId === null, 'Staff promotion did not clear application assignments');
  const promotedSession = await data('GET', '/demo/session', { token: invitedStaff.token });
  assert(promotedSession.role === 'LENDER_MANAGER', 'session did not read the updated membership role');
  assert((await lender(invitedStaff.token, 'listLoans')).length === 1, 'promoted Manager cannot read organization loans');

  const assignedToRevokee = await lender(owner.token, 'assignApplication', { id: 'app-demo-001', userId: bystanderMember.userId });
  assert(assignedToRevokee.assigneeUserId === bystanderMember.userId, 'Owner could not assign application to second Staff');
  const revocationLoans = await lender(bystanderSession.token, 'listLoans');
  assert(revocationLoans.length === 1 && revocationLoans[0].loan.id === 'loan-demo-001', 'assigned Staff cannot read related loan');
  const revoked = await lender(owner.token, 'revokeMember', { userId: bystanderMember.userId });
  assert(revoked.status === 'REVOKED', 'Owner revocation failed');
  await expectError('GET', '/demo/session', bystanderSession.token, undefined, 401, 'UNAUTHENTICATED');
  await expectError('POST', '/lender/getApplication', bystanderSession.token, { id: 'app-demo-001' }, 401, 'UNAUTHENTICATED');
  await expectError('POST', '/demo/sessions', undefined, { client: 'web', userId: bystanderMember.userId }, 403, 'FORBIDDEN');
  const unassignedAfterRevocation = await lender(owner.token, 'getApplication', { id: 'app-demo-001' });
  assert(unassignedAfterRevocation.application.assigneeUserId === null, 'revocation did not clear application assignments');

  const reInvite = await lender(owner.token, 'invite', { email: bystanderInvite.email, role: 'LENDER_STAFF' });
  const reactivated = await lender(owner.token, 'acceptDemoInvitation', { invitationId: reInvite.id });
  assert(reactivated.userId === bystanderMember.userId && reactivated.status === 'ACTIVE', 'accepted invitation did not reactivate revoked membership');
  await expectError('GET', '/demo/session', bystanderSession.token, undefined, 401, 'UNAUTHENTICATED');
  const reactivatedSession = await select(reactivated.userId);
  assert((await lender(reactivatedSession.token, 'listLoans')).length === 0, 'reactivated Staff inherited prior assignment');
  await expectError('POST', '/lender/invite', owner.token, { email: bystanderInvite.email, role: 'LENDER_STAFF' }, 409, 'CONFLICT');

  const otherOrganization = await select('user-ma-owner');
  const otherDirectory = await lender(otherOrganization.token, 'listStaff');
  assert(otherDirectory.members.length === 1 && otherDirectory.members[0].orgId === 'org-moc-anh', 'member directory crossed organization boundary');
  assert(otherDirectory.invitations.length === 0, 'invitation list crossed organization boundary');
  await expectError('POST', '/lender/revokeMember', otherOrganization.token, { userId: 'user-hd-manager' }, 404, 'NOT_FOUND');
  const otherLoans = await lender(otherOrganization.token, 'listLoans');
  assert(otherLoans.length === 1 && otherLoans[0].loan.id === 'loan-demo-002', 'loan list crossed organization boundary');
  const otherNotifications = await lender(otherOrganization.token, 'listNotifications');
  assert(otherNotifications.length === 0, 'notification list crossed user/organization boundary');
  await expectError('POST', '/lender/getApplication', otherOrganization.token, { id: 'app-demo-001' }, 404, 'NOT_FOUND');
  await expectError('POST', '/lender/listLoans', undefined, {}, 401, 'UNAUTHENTICATED');

  const borrower = await select('user-borrower-1', 'ios');
  const borrowerAssessment = await data('GET', '/borrower/assessment', { token: borrower.token });
  assert(borrowerAssessment.fhs === 720, 'iOS Borrower assessment smoke failed');
  const submitBody = { packageId: 'pkg-hd-flex', amountVnd: 10000000, termMonths: 12, requestId: 'p1-ios-web-' + runId };
  const submitted = await data('POST', '/borrower/applications', { token: borrower.token, body: submitBody, expectedStatus: 201 });
  const retry = await data('POST', '/borrower/applications', { token: borrower.token, body: submitBody });
  assert(retry.id === submitted.id, 'iOS same requestId returned a different application');
  const webRows = await lender(owner.token, 'listApplications', { q: submitted.id });
  assert(webRows.some((app) => app.id === submitted.id && app.packageName === 'Hải Đăng Linh Hoạt'), 'Lender Web did not find the exact iOS application code');
  const webDetail = await lender(owner.token, 'getApplication', { id: submitted.id });
  assert(webDetail.application.id === submitted.id, 'Lender Web detail returned a different application code');
  await expectError('POST', '/lender/listLoans', borrower.token, {}, 403, 'FORBIDDEN');

  const adminSession = await select('user-admin');
  await admin(adminSession.token, 'changeOrganizationStatus', { id: 'org-moc-anh', action: 'SUSPEND' });
  await expectError('POST', '/lender/listLoans', otherOrganization.token, {}, 403, 'FORBIDDEN');
  await expectError('POST', '/lender/invite', otherOrganization.token,
    { email: 'suspended.staff@example.invalid', role: 'LENDER_STAFF' }, 403, 'FORBIDDEN');
  await admin(adminSession.token, 'changeOrganizationStatus', { id: 'org-moc-anh', action: 'REACTIVATE' });
  const auditRows = await admin(adminSession.token, 'listAuditLogs', { orgId: 'org-hai-dang' });
  const relevantActions = new Set(auditRows.map((entry) => entry.action));
  for (const action of ['MEMBER_INVITED', 'INVITATION_ACCEPTED', 'MEMBER_ROLE_CHANGED', 'MEMBER_REVOKED', 'APPLICATION_UNASSIGNED']) {
    assert(relevantActions.has(action), 'audit action missing: ' + action);
  }

  console.log(JSON.stringify({
    check: 'api-p1-personnel-loans-notifications-and-ios-web-regression',
    apiBase: base,
    health,
    initialMemberCount: initialDirectory.members.length,
    invitationNormalized: moveInvite.email,
    acceptedStaffId: movedMember.userId,
    promotedRole: promoted.role,
    revokedSessionCode: 'UNAUTHENTICATED',
    reactivatedSameUser: reactivated.userId === bystanderMember.userId,
    ownerLoanCount: ownerLoans.length,
    staffAssignedLoanCount: staffLoans.length,
    unassignedStaffLoanCount: emptyLoans.length,
    otherOrganizationLoanIds: otherLoans.map((entry) => entry.loan.id),
    ownerNotificationIds: ownerNotifications.map((entry) => entry.id),
    managerNotificationCount: managerNotifications.length,
    newStaffNotificationCount: emptyNotifications.length,
    otherOrganizationNotificationCount: otherNotifications.length,
    iosApplicationId: submitted.id,
    iosRetryId: retry.id,
    lenderWebApplicationId: webRows.find((app) => app.id === submitted.id).id,
    detailRepaymentCount: staffLoans[0].repayments.length,
    relevantAuditActions: Array.from(relevantActions).filter((action) => action.startsWith('MEMBER_') || action === 'INVITATION_ACCEPTED' || action === 'APPLICATION_UNASSIGNED')
  }, null, 2));
}

main().catch((error) => {
  console.error(error.stack || error.message || error);
  process.exitCode = 1;
});
