import { notifyLendingEvent } from './application-inbox-v02.mjs';
import { audit, fail, first, state } from './phase04-db.mjs';

// A demo bank decision and the borrower-facing terms are created in the same
// transaction as the handoff. AUTO policies may use the owner's delegation;
// MANUAL policies require an active Owner/Manager member.
export async function authorizeLendingBank(db, {
  applicationId,
  decision,
  source,
  actorMemberId = null,
  reason
}) {
  if (!['AGREE', 'DECLINE'].includes(decision)
    || !['BANK_MEMBER', 'BANK_DELEGATION', 'CONTRACT_AUTOMATION'].includes(source)
    || (source === 'BANK_MEMBER') !== Boolean(actorMemberId)
    || typeof reason !== 'string' || !reason.trim()) {
    throw new TypeError('Invalid lending bank authorization.');
  }
  const app = await first(db, `SELECT a.id,a.borrower_id,a.organization_id,a.package_version_id,a.amount_vnd,
      a.term_months,v.annual_interest_pct,v.repayment_method,s.status AS lending_status,
      s.policy_id,s.outcome,p.disbursement_mode,p.automatic_delegation_accepted,p.organization_id AS policy_organization_id
    FROM fintrust.applications a
    JOIN fintrust.package_versions v ON v.id=a.package_version_id
    JOIN fintrust.lending_application_states s ON s.application_id=a.id
    JOIN fintrust.lending_policies p ON p.id=s.policy_id
    WHERE a.id=$1 FOR UPDATE OF s`, [applicationId]);
  if (!app) fail(404, 'NOT_FOUND', 'Không tìm thấy hồ sơ.');
  if (source === 'BANK_MEMBER' && app.disbursement_mode !== 'MANUAL' && app.outcome!=='CONTRACT_FAIL') {
    state('Gói vay đã ủy quyền giải ngân tự động.');
  }
  if (source !== 'BANK_MEMBER' && (app.outcome==='CONTRACT_FAIL' || app.disbursement_mode !== 'AUTO' || !app.automatic_delegation_accepted)) {
    state('Gói vay cần ngân hàng quyết định thủ công.');
  }
  if (app.outcome==='CONTRACT_FAIL' && !await first(db,
    'SELECT 1 FROM fintrust.lending_exception_decisions WHERE application_id=$1',[applicationId])) {
    state('Hồ sơ cần quyết định ngoại lệ hợp lệ trước khi ngân hàng xử lý.');
  }
  const existing = await first(db,
    'SELECT * FROM fintrust.lending_bank_authorizations WHERE application_id=$1', [applicationId]);
  if (existing) {
    if (existing.decision !== decision || existing.source !== source) {
      fail(409, 'INVALID_STATE', 'Ngân hàng đã có quyết định khác cho hồ sơ này.');
    }
    if (existing.decision === 'AGREE') {
      const terms = await first(db,'SELECT * FROM fintrust.lending_terms_versions WHERE application_id=$1',[app.id]);
      return {authorization:existing,terms:terms ?? null};
    }
    return { authorization: existing, terms: null };
  }
  const authorization = await first(db, `INSERT INTO fintrust.lending_bank_authorizations
    (application_id,organization_id,decision,source,actor_member_id,reason)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
  [applicationId, app.organization_id, decision, source, actorMemberId, reason.trim()]);
  if (decision === 'DECLINE') {
    await db.query(`UPDATE fintrust.lending_application_states SET status='BANK_DECLINED',
      closed_at=clock_timestamp(),updated_at=clock_timestamp() WHERE application_id=$1`, [applicationId]);
    await audit(db, null, app.organization_id, 'LENDING_BANK_DECLINED', applicationId);
    await notify(db, app.borrower_id, applicationId, 'BANK_DECLINED');
    return { authorization, terms: null };
  }
  await audit(db, null, app.organization_id,
    source === 'BANK_MEMBER' ? 'LENDING_BANK_AGREED' : 'LENDING_BANK_DELEGATED_AGREED', applicationId);
  return ensureTerms(db, app, authorization);
}

async function ensureTerms(db, app, authorization) {
  const current = await first(db, 'SELECT * FROM fintrust.lending_terms_versions WHERE application_id=$1',
    [app.id]);
  const terms = current ?? await first(db, `INSERT INTO fintrust.lending_terms_versions
    (application_id,package_version_id,amount_vnd,term_months,annual_interest_pct,repayment_method,
     document_ref,terms_payload,expires_at)
    VALUES($1,$2,$3,$4,$5,$6,'fintrust:demo:lending-terms:v1',
      jsonb_build_object('annualInterestPct',$5::numeric,'repaymentMethod',$6::text,
        'amountVnd',$3::bigint,'termMonths',$4::integer,'feeDisclosureVnd',0),
      clock_timestamp()+interval '7 days') RETURNING *`,
  [app.id, app.package_version_id, app.amount_vnd, app.term_months,
    app.annual_interest_pct, app.repayment_method]);
  await db.query(`UPDATE fintrust.lending_application_states SET status='AWAITING_TERMS_ACCEPTANCE',
    handed_off_at=coalesce(handed_off_at,clock_timestamp()),updated_at=clock_timestamp()
    WHERE application_id=$1`, [app.id]);
  await notifyLendingEvent(db,app.id,'LOAN_TERMS_READY',['BORROWER']);
  return { authorization, terms };
}

async function notify(db, userId, applicationId, event) {
  await db.query(`INSERT INTO fintrust.notifications(user_id,application_id,event_key)
    VALUES($1,$2,$3) ON CONFLICT (user_id,event_key) DO NOTHING`,
  [userId, applicationId, `${event}:${applicationId}`]);
}

export function lendingTermsDto(row) {
  return {
    id: row.id,
    applicationId: row.application_id,
    version: row.version_no,
    amountVnd: Number(row.amount_vnd),
    termMonths: row.term_months,
    annualInterestPct: Number(row.annual_interest_pct),
    repaymentMethod: row.repayment_method,
    documentRef: row.document_ref,
    accountMask: row.account_mask ?? null,
    offeredAt: row.offered_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    status: row.accepted_at ? 'ACCEPTED' : row.expires_at.getTime()<=Date.now() ? 'EXPIRED' : 'OFFERED',
    acceptedAt: row.accepted_at?.toISOString() ?? null
  };
}
