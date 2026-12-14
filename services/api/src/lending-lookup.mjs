import { audit, fail, first, idempotent, invalid, missing, state, transaction, uuid } from './phase04-db.mjs';
import { notifyLendingEvent } from './application-inbox-v02.mjs';
import { currentScoreModel } from './score-engine-fts.mjs';

export const lookupScopes = ['INCOME','EXPENSES','SAVINGS','RESERVE','DEBT','PAYMENT_HISTORY'];
const observationKeys = ['income','expenses','savings','reserve','debt','paymentHistory'];
const scopeToKey = Object.fromEntries(lookupScopes.map((scope,index)=>[scope,observationKeys[index]]));
export const pendingLookup = status => ['AWAITING_CONSENT','QUEUED'].includes(status);
const lookupPurpose = 'Bổ sung và xác minh dữ liệu tài chính cho hồ sơ vay.';

const eligibleBankRows = `SELECT id,name,source_key,supports_lookup,rank FROM (
  SELECT o.id,o.name,o.code AS source_key,coalesce(s.supports_lookup,false) AS supports_lookup,0 AS rank
  FROM fintrust.lending_loans loan JOIN fintrust.organizations o ON o.id=loan.organization_id AND o.status='ACTIVE'
  LEFT JOIN fintrust.lending_lookup_sandbox_sources s ON s.source_key=o.code
  WHERE loan.borrower_id=$1 AND loan.status='ACTIVE'
  UNION
  SELECT o.id,o.name,o.code,coalesce(source.supports_lookup,false),1
  FROM fintrust.applications a JOIN fintrust.lending_application_states flow ON flow.application_id=a.id
  JOIN fintrust.organizations o ON o.id=a.organization_id AND o.status='ACTIVE'
  LEFT JOIN fintrust.lending_lookup_sandbox_sources source ON source.source_key=o.code
  WHERE a.borrower_id=$1 AND flow.closed_at IS NULL AND ($2::uuid IS NULL OR a.id=$2)
) banks ORDER BY rank,supports_lookup DESC,id`;

async function eligibleBank(db, borrowerId, bankId, applicationId=null) {
  const { rows } = await db.query(eligibleBankRows,[borrowerId,applicationId]);
  return bankId ? rows.find(row=>row.id===bankId) : rows[0];
}

function requireRole(session, role) {
  if (session.role!==role) fail(403,'FORBIDDEN','Tài khoản không có quyền tra cứu hoặc cấp quyền này.');
}

const selectLookup = `SELECT l.*,u.display_name AS borrower_name,
  coalesce((SELECT jsonb_agg(jsonb_build_object('round',r.round,'fts',r.fts,'outcome',r.outcome,
    'snapshotRevision',r.borrower_revision,'proofTxHash',r.proof_tx_hash,'proofNetwork',p.network) ORDER BY r.round)
    FROM fintrust.lending_lookup_rounds r
    LEFT JOIN fintrust.blockchain_proofs p ON (p.application_id,p.lookup_round)=(r.application_id,r.round)
      AND p.status='CONFIRMED'
    WHERE r.lookup_request_id=l.id),'[]'::jsonb) AS rounds,
  coalesce((SELECT jsonb_agg(jsonb_build_object('status',replace(e.action,'LENDING_LOOKUP_',''),
    'occurredAt',e.created_at,'reason',CASE WHEN e.action='LENDING_LOOKUP_'||l.status THEN l.reason END,
    'actorId',e.actor_user_id) ORDER BY e.created_at,e.id)
    FROM fintrust.audit_events e WHERE e.target_id=l.id AND starts_with(e.action,'LENDING_LOOKUP_')),'[]'::jsonb) AS history
  FROM fintrust.lending_lookup_requests l JOIN fintrust.users u ON u.id=l.borrower_id`;

function dto(row) {
  const pastDeadline = +row.expires_at<=Date.now();
  const expired = pendingLookup(row.status) && pastDeadline;
  return {
    id:row.id,applicationId:row.application_id,borrowerId:row.borrower_id,borrowerName:row.borrower_name,
    bankId:row.bank_id,bankName:row.bank_name,mode:row.mode,status:expired?'EXPIRED':row.status,
    scopes:row.scopes,purpose:row.purpose,createdAt:row.created_at,expiresAt:row.expires_at,
    consentStatus:expired || (pastDeadline && row.consent_status==='GRANTED')?'EXPIRED':row.consent_status,reason:expired?'Đã hết thời hạn tra cứu.':row.reason,
    addedFields:row.added_fields,rounds:row.rounds,data:row.observations,history:row.history
  };
}

async function newRequest(db, { applicationId=null, borrowerId, bank, scopes, purpose, actor=null }) {
  const pinned = applicationId ? await first(db,`SELECT f.model_version
    FROM fintrust.lending_application_states a JOIN fintrust.lending_financial_states f
      ON (f.borrower_id,f.revision)=(a.borrower_id,a.borrower_revision)
    WHERE a.application_id=$1`,[applicationId]) : null;
  const dataModel = pinned?.model_version ?? currentScoreModel;
  const status=bank ? (bank.supports_lookup?'AWAITING_CONSENT':'UNSUPPORTED') : 'NO_ELIGIBLE_BANK';
  const reason=bank
    ? (bank.supports_lookup?null:'Ngân hàng nguồn chưa hỗ trợ tra cứu.')
    : 'Khách hàng chưa có khoản vay hiệu lực tại ngân hàng nguồn đủ điều kiện.';
  const insert=await first(db,`INSERT INTO fintrust.lending_lookup_requests
    (application_id,borrower_id,bank_id,bank_name,mode,status,consent_status,scopes,purpose,requested_by,resolved_at,reason,data_model_version)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CASE WHEN $7='NOT_REQUIRED' THEN clock_timestamp() END,$11,$12)
    RETURNING id`,
  [applicationId,borrowerId,bank?.id??null,bank?.name??null,applicationId?'AUTOMATIC':'MANUAL',status,
    pendingLookup(status)?'PENDING':'NOT_REQUIRED',scopes,purpose,actor,reason,dataModel]);
  await audit(db,actor,null,'LENDING_LOOKUP_REQUEST_CREATED',insert.id);
  if (applicationId && status==='AWAITING_CONSENT') {
    await notifyLendingEvent(db,applicationId,'LOOKUP_CONSENT_REQUIRED',['BORROWER']);
  }
  return insert.id;
}

export async function createAutomaticLookup(db,applicationId,borrowerId,request,rules) {
  const scores=request.snapshot.component_scores;
  const required=new Set();
  if (rules.maxProjectedDtiBps!=null && (!request.verified_income_six_month_total_vnd
    || request.verified_income_six_month_total_vnd==='0')) required.add('INCOME');
  const components=[
    ['cash_flow','minCashFlow',['INCOME','EXPENSES','DEBT']],
    ['debt_capacity','minRepaymentCapacity',['INCOME','DEBT']],
    ['savings','minSavings',['INCOME','EXPENSES','DEBT']],
    ['reserve','minReserve',['RESERVE','EXPENSES']],
    ['income_stability','minIncomeStability',['INCOME']]
  ];
  for (const [score,rule,scopes] of components) {
    if (rules[rule]!=null && scores[score]==null) for (const scope of scopes) required.add(scope);
  }
  if (!required.size) return null;
  return newRequest(db,{ applicationId,borrowerId,bank:await eligibleBank(db,borrowerId,null,applicationId),
    scopes:lookupScopes.filter(scope=>required.has(scope)),purpose:lookupPurpose,actor:borrowerId });
}

export function createLendingLookup(pool) {
  return {
    async adminList(session, query, applicationId=null) {
      requireRole(session,'PLATFORM_ADMIN');
      if (applicationId!==null && !uuid(applicationId)) missing();
      const {rows}=await pool.query(selectLookup+`
        WHERE ($1::uuid IS NULL OR (l.application_id=$1 AND EXISTS (
          SELECT 1 FROM fintrust.admin_review_scopes access
          WHERE access.application_id=$1 AND access.admin_id=$3)))
          AND ($2='' OR strpos(lower(concat_ws(' ',u.display_name,l.application_id,l.id,l.bank_name,l.borrower_id)),$2)>0
            OR EXISTS (SELECT 1 FROM fintrust.lending_loans loan WHERE loan.borrower_id=l.borrower_id
              AND strpos(loan.id::text,$2)>0))
        ORDER BY l.created_at DESC,l.id LIMIT 100`,
      [applicationId,(query??'').trim().toLowerCase().slice(0,160),session.userId]);
      return rows.map(dto);
    },

    async adminSources(session, query) {
      requireRole(session,'PLATFORM_ADMIN');
      const {rows}=await pool.query(`SELECT u.id,u.display_name FROM fintrust.users u
        WHERE u.status='ACTIVE' AND (
          EXISTS (SELECT 1 FROM fintrust.lending_loans loan WHERE loan.borrower_id=u.id AND loan.status='ACTIVE'
            AND ($1='' OR strpos(lower(concat_ws(' ',u.display_name,u.id,loan.id,loan.application_id)),$1)>0))
          OR EXISTS (SELECT 1 FROM fintrust.lending_application_states app
            JOIN fintrust.admin_review_scopes scope ON scope.application_id=app.application_id AND scope.admin_id=$2
            WHERE app.borrower_id=u.id AND app.closed_at IS NULL
              AND ($1='' OR strpos(lower(concat_ws(' ',u.display_name,u.id,app.application_id)),$1)>0))
        ) ORDER BY u.display_name,u.id LIMIT 40`,[(query??'').trim().toLowerCase().slice(0,160),session.userId]);
      return Promise.all(rows.map(async row=>{
        const {rows:banks}=await pool.query(eligibleBankRows,[row.id,null]);
        return {borrowerId:row.id,borrowerName:row.display_name,
          banks:banks.map(bank=>({id:bank.id,name:bank.name,supportsLookup:bank.supports_lookup}))};
      }));
    },

    adminCreate(session,input,key) {
      requireRole(session,'PLATFORM_ADMIN');
      const { borrowerId,bankId,purpose,scopes }=input??{};
      if (!uuid(borrowerId) || !uuid(bankId) || typeof purpose!=='string' || !purpose.trim() || purpose.length>300
        || !Array.isArray(scopes) || !scopes.length || scopes.length>lookupScopes.length
        || new Set(scopes).size!==scopes.length || scopes.some(scope=>!lookupScopes.includes(scope))) {
        invalid('Chọn khách hàng, ngân hàng, mục đích và nhóm dữ liệu tra cứu hợp lệ.');
      }
      const create=async db=>{
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`lookup-manual:${borrowerId}:${bankId}`]);
        if (!await first(db,`SELECT 1 FROM fintrust.lending_loans
          WHERE borrower_id=$1 AND organization_id=$2 AND status='ACTIVE'
          UNION ALL
          SELECT 1 FROM fintrust.lending_application_states app JOIN fintrust.lending_policies policy ON policy.id=app.policy_id
          JOIN fintrust.admin_review_scopes access ON access.application_id=app.application_id AND access.admin_id=$3
          WHERE app.borrower_id=$1 AND policy.organization_id=$2 AND app.closed_at IS NULL LIMIT 1`,
        [borrowerId,bankId,session.userId])) missing();
        const bank=await eligibleBank(db,borrowerId,bankId);
        if (!bank) missing();
        const duplicate=await first(db,`SELECT id FROM fintrust.lending_lookup_requests
          WHERE borrower_id=$1 AND bank_id=$2 AND mode='MANUAL' AND purpose=$3 AND scopes @> $4 AND scopes <@ $4
            AND status IN ('AWAITING_CONSENT','QUEUED') AND expires_at>clock_timestamp() LIMIT 1`,
        [borrowerId,bankId,purpose.trim(),scopes]);
        const id=duplicate?.id??await newRequest(db,{borrowerId,bank,purpose:purpose.trim(),scopes,actor:session.userId});
        return {id};
      };
      return transaction(pool,async db=>{
        const result=key===undefined ? await create(db) : await idempotent(db,
          {actor:session.userId,scope:borrowerId,operation:'lending.lookup.create',key,
            input:{bankId,purpose:purpose.trim(),scopes:[...scopes].sort()}},()=>create(db));
        return dto(await first(db,selectLookup+' WHERE l.id=$1',[result.id]));
      });
    },

    async borrowerList(session) {
      requireRole(session,'BORROWER');
      const {rows}=await pool.query(selectLookup+' WHERE l.borrower_id=$1 ORDER BY l.created_at DESC,l.id LIMIT 100',[session.userId]);
      return rows.map(dto);
    },

    consent(session,id,input) {
      requireRole(session,'BORROWER');
      if (!uuid(id)) missing();
      const decision=input?.decision;
      if (!['GRANT','DENY','REVOKE'].includes(decision)) invalid('Chọn đồng ý, từ chối hoặc thu hồi quyền.');
      return transaction(pool,async db=>{
        const row=await first(db,`SELECT * FROM fintrust.lending_lookup_requests
          WHERE id=$1 AND borrower_id=$2 FOR UPDATE`,[id,session.userId]);
        if (!row) missing();
        const consent={GRANT:'GRANTED',DENY:'DENIED',REVOKE:'REVOKED'}[decision];
        if (row.consent_status===consent) return dto(await first(db,selectLookup+' WHERE l.id=$1',[id]));
        if (+row.expires_at<=Date.now()) state('Yêu cầu tra cứu đã hết hạn.');
        if ((decision==='REVOKE' && row.consent_status!=='GRANTED')
          || (decision!=='REVOKE' && row.status!=='AWAITING_CONSENT')) {
          state('Trạng thái yêu cầu không cho phép thao tác này.');
        }
        const consumed=Boolean(row.consumed_at);
        const status=consumed?row.status:decision==='GRANT'?'QUEUED':consent;
        const reason=consumed?row.reason:decision==='DENY'?'Khách hàng từ chối chia sẻ.'
          :decision==='REVOKE'?'Khách hàng đã thu hồi quyền chia sẻ.':null;
        await db.query(`UPDATE fintrust.lending_lookup_requests SET status=$2,consent_status=$3,
          consent_at=CASE WHEN $3='GRANTED' THEN clock_timestamp() ELSE consent_at END,
          resolved_at=CASE WHEN $2 IN ('DENIED','REVOKED') THEN clock_timestamp() ELSE resolved_at END,
          reason=$4,observations=CASE WHEN $2='REVOKED' THEN NULL ELSE observations END,
          added_fields=CASE WHEN $2='REVOKED' THEN '{}'::text[] ELSE added_fields END WHERE id=$1`,
        [id,status,consent,reason]);
        await audit(db,session.userId,null,'LENDING_LOOKUP_CONSENT_'+consent,id);
        if (decision==='REVOKE' && !row.grant_source_id) {
          const dependents=await db.query(`UPDATE fintrust.lending_lookup_requests SET consent_status='REVOKED',
            status=CASE WHEN consumed_at IS NULL THEN 'REVOKED' ELSE status END,
            observations=CASE WHEN consumed_at IS NULL THEN NULL ELSE observations END,
            added_fields=CASE WHEN consumed_at IS NULL THEN '{}'::text[] ELSE added_fields END,
            reason=CASE WHEN consumed_at IS NULL THEN 'Khách hàng đã thu hồi quyền chia sẻ nguồn.' ELSE reason END,
            resolved_at=CASE WHEN consumed_at IS NULL THEN clock_timestamp() ELSE resolved_at END
            WHERE grant_source_id=$1 AND consent_status='GRANTED' RETURNING id`,[id]);
          for (const dependent of dependents.rows) await audit(db,session.userId,null,'LENDING_LOOKUP_CONSENT_REVOKED',dependent.id);
        }
        return dto(await first(db,selectLookup+' WHERE l.id=$1',[id]));
      });
    }
  };
}

export async function processLendingLookup(pool) {
  return transaction(pool,async db=>{
    const row=await first(db,`SELECT * FROM fintrust.lending_lookup_requests
      WHERE status='QUEUED' OR (status='AWAITING_CONSENT' AND expires_at<=clock_timestamp())
      ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1`);
    if (!row) return false;
    let status;
    let reason;
    let observations=null;
    let consent=row.consent_status;
    if (+row.expires_at<=Date.now()) {
      status=consent='EXPIRED'; reason='Đã hết thời hạn tra cứu.';
    } else {
      const bank=await eligibleBank(db,row.borrower_id,row.bank_id,row.application_id);
      const grant=row.grant_source_id ? await first(db,`SELECT consent_status,expires_at FROM fintrust.lending_lookup_requests
        WHERE id=$1 AND borrower_id=$2 AND bank_id=$3 AND purpose=$4 AND scopes @> $5::text[]
          AND data_model_version=$6`,[row.grant_source_id,row.borrower_id,row.bank_id,row.purpose,row.scopes,row.data_model_version]) : null;
      if (row.grant_source_id && (!grant || grant.consent_status!=='GRANTED' || +grant.expires_at<=Date.now())) {
        status=consent='REVOKED'; reason='Quyền chia sẻ nguồn đã hết hiệu lực.';
      } else if (consent!=='GRANTED') {
        status='FAILED'; reason='Yêu cầu chưa có quyền chia sẻ hợp lệ.';
      } else if (!bank) {
        status='NO_ELIGIBLE_BANK'; reason='Quan hệ với ngân hàng nguồn đã kết thúc.';
      } else if (!bank.supports_lookup) {
        status='UNSUPPORTED'; reason='Ngân hàng nguồn chưa hỗ trợ tra cứu.';
      } else {
        const result=await first(db,`SELECT CASE WHEN $3=$4 THEN r.observation_v2 ELSE r.observation END AS observation
          FROM fintrust.lending_lookup_sandbox_observations r
          JOIN fintrust.users u ON u.fixture_key=r.borrower_fixture_key WHERE u.id=$1 AND r.source_key=$2`,
        [row.borrower_id,bank.source_key,row.data_model_version,currentScoreModel]);
        const allowed=row.scopes.filter(scope=>result?.observation?.[scopeToKey[scope]]!=null);
        observations=Object.fromEntries(allowed.map(scope=>[scopeToKey[scope],result.observation[scopeToKey[scope]]]));
        status=allowed.length?'COMPLETED':'NO_DATA';
        reason=allowed.length?null:'Ngân hàng nguồn không có dữ liệu bổ sung cho nhóm yêu cầu.';
      }
    }
    const fields=Object.keys(observations??{});
    await db.query(`UPDATE fintrust.lending_lookup_requests SET status=$2,consent_status=$3,reason=$4,
      observations=$5,added_fields=$6,resolved_at=clock_timestamp(),
      consumed_at=CASE WHEN mode='MANUAL' AND $2='COMPLETED' THEN clock_timestamp() END WHERE id=$1`,
    [row.id,status,consent,reason,status==='COMPLETED'?observations:null,fields]);
    await audit(db,null,null,'LENDING_LOOKUP_'+status,row.id);
    return true;
  });
}
