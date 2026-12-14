import { requireApplicationRole, applicationQuery } from './application-access-v02.mjs';
import { first, invalid, uuid } from './phase04-db.mjs';
import { lendingWorkbook } from './lending-dashboard.mjs';

const statuses = new Set([
  'ANALYZING','WAITING_FINTRUST_ADMIN','PENDING_BANK_CONFIRMATION','AWAITING_TERMS_ACCEPTANCE',
  'PAYOUT_PENDING','PAYOUT_UNKNOWN','PAYOUT_FAILED','DISBURSED','FINTRUST_DECLINED','BANK_DECLINED',
  'CANCELLED','TERMS_EXPIRED','SETTLED'
]);

const filterKeys = new Set(['q','status','organizationId','from','to','mode','sort','cursor','limit']);
const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
const dateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

function bound(value, end = false) {
  if (!value) return null;
  if (dateOnly.test(value)) {
    const raw = new Date(value + 'T00:00:00.000Z');
    if (Number.isNaN(raw.getTime()) || raw.toISOString().slice(0,10) !== value) invalid('Ngày lọc hồ sơ không hợp lệ.');
    const localStart = new Date(value + 'T00:00:00+07:00');
    return new Date(localStart.getTime() + (end ? 86_400_000 : 0)).toISOString();
  }
  if (!dateTime.test(value) || !Number.isFinite(Date.parse(value))) invalid('Mốc lọc hồ sơ không hợp lệ.');
  return value;
}

function encodeCursor(row, sort) {
  return Buffer.from(JSON.stringify([row.cursor_timestamp,row.id,sort])).toString('base64url');
}

function readCursor(value, sort) {
  if (!value) return [null,null];
  try {
    if (value.length > 180 || !/^[A-Za-z0-9_-]+$/.test(value)) throw Error();
    const cursor = JSON.parse(Buffer.from(value,'base64url').toString('utf8'));
    if (!Array.isArray(cursor) || cursor.length !== 3 || !dateTime.test(cursor[0])
      || !Number.isFinite(Date.parse(cursor[0])) || !uuid(cursor[1]) || cursor[2] !== sort) throw Error();
    return cursor.slice(0,2);
  } catch {
    invalid('Cursor danh sách hồ sơ không hợp lệ.');
  }
}

export function parseAssessmentFeed(params) {
  const keys = [...params.keys()];
  if (keys.length !== new Set(keys).size || keys.some(key=>!filterKeys.has(key))) invalid('Bộ lọc hồ sơ không hợp lệ.');
  const q = params.get('q')?.trim() || '';
  const status = params.get('status') || null;
  const organizationId = params.get('organizationId') || null;
  const mode = params.get('mode') || null;
  const sort = params.get('sort') || 'newest';
  const limit = params.get('limit') ?? '25';
  if (q.length > 120 || (status && !statuses.has(status)) || (organizationId && !uuid(organizationId))
    || (mode && !['AUTO','MANUAL'].includes(mode)) || !['oldest','newest'].includes(sort)
    || !/^(?:[1-9][0-9]?|100)$/.test(limit)) invalid('Bộ lọc hồ sơ không hợp lệ.');
  const from = bound(params.get('from'));
  const to = bound(params.get('to'),true);
  if (from && to && Date.parse(from) >= Date.parse(to)) invalid('Khoảng ngày lọc hồ sơ không hợp lệ.');
  const [before,id] = readCursor(params.get('cursor'),sort);
  return {q,status,organizationId,from,to,mode,sort,limit:Number(limit),before,id};
}

export function assessmentContractStatus(row) {
  if (!row.lending_application_id || row.lending_outcome === 'FLOOR_NOT_MET') return 'NOT_RUN';
  if (row.lending_outcome === 'CONTRACT_PASS') return row.has_receipt ? 'PASS' : 'UNKNOWN';
  if (row.lending_outcome === 'DATA_REQUIRED' || row.reason_codes?.includes('DATA_REQUIRED')) return 'DATA_REQUIRED';
  if (row.lending_outcome === 'CONTRACT_FAIL') return row.has_receipt ? 'FAIL' : 'UNKNOWN';
  if (row.processing_status === 'DATA_REQUIRED') return 'ERROR';
  return row.status === 'CANCELLED' ? 'NOT_RUN' : 'PENDING';
}

const nowIso = value => value == null ? null : new Date(value).toISOString();
const nullableNumber = value => value == null ? null : Number(value);

export function assessmentListItem(row) {
  return {
    id:row.id, submittedAt:nowIso(row.submitted_at), updatedAt:nowIso(row.display_updated_at ?? row.submitted_at),
    status:row.lending_loan_status === 'SETTLED' ? 'SETTLED' : row.status,
    borrower:{displayName:row.borrower_display_name ?? null},
    lender:{id:row.organization_id,name:row.lender_name ?? null},
    package:{name:row.package_name ?? null,version:row.package_version_no ?? null},
    amountVnd:Number(row.amount_vnd), termMonths:row.term_months,
    ftsAtSubmission:nullableNumber(row.lending_fts_total ?? row.fts_score_at_submission),
    contract:{status:assessmentContractStatus(row),policyVersion:row.lending_policy_version ?? null,txHashShort:null}
  };
}

// This predicate is for a persisted, verified adapter decision and never maps
// an intake proof transaction to a lending rules evaluation.
export const receiptMatches = (alias, revision = 'fresh.borrower_revision', outcome = 'fresh.outcome') => `
  ${alias}.decision->>'fingerprint'=${alias}.fingerprint
  AND ${alias}.decision->>'borrower_revision'=${revision}::text
  AND ${alias}.decision->'policy_ref'=${alias}.request->'policy_ref'
  AND ${alias}.decision->>'outcome'=CASE ${outcome} WHEN 'CONTRACT_PASS' THEN '1' WHEN 'CONTRACT_FAIL' THEN '2' END`;

export const adminFeedIdentityFields = `
  coalesce(b.full_name,u.display_name) AS borrower_display_name,o.name AS lender_name,
  v.name AS package_name,v.version_no AS package_version_no,
  greatest(core.submitted_at,core.lending_updated_at,core.admin_decided_at,core.lender_decided_at,
    core.lending_bank_decided_at,core.lending_payout_confirmed_at,comm.updated_at,loan.settled_at) AS display_updated_at`;

export const adminFeedIdentityJoins = `
  JOIN fintrust.borrowers b ON b.user_id=core.borrower_id
  JOIN fintrust.users u ON u.id=b.user_id
  JOIN fintrust.organizations o ON o.id=core.organization_id
  JOIN fintrust.package_versions v ON v.id=core.package_version_id
  LEFT JOIN fintrust.lending_commissions comm ON comm.application_id=core.id
  LEFT JOIN fintrust.lending_loans loan ON loan.application_id=core.id`;

export async function adminAssessmentFeed(db, session, params, {exportWorkbook=false}={}) {
  requireApplicationRole(session,'PLATFORM_ADMIN');
  const filter = parseAssessmentFeed(params);
  const direction = filter.sort === 'newest' ? 'DESC' : 'ASC';
  const operator = filter.sort === 'newest' ? '<' : '>';
  const limit = exportWorkbook ? 5000 : filter.limit;
  const result = await first(db, `
    WITH core AS (
      SELECT scoped.*,EXISTS (SELECT 1 FROM fintrust.lending_evaluation_attempts eva
        JOIN fintrust.lending_application_states fresh ON fresh.application_id=eva.application_id
        WHERE eva.application_id=scoped.id AND ${receiptMatches('eva')}) AS has_receipt
      FROM (${applicationQuery}
        JOIN fintrust.admin_review_scopes scope ON scope.application_id=a.id AND scope.admin_id=$1
        WHERE a.submitted_at IS NOT NULL AND ($4::uuid IS NULL OR a.organization_id=$4)
          AND ($5::timestamptz IS NULL OR a.submitted_at >= $5)
          AND ($6::timestamptz IS NULL OR a.submitted_at < $6)) scoped
    ), filtered AS MATERIALIZED (
      SELECT core.id,core.organization_id,core.submitted_at,
        CASE WHEN core.lending_loan_status='SETTLED' THEN 'SETTLED' ELSE core.status END AS status,
        core.lending_application_id,core.lending_outcome,core.processing_status,core.lending_policy_version,
        core.lending_loan_status,core.amount_vnd,core.term_months,core.lending_fts_total,core.fts_score_at_submission,
        core.has_receipt,${adminFeedIdentityFields},
        to_char(core.submitted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_timestamp
      FROM core ${adminFeedIdentityJoins}
      WHERE ($2='' OR strpos(lower(core.id::text),lower($2))>0 OR strpos(lower(coalesce(b.full_name,u.display_name)),lower($2))>0
          OR strpos(lower(o.name),lower($2))>0 OR strpos(lower(v.name),lower($2))>0)
        AND ($3::text IS NULL OR (CASE WHEN core.lending_loan_status='SETTLED' THEN 'SETTLED' ELSE core.status END)=$3)
        AND ($7::text IS NULL OR core.disbursement_mode=$7)
    ), page AS (
      SELECT * FROM filtered
      WHERE ($8::timestamptz IS NULL OR (submitted_at,id)${operator}($8,$9::uuid))
      ORDER BY submitted_at ${direction},id ${direction} LIMIT $10
    )
    SELECT coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY submitted_at ${direction},id ${direction}) FROM page),'[]') AS items,
      (SELECT count(*)::int FROM filtered) AS total,
      coalesce((SELECT jsonb_object_agg(status,items) FROM
        (SELECT status,count(*)::int AS items FROM filtered GROUP BY status) stats),'{}') AS by_status`,
  [session.userId,filter.q,filter.status,filter.organizationId,filter.from,filter.to,filter.mode,
    exportWorkbook ? null : filter.before,exportWorkbook ? null : filter.id,limit+1]);
  if (exportWorkbook) {
    if (result.items.length>limit) invalid('Thu hẹp bộ lọc để xuất tối đa 5.000 hồ sơ.');
    const rows = [
      ['Mã hồ sơ','Ngày gửi','Cập nhật','Trạng thái','Người vay','Ngân hàng','Gói vay',
        'Phiên bản gói','Số tiền VND','Kỳ hạn tháng','FTS khi gửi','Trạng thái hợp đồng','Phiên bản chính sách'],
      ...result.items.map(assessmentListItem).map(item=>[
        item.id,item.submittedAt,item.updatedAt,item.status,item.borrower.displayName,item.lender.name,item.package.name,
        item.package.version,item.amountVnd,item.termMonths,item.ftsAtSubmission,item.contract.status,item.contract.policyVersion
      ])
    ];
    return {bytes:lendingWorkbook(rows,'FinTrust'),filename:'fintrust-applications.xlsx'};
  }
  const page = result.items.slice(0,filter.limit);
  return {
    items:page.map(assessmentListItem),
    nextCursor:result.items.length>filter.limit ? encodeCursor(page.at(-1),filter.sort) : null,
    summary:{total:result.total,byStatus:result.by_status}
  };
}
