import { randomUUID } from 'node:crypto';
import { audit, first, idempotent, invalid, missing, operatorRoles, state, tenant, transaction, uuid } from './phase04-db.mjs';
import { confirmedFloor, packageTerms } from './lender-floor-v04.mjs';

function offer(row) {
  return {
    id: row.package_id, organizationId: row.organization_id, organizationName: row.organization_name,
    packageVersionId: row.id, name: row.name, minAmountVnd: Number(row.min_vnd), maxAmountVnd: Number(row.max_vnd),
    minTermMonths: row.min_months, maxTermMonths: row.max_months, annualInterestPct: Number(row.annual_interest_pct),
    repaymentMethod: row.repayment_method,
    productType: row.product_type ?? null, conditions: row.offer_conditions ?? null, minFhs: row.min_fhs ?? null
  };
}
const managed = row => ({ ...offer(row), versionNumber: row.version_no, status: row.status });
const from = 'FROM fintrust.package_versions v JOIN fintrust.organizations o ON o.id=v.organization_id';
const visible = "o.status='ACTIVE' AND v.status='PUBLISHED' AND v.published_at<=statement_timestamp() AND (v.expires_at IS NULL OR v.expires_at>statement_timestamp())";
const within = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const numberFilter = (value, valid) => value === null || (value.trim() && valid(Number(value)));

function draftInput(input) {
  const { packageId } = input;
  const terms = packageTerms(input);
  const allowed = ['packageId', ...Object.keys(terms), 'minFhs', 'floorConfirmed', 'suggestionFingerprint'];
  if ((packageId !== null && !uuid(packageId)) || Object.keys(input).some(key => !allowed.includes(key))) {
    invalid('Thông tin phiên bản gói không hợp lệ.');
  }
  const minFhs = confirmedFloor(input, terms);
  const values = [packageId?.toLowerCase() ?? null, ...Object.values(terms)];
  if (terms.productType === null && terms.conditions === null && minFhs === null) return values.slice(0, 8);
  return [...values, minFhs];
}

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
      const {rows} = await pool.query(`SELECT v.*,o.name AS organization_name ${from}
        WHERE ${visible}
        AND ($1='' OR strpos(lower(v.name),lower($1))>0 OR strpos(lower(o.name),lower($1))>0)
        AND ($2::uuid IS NULL OR v.organization_id=$2)
        AND ($3::bigint IS NULL OR $3 BETWEEN v.min_vnd AND v.max_vnd)
        AND ($4::int IS NULL OR $4 BETWEEN v.min_months AND v.max_months)
        AND ($5::numeric IS NULL OR v.annual_interest_pct<=$5)
        ORDER BY v.package_id`, [q,org,...[amount,term,rate].map(value=>value === null ? null : Number(value))]);
      return rows.map(offer);
    },

    async publicDetail(id) {
      if (!uuid(id)) missing();
      const row = await first(pool, `SELECT v.*,o.name AS organization_name ${from} WHERE ${visible} AND v.package_id=$1`, [id]);
      if (!row) missing();
      return offer(row);
    },

    list(session) {
      return transaction(pool, async db => {
        const org = await tenant(db, session, operatorRoles);
        const {rows} = await db.query(`SELECT v.*,o.name AS organization_name ${from}
          WHERE v.organization_id=$1 ORDER BY v.package_id,v.version_no DESC`, [org.id]);
        return rows.map(managed);
      });
    },

    draft(session, input, key) {
      const values = draftInput(input);
      return transaction(pool, async db => {
        const org = await tenant(db, session, operatorRoles, true);
        return idempotent(db, {actor:session.userId,scope:org.id,operation:'package.draft',key,input:values}, async () => {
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
          await audit(db,session.userId,org.id,'PACKAGE_DRAFT_CREATED',row.id);
          return managed({...row,organization_name:org.name});
        });
      });
    },

    publish(session,id,key) {
      if (!uuid(id)) missing();
      id = id.toLowerCase();
      return transaction(pool, async db => {
        const org = await tenant(db,session,operatorRoles,true);
        return idempotent(db,{actor:session.userId,scope:org.id,operation:'package.publish',key,input:[id]},async()=>{
          const row = await first(db,'SELECT * FROM fintrust.package_versions WHERE id=$1 AND organization_id=$2',[id,org.id]);
          if (!row) missing();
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
    }
  };
}
