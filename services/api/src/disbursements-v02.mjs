import { applicationDto, applicationQuery, requireApplicationRole, reviewAccess } from './application-access-v02.mjs';
import { requirePdfView } from './application-reports-v02.mjs';
import { audit, fail, first, idempotent, invalid, missing, state, transaction, uuid } from './phase04-db.mjs';

function notify(db, userId, id, event) {
  return db.query(`INSERT INTO fintrust.notifications(user_id,application_id,event_key) VALUES($1,$2,$3)
    ON CONFLICT (user_id,event_key) DO NOTHING`,[userId,id,`${event}:${id}`]);
}

async function readApplication(db,id,borrowerId=null) {
  if (!uuid(id)) missing();
  const app = await first(db,applicationQuery+' WHERE a.id=$1 AND ($2::uuid IS NULL OR a.borrower_id=$2)',[id,borrowerId]);
  if (!app) missing();
  return app;
}

export async function payoutReceipt(db,id) {
  const row = await first(db,`SELECT p.*,a.account_mask FROM fintrust.payouts p
    JOIN fintrust.bank_accounts a ON a.id=p.recipient_account_id
    WHERE p.application_id=$1 AND p.status='SUCCESS'`,[id]);
  return row ? { applicationId:row.application_id, reference:row.provider_reference, amountVnd:Number(row.amount_vnd),
    accountMask:row.account_mask, payoutAccountId:row.recipient_account_id,
    confirmedAt:row.confirmed_at.toISOString(), simulation:true } : null;
}

async function currentTerms(db,id) {
  return first(db,`SELECT t.*,a.accepted_at,b.account_mask FROM fintrust.terms_versions t
    JOIN fintrust.applications app ON app.id=t.application_id
    JOIN fintrust.bank_accounts b ON b.id=app.payout_account_id
    LEFT JOIN fintrust.terms_acceptances a ON a.terms_version_id=t.id
    WHERE t.application_id=$1 ORDER BY t.version_no DESC LIMIT 1`,[id]);
}

export function createDisbursementService(pool) {
  return {
    decide(session,id,input,key) {
      const {decision,reportVersionId} = input;
      const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
      if (Object.keys(input).length !== 3 || !['AGREE','DECLINE'].includes(decision) ||
          !uuid(reportVersionId) || !reason || reason.length > 1000) invalid('Cần quyết định, lý do và phiên bản PDF hợp lệ.');
      const versionId = reportVersionId.toLowerCase();
      return transaction(pool,async db=>{
        const access = await reviewAccess(db,session,'lender',id,{lock:true,operator:true});
        return idempotent(db,{actor:session.userId,scope:access.applicationId,operation:'bank.decision',key,
          input:[decision,reason,versionId]},async()=>{
          const app = await readApplication(db,id);
          if (app.status !== 'PENDING_BANK_CONFIRMATION') state('Hồ sơ không còn chờ ngân hàng xác nhận.');
          await requirePdfView(db,access,versionId);
          await db.query(`INSERT INTO fintrust.bank_decisions(application_id,organization_id,actor_member_id,decision,reason)
            VALUES($1,$2,$3,$4,$5)`,[id,access.organizationId,access.memberId,decision,reason]);
          if (decision === 'AGREE') {
            await db.query(`INSERT INTO fintrust.terms_versions
              (application_id,version_no,package_version_id,amount_vnd,term_months,document_ref,terms_payload,expires_at)
              SELECT $1,1,v.id,$2,$3,'fintrust:demo:terms:v1',
                jsonb_build_object('annualInterestPct',v.annual_interest_pct),now()+interval '7 days'
              FROM fintrust.package_versions v WHERE v.id=$4`,[id,app.amount_vnd,app.term_months,app.package_version_id]);
          }
          const event = decision === 'AGREE' ? 'BANK_AGREED' : 'BANK_DECLINED';
          await audit(db,session.userId,access.organizationId,event,id);
          await audit(db,session.userId,access.organizationId,'BANK_DECISION_PDF_VERSION',versionId);
          await notify(db,app.borrower_id,id,event);
          return applicationDto(await readApplication(db,id));
        });
      });
    },

    async terms(session,id) {
      requireApplicationRole(session,'BORROWER');
      await readApplication(pool,id,session.userId);
      const row = await currentTerms(pool,id);
      if (!row) missing();
      return { id:row.id, version:row.version_no, amountVnd:Number(row.amount_vnd),
        termMonths:row.term_months, annualInterestPct:row.terms_payload.annualInterestPct,
        accountMask:row.account_mask, expiresAt:row.expires_at.toISOString(),
        acceptedAt:row.accepted_at?.toISOString() ?? null };
    },

    accept(session,id,input,key) {
      requireApplicationRole(session,'BORROWER');
      if (Object.keys(input).length !== 1 || !uuid(input.termsVersionId)) invalid('Cần phiên bản điều khoản hợp lệ.');
      if (!uuid(id)) missing();
      const versionId = input.termsVersionId.toLowerCase();
      return transaction(pool,async db=>{
        const owner = await first(db,`SELECT id FROM fintrust.applications
          WHERE id=$1 AND borrower_id=$2 AND submitted_at IS NOT NULL FOR UPDATE`,[id,session.userId]);
        if (!owner) missing();
        return idempotent(db,{actor:session.userId,scope:owner.id,operation:'terms.accept',key,input:[versionId]},async()=>{
          const app = await readApplication(db,id,session.userId);
          const terms = await currentTerms(db,id);
          if (!terms || terms.id !== versionId) state('Điều khoản đã thay đổi. Hãy tải lại hồ sơ.');
          const receipt = await payoutReceipt(db,id);
          if (receipt) return {application:applicationDto(app,{hideAssignment:true}),receipt};
          if (app.status !== 'AWAITING_TERMS_ACCEPTANCE') state('Hồ sơ không còn chờ chấp nhận điều khoản.');
          const account = await first(db,`SELECT linked FROM fintrust.bank_accounts WHERE id=$1 FOR SHARE`,[app.payout_account_id]);
          if (!account?.linked) fail(422,'PRECONDITION_FAILED','Cần kết nối lại tài khoản nhận đã khóa.');
          try {
            await db.query(`INSERT INTO fintrust.terms_acceptances(application_id,terms_version_id,borrower_id)
              VALUES($1,$2,$3)`,[id,versionId,session.userId]);
          } catch (error) {
            if (error.code === '23514') state('Điều khoản đã hết hiệu lực. Hãy tải lại hồ sơ.');
            throw error;
          }
          // The simulated bank has no external side effect. Acceptance and credit commit together.
          const payout = await first(db,`INSERT INTO fintrust.payouts
            (application_id,terms_version_id,recipient_account_id,amount_vnd,request_key)
            VALUES($1,$2,$3,$4,$5) RETURNING id`,[id,versionId,app.payout_account_id,app.amount_vnd,`mock:${owner.id}`]);
          await db.query("UPDATE fintrust.payouts SET status='SENT' WHERE id=$1",[payout.id]);
          await db.query(`UPDATE fintrust.payouts SET status='SUCCESS',provider_reference=$2,confirmed_at=clock_timestamp()
            WHERE id=$1`,[payout.id,`FT-MOCK-${payout.id}`]);
          await audit(db,session.userId,app.organization_id,'TERMS_ACCEPTED',id);
          await audit(db,session.userId,app.organization_id,'PAYOUT_SUCCEEDED',id);
          await notify(db,session.userId,id,'PAYOUT_SUCCEEDED');
          return {application:applicationDto(await readApplication(db,id),{hideAssignment:true}),receipt:await payoutReceipt(db,id)};
        });
      });
    },

    lenderReceipt(session,id) {
      return transaction(pool,async db=>{
        await reviewAccess(db,session,'lender',id);
        return payoutReceipt(db,id);
      });
    },

    async summary(session) {
      requireApplicationRole(session,'BORROWER');
      const row = await first(pool,'SELECT total_disbursed_vnd FROM fintrust.successful_payout_totals WHERE borrower_id=$1',[session.userId]);
      return {totalDisbursedVnd:Number(row?.total_disbursed_vnd ?? 0)};
    }
  };
}
