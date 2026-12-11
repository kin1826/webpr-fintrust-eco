import { compareLocally } from './ollama.mjs';
import { randomUUID } from 'node:crypto';
import { fail, audit, first, idempotent, invalid, missing, operatorRoles, state, tenant, transaction, uuid } from './phase04-db.mjs';
import { confirmedFloor, floorTerms, packageTerms } from './lender-floor-v04.mjs';
import {
  confirmLendingPolicy, lendingCatalogFields, lendingCatalogJoins, lendingDraftInput, lendingPolicyDto,
  publishConfirmation, publishSyncedLendingVersion, saveLendingDraft
} from './lending-policy-demo.mjs';

function offer(row) {
  return {
    id: row.package_id, organizationId: row.organization_id, organizationName: row.organization_name,
    packageVersionId: row.id, name: row.name, minAmountVnd: Number(row.min_vnd), maxAmountVnd: Number(row.max_vnd),
    minTermMonths: row.min_months, maxTermMonths: row.max_months, annualInterestPct: Number(row.annual_interest_pct),
    repaymentMethod: row.repayment_method,
    productType: row.product_type ?? null, conditions: row.offer_conditions ?? null, minFhs: row.min_fhs ?? null,
    ...(row.disbursement_mode ? { disbursementMode: row.disbursement_mode } : {})
  };
}
function managed(row) {
  let status = row.status;
  if (row.policy_id && status === 'DRAFT') status = 'PENDING_POLICY_SYNC';
  if (row.disbursement_mode && status === 'WITHDRAWN') status = 'HIDDEN';
  return {
    ...offer(row), versionNumber: row.version_no, status,
    ...(row.disbursement_mode ? { expectations: row.expectations, rules: row.draft_rules, policy: lendingPolicyDto(row) } : {})
  };
}
const from = `FROM fintrust.package_versions v JOIN fintrust.organizations o ON o.id=v.organization_id ${lendingCatalogJoins}`;
const selected = `SELECT v.*,o.name AS organization_name,${lendingCatalogFields} ${from}`;
const visible = `o.status='ACTIVE' AND o.lending_status='ACTIVE' AND v.status='PUBLISHED' AND v.published_at<=statement_timestamp()
  AND (v.expires_at IS NULL OR v.expires_at>statement_timestamp())
  AND (lp.id IS NULL OR ls.status='SYNCED')`;
const within = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const numberFilter = (value, valid) => value === null || (value.trim() && valid(Number(value)));

function draftInput(input, editing = false) {
  const { packageId } = input;
  const terms = packageTerms(input);
  const allowed = ['packageId', ...Object.keys(terms), 'minFhs', 'floorConfirmed', 'suggestionFingerprint',
    'expectations', 'disbursementMode', 'rules'];
  if (((!editing || packageId !== undefined) && packageId !== null && !uuid(packageId))
    || Object.keys(input).some(key => !allowed.includes(key))) {
    invalid('Thông tin phiên bản gói không hợp lệ.');
  }
  const normalizedTerms = floorTerms(input, terms);
  const minFhs = confirmedFloor(input, normalizedTerms);
  const lending = lendingDraftInput(input, normalizedTerms);
  const values = [packageId?.toLowerCase() ?? null, ...Object.values(terms)];
  const persisted = lending || terms.productType !== null || terms.conditions !== null || minFhs !== null
    ? [...values,minFhs] : values.slice(0,8);
  return { values: persisted, lending };
}

const tenantVersion = (db, orgId, id) => first(db, selected+' WHERE v.organization_id=$1 AND v.id=$2', [orgId,id]);

export function createCatalogService(pool) {
  return {
    async publicList(params) {
      const q = params.get('q')?.trim() || '';
      const org = params.get('organizationId');
      const amount = params.get('amountVnd');
      const term = params.get('termMonths');
      const rate = params.get('maxAnnualInterestPct');
      if (q.length > 100 || (org !== null && !uuid(org))
        || !numberFilter(amount, n=>within(n,1,Number.MAX_SAFE_INTEGER))
        || !numberFilter(term, n=>within(n,1,2147483647))
        || !numberFilter(rate, n=>Number.isFinite(n) && n >= 0)) invalid('Bộ lọc gói không hợp lệ.');
      const {rows} = await pool.query(`${selected}
        WHERE ${visible}
        AND ($1='' OR strpos(lower(v.name),lower($1))>0 OR strpos(lower(o.name),lower($1))>0)
        AND ($2::uuid IS NULL OR v.organization_id=$2)
        AND ($3::bigint IS NULL OR $3 BETWEEN v.min_vnd AND v.max_vnd)
        AND ($4::int IS NULL OR $4 BETWEEN v.min_months AND v.max_months)
        AND ($5::numeric IS NULL OR v.annual_interest_pct<=$5)
        ORDER BY v.package_id`, [q,org,...[amount,term,rate].map(value=>value === null ? null : Number(value))]);
      return rows.map(offer);
    },

    async compare(input) {
      const {packageIds} = input;
      if (Object.keys(input).length!==1 || !Array.isArray(packageIds) || packageIds.length<2
        || packageIds.length>3 || !packageIds.every(uuid)
        || new Set(packageIds.map(id=>id.toLowerCase())).size!==packageIds.length) {
        fail(400,'VALIDATION','Chọn 2–3 gói công khai khác nhau.');
      }
      const ids = packageIds.map(id=>id.toLowerCase());
      const {rows} = await pool.query(`${selected} WHERE ${visible} AND v.package_id=ANY($1::uuid[])`,[ids]);
      const found = new Map(rows.map(row=>[row.package_id,offer(row)]));
      if (found.size!==ids.length) missing();
      const packages = ids.map(id=>{
        const {name,annualInterestPct,minAmountVnd,maxAmountVnd,minTermMonths,maxTermMonths}=found.get(id);
        return {id,name,annualInterestPct,minAmountVnd,maxAmountVnd,minTermMonths,maxTermMonths};
      });
      const explanation = await compareLocally(packages.map(({id,...terms})=>{
        const {organizationName,repaymentMethod,productType,conditions}=found.get(id);
        return {...terms,organizationName,repaymentMethod,productType,conditions};
      }));
      if (explanation) return {packages,explanation,source:'AI_PROVIDER'};
      const money = new Intl.NumberFormat('vi-VN');
      const lines = packages.map(item=>{
        const method = found.get(item.id).repaymentMethod;
        const repayment = {EQUAL_PRINCIPAL:'Trả gốc đều, lãi giảm dần',AMORTIZED_FIXED:'Trả góp đều hằng tháng'}[method];
        return `${item.name}: ${item.annualInterestPct}%/năm, hạn mức ${money.format(item.minAmountVnd)}–${money.format(item.maxAmountVnd)} VND, kỳ hạn ${item.minTermMonths}–${item.maxTermMonths} tháng.${repayment ? ' '+repayment+'.' : ''}`;
      });
      const overlap = Math.max(...packages.map(p=>p.minAmountVnd)) <= Math.min(...packages.map(p=>p.maxAmountVnd));
      const note = overlap
        ? 'Để so chi phí, hãy đối chiếu cùng số tiền và kỳ hạn, đồng thời kiểm tra các khoản phí.'
        : 'Các gói không có hạn mức chung. Khoản trả minh họa theo số tiền khác nhau không dùng để so trực tiếp chi phí.';
      return {packages,explanation:[...lines,note].join('\n\n'),source:'RULE_BASED'};
    },

    async publicDetail(id) {
      if (!uuid(id)) missing();
      const row = await first(pool, `${selected} WHERE ${visible} AND v.package_id=$1`, [id]);
      if (!row) missing();
      return offer(row);
    },

    list(session) {
      return transaction(pool, async db => {
        const org = await tenant(db, session, operatorRoles);
        const {rows} = await db.query(`${selected}
          WHERE v.organization_id=$1 ORDER BY v.package_id,v.version_no DESC`, [org.id]);
        return rows.map(managed);
      });
    },

    draft(session, input, key) {
      const { values, lending } = draftInput(input);
      return transaction(pool, async db => {
        const org = await tenant(db, session, operatorRoles, true);
        return idempotent(db, {actor:session.userId,scope:org.id,operation:'package.draft',key,
          input:lending ? [...values,lending] : values}, async () => {
          let packageId = values[0];
          if (packageId) {
            if (!(await first(db,'SELECT id FROM fintrust.packages WHERE id=$1 AND organization_id=$2',[packageId,org.id]))) missing();
          } else {
            packageId = randomUUID();
            await db.query('INSERT INTO fintrust.packages(id,organization_id,code) VALUES($1,$2,$1::uuid::text)',[packageId,org.id]);
          }
          const row = await first(db,`INSERT INTO fintrust.package_versions
            (package_id,organization_id,version_no,name,min_vnd,max_vnd,min_months,max_months,annual_interest_pct,
             repayment_method,product_type,offer_conditions,min_fhs)
            SELECT $1,$2,coalesce(max(version_no),0)+1,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12
            FROM fintrust.package_versions WHERE package_id=$1 RETURNING *`,
          [packageId,org.id,...values.slice(1,8),values[8] ?? null,values[9] ?? null,values[10] ?? null]);
          if (lending) await saveLendingDraft(db,row.id,lending);
          await audit(db,session.userId,org.id,'PACKAGE_DRAFT_CREATED',row.id);
          return managed(await tenantVersion(db,org.id,row.id));
        });
      });
    },

    updateDraft(session,id,input,key) {
      if (!uuid(id)) missing();
      id = id.toLowerCase();
      const { values, lending } = draftInput(input,true);
      return transaction(pool, async db => {
        const org = await tenant(db,session,operatorRoles,true);
        return idempotent(db,{actor:session.userId,scope:id,operation:'package.update-draft',key,
          input:[...values,lending]},async()=>{
          const row = await tenantVersion(db,org.id,id);
          if (!row) missing();
          if (row.status !== 'DRAFT' || row.policy_id) state('Chỉ sửa được bản nháp chưa chốt policy.');
          if (values[0] && values[0] !== row.package_id) invalid('Mã gói của bản nháp đã được xác định.');
          if (row.disbursement_mode && !lending) invalid('Cần giữ cấu hình Lending Demo khi sửa bản nháp.');
          await db.query(`UPDATE fintrust.package_versions SET name=$2,min_vnd=$3,max_vnd=$4,min_months=$5,max_months=$6,
            annual_interest_pct=$7,repayment_method=$8,product_type=$9,offer_conditions=$10,min_fhs=$11 WHERE id=$1`,
          [id,...values.slice(1,8),values[8] ?? null,values[9] ?? null,values[10] ?? null]);
          if (lending) await saveLendingDraft(db,id,lending);
          await audit(db,session.userId,org.id,'PACKAGE_DRAFT_UPDATED',id);
          return managed(await tenantVersion(db,org.id,id));
        });
      });
    },

    policy(session,id) {
      if (!uuid(id)) missing();
      return transaction(pool,async db=>{
        const org = await tenant(db,session,operatorRoles);
        const row = await tenantVersion(db,org.id,id);
        if (!row) missing();
        return lendingPolicyDto(row);
      });
    },

    publish(session,id,key,input = {}) {
      if (!uuid(id)) missing();
      id = id.toLowerCase();
      const acceptedAuto = publishConfirmation(input);
      return transaction(pool, async db => {
        const org = await tenant(db,session,operatorRoles,true);
        const normalized = acceptedAuto === null ? [id] : [id,input.policyVersion,acceptedAuto];
        return idempotent(db,{actor:session.userId,scope:org.id,operation:'package.publish',key,input:normalized},async()=>{
          const row = await tenantVersion(db,org.id,id);
          if (!row) missing();
          if (row.disbursement_mode) {
            if (acceptedAuto === null) invalid('Cần xác nhận phiên bản chính sách.');
            if (row.status === 'PUBLISHED') return managed(row);
            if (row.status !== 'DRAFT') state('Phiên bản không còn là bản nháp.');
            await confirmLendingPolicy(db,row,org,session.userId,acceptedAuto);
            if (row.policy_sync_status === 'SYNCED') await publishSyncedLendingVersion(db,{
              package_id: row.package_id, version_number: row.version_no, package_version_id: row.id, organization_id: org.id
            },session.userId);
            return managed(await tenantVersion(db,org.id,id));
          }
          if (acceptedAuto !== null) invalid('Bản nháp này chưa cấu hình Lending Demo.');
          if (row.status === 'PUBLISHED') return offer({...row,organization_name:org.name});
          if (row.status !== 'DRAFT') state('Phiên bản không còn là bản nháp.');
          const newer = await first(db,`SELECT 1 FROM fintrust.package_versions
            WHERE package_id=$1 AND version_no>$2 AND published_at IS NOT NULL LIMIT 1`,[row.package_id,row.version_no]);
          if (newer) state('Đã có phiên bản mới hơn được công bố.');
          await db.query("UPDATE fintrust.package_versions SET status='SUPERSEDED' WHERE package_id=$1 AND status='PUBLISHED'",[row.package_id]);
          const published = await first(db,`UPDATE fintrust.package_versions
            SET status='PUBLISHED',published_at=statement_timestamp() WHERE id=$1 RETURNING *`,[id]);
          await audit(db,session.userId,org.id,'PACKAGE_VERSION_PUBLISHED',id);
          return offer({...published,organization_name:org.name});
        });
      });
    },

    hide(session,id,key) {
      if (!uuid(id)) missing();
      id = id.toLowerCase();
      return transaction(pool,async db=>{
        const org = await tenant(db,session,operatorRoles,true);
        return idempotent(db,{actor:session.userId,scope:id,operation:'package.hide',key,input:[]},async()=>{
          const row = await tenantVersion(db,org.id,id);
          if (!row) missing();
          if (row.status === 'WITHDRAWN') return managed(row);
          if (row.status !== 'PUBLISHED' && !(row.status === 'DRAFT' && row.policy_id)) state('Phiên bản không còn được công bố.');
          await db.query("UPDATE fintrust.package_versions SET status='WITHDRAWN' WHERE id=$1",[id]);
          await audit(db,session.userId,org.id,'PACKAGE_VERSION_HIDDEN',id);
          return managed(await tenantVersion(db,org.id,id));
        });
      });
    }
  };
}
