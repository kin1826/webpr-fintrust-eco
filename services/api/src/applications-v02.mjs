import { buildAdminAssessmentDetail } from './admin-assessment-detail.mjs';
import { saveLoanProfile, validateLoanProfile } from './loan-profile.mjs';
import { audit, fail, first, idempotent, invalid, missing, state, transaction, uuid } from './phase04-db.mjs';
import { applicationDto, applicationQuery, hasAdminScope, lenderActor, requireApplicationRole, reviewAccess } from './application-access-v02.mjs';
import { expireLendingTerms, lendingReceipt } from './lending-lifecycle.mjs';
import { currentPdf, issuePdf, notifyReport, requirePdfView } from './application-reports-v02.mjs';

import { payoutReceipt } from './disbursements-v02.mjs';
import { blockchainProofDto, enqueueProof } from './blockchain-proof-v03.mjs';
import { activeScoreSnapshot, storedScore } from './score-v04.mjs';
import { latestFinancialState, pinLendingFinancialState } from './lending-financial-demo.mjs';
import { scheduledPayments } from './lending-schedule-demo.mjs';
import { analysisNotice } from './lending-review-dto.mjs';
import { issueLendingPdf, notifyLendingReport } from './lending-review-worker.mjs';
import { authorizeLendingBank } from './lending-terms.mjs';
import { notifyLendingEvent } from './application-inbox-v02.mjs';
import { AuthApiError } from './auth-v02.mjs';

const precondition = message => fail(422,'PRECONDITION_FAILED',message);
const order = ' ORDER BY a.submitted_at DESC NULLS LAST,a.id';
const fhsReady = row => row?.readiness === 'READY' && row.score !== null && (row.is_fixture || row.active);
const inProgress = () => fail(409,'APPLICATION_IN_PROGRESS','Bạn đang có gói vay cần xử lý, vui lòng đợi');

async function checkGate(db,actor,includeLegacy) {
  if (await first(db,`SELECT 1 FROM fintrust.lending_application_states
    WHERE borrower_id=$1 AND closed_at IS NULL LIMIT 1`,[actor])) inProgress();
  if (includeLegacy && await first(db,`SELECT 1 FROM (${applicationQuery}) current
    WHERE borrower_id=$1 AND lending_application_id IS NULL AND status IN
      ('ANALYZING','WAITING_FINTRUST_ADMIN','PENDING_BANK_CONFIRMATION','AWAITING_TERMS_ACCEPTANCE',
       'PAYOUT_PENDING','PAYOUT_UNKNOWN','PAYOUT_FAILED') LIMIT 1`,[actor])) inProgress();
}

function submitInput(input) {
  const {packageVersionId,amountVnd,termMonths,payoutAccountId,consentPolicyVersion} = input;
  if ((Object.keys(input).filter(key=>key!=='loanProfile').length !== (consentPolicyVersion === undefined ? 4 : 5))
    || (consentPolicyVersion !== undefined && consentPolicyVersion !== 'DEMO-1') || !uuid(packageVersionId) || !uuid(payoutAccountId)
    || !Number.isSafeInteger(amountVnd) || amountVnd<1 || !Number.isInteger(termMonths)
    || termMonths<1 || termMonths>2147483647) invalid('Thông tin hồ sơ vay không hợp lệ.');
  return [packageVersionId.toLowerCase(),amountVnd,termMonths,payoutAccountId.toLowerCase(), ...(consentPolicyVersion ? [consentPolicyVersion] : [])];
}

async function borrowerEligibility(db,userId,offer,accountId,consentPolicyVersion) {
  const orgId = offer.organization_id;
  const borrower = await first(db,'SELECT identity_status FROM fintrust.borrowers WHERE user_id=$1 FOR UPDATE',[userId]);
  const account = await first(db,'SELECT linked,demo_account_ref FROM fintrust.bank_accounts WHERE borrower_id=$1 AND id=$2 FOR SHARE',[userId,accountId]);
  if (!borrower || !account) missing();
  if (borrower.identity_status !== 'VERIFIED' || !account.linked) precondition('Cần CCCD đã xác minh và tài khoản nhận đã liên kết.');
  let fhs;
  let snapshot;
  if (offer.min_fhs != null || account.demo_account_ref) {
    snapshot = await activeScoreSnapshot(db,userId);
    if (snapshot?.account_id !== accountId) precondition('Cần tài khoản nhận có liên kết và consent ngân hàng còn hiệu lực.');
    fhs = await storedScore(db,userId,snapshot.id);
    if (fhs?.readiness !== 'READY' || fhs.score == null) {
      precondition('Cần tính điểm FHS từ dữ liệu hiện tại trước khi nộp.');
    }
  } else {
    fhs = await first(db,`SELECT f.id,f.readiness,f.score,f.is_fixture,m.active
      FROM fintrust.fhs_assessments f JOIN fintrust.fhs_models m ON m.version=f.model_version
      WHERE f.borrower_id=$1 AND f.engine_source IS NULL ORDER BY f.assessed_at DESC,f.id DESC LIMIT 1`,[userId]);
    if (!fhsReady(fhs)) precondition('Chưa có kết quả FHS đủ điều kiện để nộp.');
  }
  if (consentPolicyVersion) {
    await db.query(`INSERT INTO fintrust.consents
      (borrower_id,recipient_org_id,purpose,scopes,policy_version,granted_at,expires_at)
      SELECT $1,x.org_id,x.purpose,ARRAY['fhs','eligibility'],$3,statement_timestamp(),
             statement_timestamp()+interval '30 days'
      FROM (VALUES (NULL::uuid,'ASSESSMENT'),($2::uuid,'LENDER_SHARE')) x(org_id,purpose)
      WHERE NOT EXISTS (SELECT 1 FROM fintrust.consents c WHERE c.borrower_id=$1
        AND c.purpose=x.purpose AND c.recipient_org_id IS NOT DISTINCT FROM x.org_id
        AND c.policy_version=$3 AND c.revoked_at IS NULL
        AND c.granted_at<=statement_timestamp() AND c.expires_at>statement_timestamp())`,
      [userId,orgId,consentPolicyVersion]);
  }
  const {rows} = await db.query(`SELECT DISTINCT ON (purpose) id,purpose
    FROM fintrust.consents WHERE borrower_id=$1
      AND ((purpose='ASSESSMENT' AND recipient_org_id IS NULL)
        OR (purpose='LENDER_SHARE' AND recipient_org_id=$2))
      AND revoked_at IS NULL AND granted_at<=statement_timestamp() AND expires_at>statement_timestamp()
    ORDER BY purpose,granted_at DESC,id`,[userId,orgId]);
  const assessment = rows.find(row=>row.purpose==='ASSESSMENT');
  const sharing = rows.find(row=>row.purpose==='LENDER_SHARE');
  if (!assessment || !sharing) precondition('Cần consent xét duyệt và chia sẻ còn hiệu lực cho đúng tổ chức.');
  return {fhs:fhs.id,score:fhs,snapshot,assessment:assessment.id,sharing:sharing.id};
}

async function pinPackage(db,versionId,amountVnd,termMonths) {
  const packageRef = await first(db,'SELECT organization_id FROM fintrust.package_versions WHERE id=$1',[versionId]);
  if (!packageRef) missing();
  // Match the catalog writer's org-first lock order.
  const org = await first(db,'SELECT status,lending_status FROM fintrust.organizations WHERE id=$1 FOR SHARE',[packageRef.organization_id]);
  const row = await first(db,`SELECT *,published_at<=statement_timestamp() AND
      (expires_at IS NULL OR expires_at>statement_timestamp()) AS available
    FROM fintrust.package_versions WHERE id=$1 FOR SHARE`,[versionId]);
  if (org?.status === 'ACTIVE' && org?.lending_status !== 'ACTIVE') {
    fail(409,'ORGANIZATION_INTAKE_PAUSED','Tổ chức đang tạm dừng tiếp nhận hồ sơ vay mới.');
  }
  if (!row || org?.status !== 'ACTIVE' || row.status !== 'PUBLISHED' || !row.available
    || amountVnd<Number(row.min_vnd) || amountVnd>Number(row.max_vnd)
    || termMonths<row.min_months || termMonths>row.max_months) precondition('Phiên bản gói hoặc điều kiện khoản vay không còn phù hợp.');
  return row;
}

export function createApplicationsService(pool, blockchain = null) {
  async function detailWithProof(db, dto) {
    if (!blockchain) return dto;
    return { ...dto, blockchainProof: await blockchainProofDto(db, dto.id) };
  }

  return {
    eligibility(session,versionId) {
      requireApplicationRole(session,'BORROWER');
      if (!uuid(versionId)) missing();
      return transaction(pool,async db=>{
        const offer=await first(db,`SELECT v.*,o.status AS organization_status
          FROM fintrust.package_versions v JOIN fintrust.organizations o ON o.id=v.organization_id WHERE v.id=$1`,[versionId]);
        if (!offer) missing();
        let floor=null;
        try {
          const policy=await first(db,`SELECT s.status FROM fintrust.lending_policies p
            JOIN fintrust.lending_policy_sync s ON s.policy_id=p.id WHERE p.package_version_id=$1`,[versionId]);
          await checkGate(db,session.userId,Boolean(policy));
          if (policy && policy.status!=='SYNCED') fail(409,'POLICY_SYNC_PENDING','Chính sách đang đồng bộ.');
          await pinPackage(db,versionId,Number(offer.min_vnd),offer.min_months);
          const user=await first(db,'SELECT identity_status FROM fintrust.borrowers WHERE user_id=$1',[session.userId]);
          const active=await activeScoreSnapshot(db,session.userId);
          const score=active && await storedScore(db,session.userId,active.id);
          if (user?.identity_status!=='VERIFIED' || score?.readiness!=='READY') {
            precondition('Cần CCCD đã xác minh, liên kết ngân hàng và điểm FHS hợp lệ.');
          }
          if (offer.min_fhs!=null) {
            const financial = policy && await latestFinancialState(db,session.userId,active.id);
            const total = financial?.assessment_id===score.id ? financial.fhs_total : Number(score.score);
            floor={score:total,minFhs:offer.min_fhs,meetsFloor:total>=offer.min_fhs};
          }
          return {canSubmit:true,code:null,message:null,floor};
        } catch(error) {
          if (!(error instanceof AuthApiError) || ![409,422].includes(error.status)) throw error;
          return {canSubmit:false,code:error.code,message:error.message,floor};
        }
      });
    },

    submit(session,input,key) {
      requireApplicationRole(session,'BORROWER');
      const normalized = submitInput(input);
      const [versionId,amountVnd,termMonths,accountId,consentPolicyVersion] = normalized;
      const profile = validateLoanProfile(input.loanProfile);
      const actor = session.userId;
      return transaction(pool,db=>idempotent(db,
        {actor,scope:actor,operation:'application.submit',key,input:profile ? [...normalized,profile] : normalized},async()=>{
          const policy = await first(db,`SELECT p.id,p.disbursement_mode,s.status FROM fintrust.lending_policies p
            JOIN fintrust.lending_policy_sync s ON s.policy_id=p.id WHERE p.package_version_id=$1`,[versionId]);
          if (policy && policy.status!=='SYNCED') fail(409,'POLICY_SYNC_PENDING','Chính sách đang đồng bộ.');
          const offer = await pinPackage(db,versionId,amountVnd,termMonths);
          await first(db,'SELECT user_id FROM fintrust.borrowers WHERE user_id=$1 FOR UPDATE',[actor]);
          await expireLendingTerms(db,actor);
          await checkGate(db,actor,Boolean(policy));
          const prerequisites = await borrowerEligibility(db,actor,offer,accountId,consentPolicyVersion);
          let pinned;
          let payment;
          if (policy) {
            pinned = await pinLendingFinancialState(db,actor,prerequisites.snapshot,prerequisites.score);
            try {
              [payment]=scheduledPayments({amountVnd,termMonths,annualInterestPct:offer.annual_interest_pct,
                repaymentMethod:offer.repayment_method});
            } catch (error) {
              if (!(error instanceof RangeError)) throw error;
              precondition('Các điều khoản đề xuất chưa có lịch trả hợp lệ.');
            }
          }
          if (!policy && await first(db,`SELECT id FROM fintrust.applications
            WHERE borrower_id=$1 AND package_version_id=$2 AND amount_vnd=$3 AND term_months=$4
              AND payout_account_id=$5 AND submitted_at IS NOT NULL LIMIT 1`,[actor,versionId,amountVnd,termMonths,accountId])) {
            fail(409,'CONFLICT','Đã nộp hồ sơ với cùng thông tin.');
          }
          let inserted;
          try {
            inserted = await first(db,`INSERT INTO fintrust.applications
              (borrower_id,organization_id,package_id,package_version_id,fhs_assessment_id,assessment_consent_id,
               sharing_consent_id,payout_account_id,amount_vnd,term_months,submitted_at)
              VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,clock_timestamp()) RETURNING id`,
            [actor,offer.organization_id,offer.package_id,versionId,prerequisites.fhs,prerequisites.assessment,
              prerequisites.sharing,accountId,amountVnd,termMonths]);
          } catch (error) {
            if (error.code==='23514') precondition('Điều kiện khoản vay đã thay đổi. Kiểm tra lại trước khi nộp.');
            throw error;
          }
          if (profile) await saveLoanProfile(db,inserted.id,profile,offer);
          if (blockchain) await enqueueProof(db, blockchain, inserted.id, offer, amountVnd, termMonths);
          await db.query(`INSERT INTO fintrust.admin_review_scopes(application_id,admin_id)
            SELECT $1,id FROM fintrust.users WHERE kind='PLATFORM_ADMIN' AND status='ACTIVE'`,[inserted.id]);
          if (pinned) {
            await db.query(`INSERT INTO fintrust.lending_application_states
              (application_id,borrower_id,package_version_id,policy_id,borrower_revision,proposed_monthly_payment_vnd)
              VALUES($1,$2,$3,$4,$5,$6)`,[inserted.id,actor,versionId,policy.id,pinned.revision,payment.amountVnd]);
            await notifyLendingEvent(db,inserted.id,'APPLICATION_ANALYZING',
              policy.disbursement_mode==='AUTO' ? ['BORROWER','LENDER'] : ['LENDER']);
          } else {
            const report = await first(db,`INSERT INTO fintrust.assessment_reports
              (application_id,version,reviewer_summary,staff_summary) VALUES($1,'demo-report-v1',$2,$3) RETURNING id`,
            [inserted.id,'Phân tích mô phỏng, phục vụ xét duyệt thủ công.','Báo cáo mô phỏng đã sẵn sàng.']);
            const row = await first(db,applicationQuery+' WHERE a.id=$1',[inserted.id]);
            await issuePdf(db,applicationDto(row,{hideAssignment:true}),report.id,null,actor);
          }
          const dto = applicationDto(await first(db,applicationQuery+' WHERE a.id=$1',[inserted.id]),{hideAssignment:true});
          await audit(db,actor,offer.organization_id,'APPLICATION_SUBMITTED',inserted.id);
          return dto;
        }));
    },

    async borrowerList(session) {
      requireApplicationRole(session,'BORROWER');
      const {rows} = await pool.query(applicationQuery+' WHERE a.borrower_id=$1'+order,[session.userId]);
      return rows.map(row=>applicationDto(row,{hideAssignment:true}));
    },

    async borrowerDetail(session,id) {
      requireApplicationRole(session,'BORROWER');
      if (!uuid(id)) missing();
      const row = await first(pool,applicationQuery+' WHERE a.id=$1 AND a.borrower_id=$2',[id,session.userId]);
      if (!row) missing();
      const application = await detailWithProof(pool, applicationDto(row,{hideAssignment:true}));
      return {application,receipt:await (row.lending_application_id ? lendingReceipt(pool,id) : payoutReceipt(pool,id))};
    },

    async adminQueue(session) {
      requireApplicationRole(session,'PLATFORM_ADMIN');
      const {rows} = await pool.query(applicationQuery+`
        JOIN fintrust.admin_review_scopes s ON s.application_id=a.id
        WHERE s.admin_id=$1 AND a.submitted_at IS NOT NULL AND r.id IS NOT NULL AND d.application_id IS NULL
          AND (fresh.application_id IS NULL OR fresh.status='WAITING_FINTRUST_ADMIN')`+order,[session.userId]);
      return rows.map(row=>applicationDto(row));
    },

    adminDetail(session,id) {
      requireApplicationRole(session,'PLATFORM_ADMIN');
      if (!uuid(id)) missing();
      return transaction(pool,async db=>{
        await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const row = await first(db,applicationQuery+' WHERE a.id=$1 AND a.submitted_at IS NOT NULL',[id]);
        if (!row) missing();
        const dto = applicationDto(row);
        if (await hasAdminScope(db,session.userId,id)) {
          return buildAdminAssessmentDetail(db,session,row,await detailWithProof(db,dto));
        }
        const {rows} = await db.query(`SELECT action,created_at FROM fintrust.audit_events
          WHERE target_id=$1 AND action IN ('APPLICATION_SUBMITTED','FINTRUST_APPROVED','FINTRUST_DECLINED')
          ORDER BY created_at,id`,[id]);
        return {id:dto.id,status:dto.status,submittedAt:dto.submittedAt,
          audit:rows.map(a=>({action:a.action,createdAt:a.created_at.toISOString()}))};
      });
    },

    lenderList(session) {
      return transaction(pool,async db=>{
        const actor = await lenderActor(db,session);
        const {rows} = await db.query(applicationQuery+`
          WHERE a.organization_id=$1 AND a.submitted_at IS NOT NULL
            AND ($2::uuid IS NULL OR (x.member_id=$2 AND (fresh.application_id IS NULL OR
              (fresh.handed_off_at IS NOT NULL AND policy.disbursement_mode='MANUAL'))))`+order,[actor.id,actor.staff ? actor.memberId : null]);
        return rows.map(row=>row.lending_application_id && !row.handed_off_at
          ? analysisNotice(row.id) : applicationDto(row,{hideFhsFloor:actor.staff}));
      });
    },

    lenderDetail(session,id) {
      return transaction(pool,async db=>{
        const access = await reviewAccess(db,session,'lender',id);
        const row = await first(db,applicationQuery+' WHERE a.id=$1',[id]);
        if (row.lending_application_id && !row.handed_off_at) return analysisNotice(row.id);
        const dto = applicationDto(row,{hideFhsFloor:access.role === 'LENDER_STAFF'});
        return detailWithProof(db,dto);
      });
    },

    assign(session,id,input) {
      if (Object.keys(input).length !== 1 || (input.memberId !== null && !uuid(input.memberId))) invalid('Thành viên phân công không hợp lệ.');
      const memberId = input.memberId?.toLowerCase() ?? null;
      return transaction(pool,async db=>{
        const access = await reviewAccess(db,session,'lender',id,{lock:true,operator:true});
        const row = await first(db,applicationQuery+' WHERE a.id=$1',[id]);
        if (row.lending_application_id && (!row.handed_off_at || row.disbursement_mode!=='MANUAL')) missing();
        const old = await first(db,'SELECT member_id FROM fintrust.assignments WHERE application_id=$1',[id]);
        if (old?.member_id === memberId || (!old && memberId === null)) {
          return applicationDto(await first(db,applicationQuery+' WHERE a.id=$1',[id]));
        }
        if (memberId) {
          const member = await first(db,`SELECT m.role,m.status,u.status AS user_status FROM fintrust.members m
            JOIN fintrust.users u ON u.id=m.user_id WHERE m.id=$1 AND m.organization_id=$2`,[memberId,access.organizationId]);
          if (!member) missing();
          if (member.role !== 'LENDER_STAFF' || member.status !== 'ACTIVE' || member.user_status !== 'ACTIVE') {
            precondition('Chỉ phân công Staff đang hoạt động.');
          }
          await db.query(`INSERT INTO fintrust.assignments(application_id,organization_id,member_id)
            VALUES($1,$2,$3) ON CONFLICT (application_id) DO UPDATE SET member_id=excluded.member_id,assigned_at=clock_timestamp()`,
          [id,access.organizationId,memberId]);
          const pdf = await currentPdf(db,id);
          if (pdf) {
            const report = await first(db,'SELECT id FROM fintrust.assessment_reports WHERE application_id=$1',[id]);
            await notifyReport(db,id,report.id,pdf.id,memberId);
          }
        } else {
          await db.query('DELETE FROM fintrust.assignments WHERE application_id=$1',[id]);
        }
        await audit(db,session.userId,access.organizationId,memberId ? 'APPLICATION_ASSIGNED' : 'APPLICATION_UNASSIGNED',id);
        return applicationDto(await first(db,applicationQuery+' WHERE a.id=$1',[id]));
      });
    },

    decide(session,id,input,key) {
      requireApplicationRole(session,'PLATFORM_ADMIN');
      const reason = typeof input.reason==='string' ? input.reason.trim() : '';
      if (Object.keys(input).length!==3 || !['APPROVE','DECLINE'].includes(input.decision) || !reason
        || reason.length>1000 || !uuid(input.reportVersionId)) invalid('Cần quyết định, lý do và phiên bản PDF hợp lệ.');
      const versionId = input.reportVersionId.toLowerCase();
      return transaction(pool,async db=>{
        const access = await reviewAccess(db,session,'admin',id,{lock:true});
        return idempotent(db,{actor:session.userId,scope:access.applicationId,operation:'application.decision',key,
          input:[input.decision,reason,versionId]},async()=>{
          const app = await first(db,applicationQuery+' WHERE a.id=$1',[id]);
          if (app.status !== 'WAITING_FINTRUST_ADMIN') state('Hồ sơ không còn chờ FinTrust xét duyệt.');
          const pdfId = await requirePdfView(db,access,versionId);
          const report = await first(db,'SELECT id FROM fintrust.assessment_reports WHERE application_id=$1',[id]);
          await db.query(`INSERT INTO fintrust.admin_decisions(application_id,report_id,actor_id,decision,reason,pdf_version_id)
            VALUES($1,$2,$3,$4,$5,$6)`,[id,report.id,session.userId,input.decision,reason,pdfId]);
          if (app.lending_application_id) {
            const approve=input.decision==='APPROVE';
            const reviewed = await currentPdf(db,id);
            if (reviewed?.template_version==='lending-demo-report-v2') {
              await issueLendingPdf(db,id,report.id,reviewed,reviewed.narrative_override);
              await notifyLendingReport(db,id,'ADMIN');
            }
            await db.query(`UPDATE fintrust.lending_application_states SET status=$2,updated_at=clock_timestamp(),
              handed_off_at=CASE WHEN $3 THEN clock_timestamp() END,closed_at=CASE WHEN NOT $3 THEN clock_timestamp() END
              WHERE application_id=$1`,[id,approve?'PENDING_BANK_CONFIRMATION':'FINTRUST_DECLINED',approve]);
            if (approve && app.disbursement_mode==='AUTO') {
              await authorizeLendingBank(db,{applicationId:id,decision:'AGREE',source:'BANK_DELEGATION',
                reason:'FinTrust phê duyệt ngoại lệ; ngân hàng ủy quyền giải ngân tự động.'});
            }
            if (approve) await notifyLendingReport(db,id,'LENDER');
          }
          const event = input.decision === 'APPROVE' ? 'FINTRUST_APPROVED' : 'FINTRUST_DECLINED';
          await audit(db,session.userId,app.organization_id,event,id);
          await db.query(`INSERT INTO fintrust.notifications(user_id,application_id,event_key) VALUES($1,$2,$3)
            ON CONFLICT (user_id,event_key) DO NOTHING`,[app.borrower_id,id,`${event}:${id}`]);
          return applicationDto(await first(db,applicationQuery+' WHERE a.id=$1',[id]));
        });
      });
    }
  };
}
