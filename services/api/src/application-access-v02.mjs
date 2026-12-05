import { fail, first, missing, operatorRoles, tenant, uuid } from './phase04-db.mjs';

const lenderRoles = [...operatorRoles, 'LENDER_STAFF'];

export function requireApplicationRole(session, role) {
  if (session.role !== role) fail(403, 'FORBIDDEN', 'Tài khoản không có quyền thực hiện thao tác này.');
}

export async function lenderActor(db, session, write = false, assign = false) {
  const org = await tenant(db, session, assign ? operatorRoles : lenderRoles, write);
  return { ...org, staff: org.memberRole === 'LENDER_STAFF' };
}

export const applicationQuery = `
  SELECT a.*,x.member_id AS assigned_member_id,
     CASE WHEN a.submitted_at IS NULL THEN 'DRAFT'
          WHEN d.decision='DECLINE' THEN 'FINTRUST_DECLINED'
          WHEN k.decision='DECLINE' THEN 'BANK_DECLINED'
          WHEN k.decision='AGREE' THEN 'AWAITING_TERMS_ACCEPTANCE'
          WHEN d.decision='APPROVE' THEN 'PENDING_BANK_CONFIRMATION'
          WHEN r.id IS NULL THEN 'ANALYZING'
          ELSE 'WAITING_FINTRUST_ADMIN' END AS status
  FROM fintrust.applications a
  LEFT JOIN fintrust.assignments x ON x.application_id=a.id
  LEFT JOIN fintrust.admin_decisions d ON d.application_id=a.id
  LEFT JOIN fintrust.bank_decisions k ON k.application_id=a.id
  LEFT JOIN fintrust.assessment_reports r ON r.application_id=a.id`;

export function applicationDto(row, { hideAssignment = false } = {}) {
  return {
    id:row.id, organizationId:row.organization_id, packageId:row.package_id, packageVersionId:row.package_version_id,
    amountVnd:Number(row.amount_vnd), termMonths:row.term_months, status:row.status,
    submittedAt:row.submitted_at?.toISOString() ?? null,
    publicReason:row.status === 'FINTRUST_DECLINED' ? 'FinTrust từ chối hồ sơ mô phỏng.' : null,
    assignedMemberId:hideAssignment ? null : row.assigned_member_id ?? null
  };
}

export async function hasAdminScope(db, actorId, applicationId) {
  return Boolean(await first(db, `SELECT 1 FROM fintrust.admin_review_scopes
    WHERE application_id=$1 AND admin_id=$2`, [applicationId,actorId]));
}

export async function requireAdminScope(db, session, id) {
  requireApplicationRole(session,'PLATFORM_ADMIN');
  if (!uuid(id) || !(await hasAdminScope(db,session.userId,id))) missing();
}

export async function reviewAccess(db, session, audience, id, { lock = false, operator = false } = {}) {
  if (!uuid(id)) missing();
  let organizationId = null;
  let role = 'PLATFORM_ADMIN';
  let actor;
  if (audience === 'admin') {
    await requireAdminScope(db,session,id);
  } else {
    actor = await lenderActor(db,session,operator,operator);
    organizationId = actor.id;
    role = actor.memberRole;
  }
  // Lock the row before reading any mutable joined status or report version.
  const app = await first(db, `
    SELECT a.id FROM fintrust.applications a
    WHERE a.id=$1 AND a.submitted_at IS NOT NULL
      AND ($2::uuid IS NULL OR a.organization_id=$2)
      AND ($3::uuid IS NULL OR EXISTS (
        SELECT 1 FROM fintrust.assignments x WHERE x.application_id=a.id AND x.member_id=$3
      ))
    ${lock ? 'FOR UPDATE OF a' : ''}`, [id,organizationId,actor?.staff ? actor.memberId : null]);
  if (!app) missing();
  return { role, organizationId, actorId:session.userId, applicationId:app.id };
}
