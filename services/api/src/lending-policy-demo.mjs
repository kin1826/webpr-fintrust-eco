import { audit, fail, first, invalid, state, transaction } from './phase04-db.mjs';
import { annualRateBps, maxLendingTermMonths } from './lending-schedule-demo.mjs';

export const lendingPolicyVersion = 'LENDING-DEMO-POLICY-1';
const componentLimits = ['minCashFlow', 'minRepaymentCapacity', 'minSavings', 'minReserve', 'minIncomeStability'];
const requiredLimits = [...componentLimits,'maxActiveOverdueDays','maxLateInstallments','maxMonthlyObligationVnd'];
const overdueLimits = ['maxActiveOverdueDays', 'maxLateInstallments'];

export function lendingDraftInput(input, normalizedTerms) {
  const { disbursementMode, rules } = input;
  if (disbursementMode === undefined && rules === undefined && input.expectations === undefined) return null;
  if (!['AUTO', 'MANUAL'].includes(disbursementMode) || !rules || !requiredLimits.every(name=>Object.hasOwn(rules,name))
    || Object.keys(rules).some(name=>name!=='maxProjectedDtiBps' && name!=='exceptionLimits' && !requiredLimits.includes(name))) {
    invalid('Cần chế độ giải ngân và cấu hình quy tắc của gói.');
  }
  if (normalizedTerms.maxTermMonths > maxLendingTermMonths || annualRateBps(normalizedTerms.annualInterestPct) === null
    || normalizedTerms.minAmountVnd < normalizedTerms.maxTermMonths) {
    invalid('Gói mô phỏng hỗ trợ tối đa 120 tháng và lãi suất năm 0–100% với tối đa hai chữ số thập phân.');
  }
  const entries = [...componentLimits.map(name => [name, 100]), ...overdueLimits.map(name => [name, 0xffffffff])];
  const normalizedRules = {};
  for (const [name, limit] of entries) {
    const value = rules[name];
    if (value !== null && (!Number.isSafeInteger(value) || value < 0 || value > limit)) {
      invalid('Cấu hình ngưỡng đánh giá không hợp lệ.');
    }
    normalizedRules[name] = value;
  }
  const maximum = rules.maxMonthlyObligationVnd;
  if (!Number.isSafeInteger(maximum) || maximum < 0) invalid('Cần giới hạn nghĩa vụ theo VND mỗi tháng.');
  normalizedRules.maxMonthlyObligationVnd = maximum;
  if (Object.hasOwn(rules,'maxProjectedDtiBps')) {
    const limit=rules.maxProjectedDtiBps;
    if (limit!==null && (!Number.isInteger(limit) || limit<0 || limit>10_000)) {
      invalid('Ngưỡng DTI dự kiến phải nằm trong 0–100%, tối đa hai chữ số thập phân.');
    }
    normalizedRules.maxProjectedDtiBps=limit;
  }
  if (Object.hasOwn(rules,'exceptionLimits')) {
    const caps={FTS_FLOOR:100,PROJECTED_DTI:10000,PROJECTED_OBLIGATION:Number.MAX_SAFE_INTEGER,LATE_HISTORY:0xffffffff};
    const limits=rules.exceptionLimits;
    if (!limits || typeof limits!=='object' || Array.isArray(limits)
      || Object.entries(limits).some(([code,value])=>!Object.hasOwn(caps,code) || !Number.isSafeInteger(value)
        || value<0 || value>caps[code])) invalid('Giới hạn ngoại lệ không hợp lệ.');
    normalizedRules.exceptionLimits=limits;
  }
  return { expectations: normalizedTerms.expectations ?? null, disbursementMode, rules: normalizedRules };
}

export function saveLendingDraft(db, versionId, draft) {
  return db.query(`INSERT INTO fintrust.lending_package_drafts(package_version_id,expectations,disbursement_mode,rules)
    VALUES($1,$2,$3,$4) ON CONFLICT (package_version_id) DO UPDATE
      SET expectations=excluded.expectations,disbursement_mode=excluded.disbursement_mode,rules=excluded.rules`,
  [versionId, draft.expectations, draft.disbursementMode, draft.rules]);
}

export const lendingCatalogJoins = `
  LEFT JOIN fintrust.lending_package_drafts ld ON ld.package_version_id=v.id
  LEFT JOIN fintrust.lending_policies lp ON lp.package_version_id=v.id
  LEFT JOIN fintrust.lending_policy_sync ls ON ls.policy_id=lp.id`;

export const lendingCatalogFields = `
  ld.expectations,ld.disbursement_mode,ld.rules AS draft_rules,
  lp.id AS policy_id,lp.document_version,lp.confirmed_by,lp.confirmed_at,lp.automatic_delegation_accepted,
  ls.status AS policy_sync_status`;

export function lendingPolicyDto(row) {
  if (!row.policy_id) return null;
  return {
    id: row.policy_id, packageVersionId: row.id, version: row.version_no, policyVersion: row.document_version,
    minFts: row.min_fts, rules: row.draft_rules, disbursementMode: row.disbursement_mode,
    syncStatus: row.policy_sync_status, confirmedBy: row.confirmed_by, confirmedAt: row.confirmed_at.toISOString(),
    automaticDelegationAccepted: row.automatic_delegation_accepted
  };
}

export function publishConfirmation(input) {
  if (!Object.keys(input).length) return null;
  if (input.policyVersion !== lendingPolicyVersion) {
    fail(409, 'CONSENT_POLICY_STALE', 'Chính sách đã thay đổi. Hãy mở lại để xác nhận.');
  }
  if (Object.keys(input).length !== 3 || input.policyAccepted !== true || typeof input.automaticDelegationAccepted !== 'boolean') {
    invalid('Cần xác nhận chính sách và quyền giải ngân tự động.');
  }
  return input.automaticDelegationAccepted;
}

export async function confirmLendingPolicy(db, row, org, userId, acceptedAuto) {
  if (row.min_fts == null || acceptedAuto !== (row.disbursement_mode === 'AUTO')) {
    invalid('Cần điểm sàn đã xác nhận và lựa chọn ủy quyền phù hợp với chế độ giải ngân.');
  }
  if (row.policy_id) return;
  if (row.status !== 'DRAFT') state('Phiên bản không còn là bản nháp.');
  const policy = await first(db, `INSERT INTO fintrust.lending_policies
    (package_version_id,package_id,organization_id,version_number,document_version,disbursement_mode,expectations,rules,
     min_fts,automatic_delegation_accepted,confirmed_by,confirmed_member_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
  [row.id,row.package_id,org.id,row.version_no,lendingPolicyVersion,row.disbursement_mode,row.expectations,
    row.draft_rules,row.min_fts,acceptedAuto,userId,org.memberId]);
  await db.query('INSERT INTO fintrust.lending_policy_sync(policy_id) VALUES($1)', [policy.id]);
  await audit(db,userId,org.id,'LENDING_POLICY_CONFIRMED',policy.id);
}

export async function processLendingPolicySync(pool, adapter, {policyId = null, keepLocalLineage = null} = {}) {
  const job = await transaction(pool, db => first(db, `WITH next_job AS (
      SELECT s.policy_id,CASE WHEN p.rules->>'maxProjectedDtiBps' IS NULL THEN $1::text ELSE $2::text END AS target
      FROM fintrust.lending_policy_sync s
      JOIN fintrust.lending_policies p ON p.id=s.policy_id
      JOIN fintrust.package_versions v ON v.id=p.package_version_id
      JOIN fintrust.organizations o ON o.id=p.organization_id
      LEFT JOIN LATERAL (
        SELECT previous_sync.deployment_ref
        FROM fintrust.package_versions previous_version
        JOIN fintrust.lending_policies previous_policy ON previous_policy.package_version_id=previous_version.id
        JOIN fintrust.lending_policy_sync previous_sync ON previous_sync.policy_id=previous_policy.id
        WHERE previous_version.package_id=v.package_id AND previous_version.version_no<v.version_no
          AND previous_version.published_at IS NOT NULL
        ORDER BY previous_version.version_no DESC LIMIT 1
      ) previous ON $4::boolean IS NOT NULL
      WHERE s.status<>'SYNCED' AND v.status='DRAFT' AND o.status='ACTIVE' AND s.available_at<=clock_timestamp()
        AND ($3::uuid IS NULL OR s.policy_id=$3)
        -- Choose local for a new package and keep the deployment family of a published predecessor.
        AND (s.deployment_ref IS NOT NULL OR $4::boolean IS NULL
          OR coalesce(previous.deployment_ref LIKE 'soroban-local:%',true)=$4::boolean)
        AND (s.lease_expires_at IS NULL OR s.lease_expires_at<=clock_timestamp())
        AND (p.rules->>'maxProjectedDtiBps' IS NULL OR $2::text IS NOT NULL)
        AND (s.deployment_ref IS NULL OR s.deployment_ref=
          CASE WHEN p.rules->>'maxProjectedDtiBps' IS NULL THEN $1::text ELSE $2::text END)
      ORDER BY s.available_at,s.policy_id FOR UPDATE OF s SKIP LOCKED LIMIT 1
    )
    UPDATE fintrust.lending_policy_sync s
      SET deployment_ref=n.target,lease_token=gen_random_uuid(),lease_expires_at=clock_timestamp()+interval '1 minute',attempts=attempts+1
     FROM next_job n,fintrust.lending_policies p,fintrust.package_versions v
    WHERE s.policy_id=n.policy_id AND p.id=s.policy_id AND v.id=p.package_version_id
    RETURNING p.*,s.lease_token,s.attempts,v.min_vnd,v.max_vnd,v.min_months,v.max_months`,
    [adapter.deploymentRef,adapter.dtiDeploymentRef ?? null,policyId,keepLocalLineage]));
  if (!job) return false;
  try {
    // The adapter confirms the exact immutable value by readback on the pinned deployment.
    await adapter.confirmPolicy(job);
  } catch {
    await pool.query(`UPDATE fintrust.lending_policy_sync
      SET status='RETRY', last_error='POLICY_SYNC_RETRY', lease_token=NULL,lease_expires_at=NULL,
        available_at=clock_timestamp()+make_interval(secs=>least(300,attempts*5))
      WHERE policy_id=$1 AND lease_token=$2`, [job.id,job.lease_token]);
    return true;
  }
  await transaction(pool, async db => {
    const org = await first(db, 'SELECT status FROM fintrust.organizations WHERE id=$1 FOR UPDATE', [job.organization_id]);
    const sync = await first(db, `UPDATE fintrust.lending_policy_sync
      SET status='SYNCED',confirmed_at=clock_timestamp(),lease_token=NULL,lease_expires_at=NULL,last_error=NULL
      WHERE policy_id=$1 AND lease_token=$2 AND lease_expires_at>clock_timestamp() RETURNING policy_id`,
    [job.id,job.lease_token]);
    if (!sync) return;
    const version = await first(db, 'SELECT status FROM fintrust.package_versions WHERE id=$1 FOR UPDATE',
      [job.package_version_id]);
    if (version?.status !== 'DRAFT') return;
    if (org?.status !== 'ACTIVE') {
      // Active organizations can request publication again once restored.
      return;
    }
    await publishSyncedLendingVersion(db, job, job.confirmed_by);
  });
  return true;
}

export async function publishSyncedLendingVersion(db, policy, actor) {
  const newer = await first(db, `SELECT 1 FROM fintrust.package_versions
    WHERE package_id=$1 AND version_no>$2 AND published_at IS NOT NULL LIMIT 1`, [policy.package_id,policy.version_number]);
  if (newer) {
    await db.query("UPDATE fintrust.package_versions SET status='WITHDRAWN' WHERE id=$1 AND status='DRAFT'",
      [policy.package_version_id]);
    return;
  }
  await db.query("UPDATE fintrust.package_versions SET status='SUPERSEDED' WHERE package_id=$1 AND status='PUBLISHED'",
    [policy.package_id]);
  await db.query(`UPDATE fintrust.package_versions SET status='PUBLISHED',published_at=clock_timestamp()
    WHERE id=$1 AND status='DRAFT'`, [policy.package_version_id]);
  await audit(db,actor,policy.organization_id,'PACKAGE_VERSION_PUBLISHED',policy.package_version_id);
}
