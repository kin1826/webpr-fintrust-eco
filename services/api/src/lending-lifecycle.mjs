import { createHash } from 'node:crypto';
import { applicationDto, applicationQuery, reviewAccess } from './application-access-v02.mjs';
import { requirePdfView } from './application-reports-v02.mjs';
import { createDisbursementService } from './disbursements-v02.mjs';
import { latestFinancialState, pinLendingFinancialState } from './lending-financial-demo.mjs';
import { disbursementProof } from './lending-lifecycle-proof.mjs';
import { commissionVnd, scheduledPayments } from './lending-schedule-demo.mjs';
import { notifyLendingEvent } from './application-inbox-v02.mjs';
import { authorizeLendingBank, lendingTermsDto } from './lending-terms.mjs';
import { audit, fail, first, idempotent, invalid, missing, requireKey, state, transaction, uuid } from './phase04-db.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const opaque = value => sha('fintrust/lending-demo/ref/v1/' + value);
const requireBorrower = session => {
  if (session.role !== 'BORROWER') fail(403, 'FORBIDDEN', 'Chỉ người vay được thực hiện thao tác này.');
};
const requireAdmin = session => {
  if (session.role !== 'PLATFORM_ADMIN') fail(403, 'FORBIDDEN', 'Chỉ FinTrust Admin được thực hiện thao tác này.');
};
const number = value => Number(value);
const dateString = value => value instanceof Date
  ? [value.getFullYear(),value.getMonth()+1,value.getDate()].map(part=>String(part).padStart(2,'0')).join('-')
  : String(value).slice(0,10);

function addMonths(isoDate, months) {
  const [year, month, day] = isoDate.split('-').map(Number);
  const total = month - 1 + months;
  const nextYear = year + Math.floor(total / 12);
  const nextMonth = total % 12 + 1;
  const lastDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  return `${nextYear}-${String(nextMonth).padStart(2,'0')}-${String(Math.min(day,lastDay)).padStart(2,'0')}`;
}

function daysBetween(from, to) {
  const a = Date.parse(dateString(from) + 'T00:00:00.000Z');
  const b = Date.parse(dateString(to) + 'T00:00:00.000Z');
  return Math.round((b - a) / 86_400_000);
}

async function notify(db, userId, applicationId, event) {
  await db.query(`INSERT INTO fintrust.notifications(user_id,application_id,event_key)
    VALUES($1,$2,$3) ON CONFLICT (user_id,event_key) DO NOTHING`,
  [userId, applicationId, `${event}:${applicationId}`]);
}

function lendingStateQuery() {
  return `SELECT s.*,a.borrower_id AS app_borrower_id,a.organization_id,a.amount_vnd AS app_amount_vnd,
      a.term_months AS app_term_months,a.package_version_id AS app_package_version_id,
      v.annual_interest_pct,v.repayment_method,v.name AS package_name,
      p.disbursement_mode,p.organization_id AS policy_organization_id
    FROM fintrust.lending_application_states s
    JOIN fintrust.applications a ON a.id=s.application_id
    JOIN fintrust.package_versions v ON v.id=s.package_version_id
    JOIN fintrust.lending_policies p ON p.id=s.policy_id`;
}

async function lendingState(db, id, lock = false) {
  return first(db, `${lendingStateQuery()} WHERE s.application_id=$1 ${lock ? 'FOR UPDATE OF s' : ''}`, [id]);
}

export async function lendingReceipt(db, applicationId) {
  const row = await first(db, `SELECT p.*,a.account_mask
    FROM fintrust.lending_payouts p
    JOIN fintrust.applications app ON app.id=p.application_id
    JOIN fintrust.bank_accounts a ON a.id=p.recipient_account_id
    WHERE p.application_id=$1 AND p.status='SUCCESS'`, [applicationId]);
  return row ? {
    applicationId: row.application_id, reference: row.provider_reference,
    amountVnd: number(row.amount_vnd), accountMask: row.account_mask,
    payoutAccountId: row.recipient_account_id, confirmedAt: row.confirmed_at.toISOString(), simulation: true
  } : null;
}

function paymentDto(row) {
  return {
    id: row.id, loanId: row.loan_id, installmentId: row.installment_id, kind: row.kind,
    amountVnd: number(row.amount_vnd), status: row.status === 'INSUFFICIENT_FUNDS' ? 'FAILED' : row.status,
    method: row.kind, receipt: row.status === 'SUCCESS' ? {
      paymentId: row.id, reference: row.provider_reference, amountVnd: number(row.amount_vnd),
      confirmedAt: row.confirmed_at.toISOString(), simulation: true
    } : null, providerReference: row.provider_reference,
    failureCode: row.failure_code, attemptedAt: row.attempted_at.toISOString(),
    confirmedAt: row.confirmed_at?.toISOString() ?? null
  };
}

function installmentDto(row) {
  return {
    id: row.id, loanId: row.loan_id, sequence: row.installment_no, dueOn: dateString(row.due_date),
    payment: row.payment ? paymentDto({
      ...row.payment, attempted_at: new Date(row.payment.attempted_at),
      confirmed_at: row.payment.confirmed_at ? new Date(row.payment.confirmed_at) : null
    }) : null,
    installmentNo: row.installment_no, dueDate: dateString(row.due_date),
    principalVnd: number(row.principal_vnd), interestVnd: number(row.interest_vnd),
    amountVnd: number(row.amount_vnd), status: row.status,
    overdueDays: row.overdue_days, paidAt: row.paid_at?.toISOString() ?? null,
    paidAmountVnd: row.paid_amount_vnd == null ? null : number(row.paid_amount_vnd)
  };
}

async function applicationDtoFor(db, id, borrowerId = null) {
  const row = await first(db, applicationQuery + ' WHERE a.id=$1' + (borrowerId ? ' AND a.borrower_id=$2' : ''),
    borrowerId ? [id, borrowerId] : [id]);
  if (!row) missing();
  return applicationDto(row, { hideAssignment: true });
}

async function recomputeFinancialState(db, borrowerId) {
  await first(db,'SELECT user_id FROM fintrust.borrowers WHERE user_id=$1 FOR UPDATE',[borrowerId]);
  const current = await first(db,
    'SELECT * FROM fintrust.lending_financial_states WHERE borrower_id=$1 ORDER BY revision DESC LIMIT 1',
    [borrowerId]);
  if (!current) return null;
  const snapshot = await first(db, 'SELECT * FROM fintrust.financial_snapshots WHERE id=$1',
    [current.bank_snapshot_id]);
  const assessment = await first(db, 'SELECT * FROM fintrust.fts_assessments WHERE id=$1',
    [current.assessment_id]);
  if (!snapshot || !assessment) return null;
  return pinLendingFinancialState(db, borrowerId, snapshot, assessment);
}

async function refreshLoanObligation(db, loanId) {
  const loan = await first(db, 'SELECT * FROM fintrust.lending_loans WHERE id=$1 FOR UPDATE', [loanId]);
  if (!loan) return null;
  const totals = await first(db, `SELECT
      coalesce(sum(principal_vnd) FILTER (WHERE status<>'PAID'),0)::bigint AS outstanding,
      coalesce(max(overdue_days) FILTER (WHERE status<>'PAID'),0)::bigint AS active_overdue_days,
      count(*) FILTER (WHERE overdue_days>0)::bigint AS late_installments,
      coalesce(max(amount_vnd) FILTER (WHERE status<>'PAID'),0)::bigint AS monthly
    FROM fintrust.lending_installments WHERE loan_id=$1`, [loanId]);
  const settled = loan.status === 'SETTLED';
  const outstanding = settled ? 0 : number(totals.outstanding);
  const monthly = settled ? 0 : number(totals.monthly);
  const activeOverdue = settled ? 0 : number(totals.active_overdue_days);
  const late = number(totals.late_installments);
  await db.query(`INSERT INTO fintrust.lending_obligation_sources
      (borrower_id,source,source_ref,canonical_ref,outstanding_vnd,monthly_obligation_vnd,scoring_payment_vnd,
       active_overdue_days,late_installments,observed_at)
    VALUES($1,'FINTRUST',$2,$3,$4,$5,$5,$6,$7,clock_timestamp())
    ON CONFLICT (borrower_id,source,source_ref) DO UPDATE SET
      outstanding_vnd=excluded.outstanding_vnd,monthly_obligation_vnd=excluded.monthly_obligation_vnd,
      scoring_payment_vnd=excluded.scoring_payment_vnd,active_overdue_days=excluded.active_overdue_days,
      late_installments=excluded.late_installments,observed_at=excluded.observed_at
    WHERE (lending_obligation_sources.outstanding_vnd,lending_obligation_sources.monthly_obligation_vnd,
      lending_obligation_sources.active_overdue_days,lending_obligation_sources.late_installments)
      IS DISTINCT FROM (excluded.outstanding_vnd,excluded.monthly_obligation_vnd,
      excluded.active_overdue_days,excluded.late_installments)`,
  [loan.borrower_id, loan.id, `fintrust:${loan.id}`, outstanding, monthly, activeOverdue, late]);
  return recomputeFinancialState(db, loan.borrower_id);
}

async function settleConfirmedPayout(db, applicationId, receipt, payout) {
  const existing = await first(db, 'SELECT * FROM fintrust.lending_loans WHERE application_id=$1', [applicationId]);
  if (existing) {
    await db.query(`UPDATE fintrust.lending_payouts SET status='SUCCESS',provider_reference=$2,
      confirmed_at=coalesce(confirmed_at,clock_timestamp()) WHERE application_id=$1`,
    [applicationId, receipt.providerReference]);
    return existing;
  }
  const stateRow = await lendingState(db, applicationId, true);
  if (!stateRow) missing();
  const businessDate = dateString((await first(db, 'SELECT fintrust.lending_business_date() AS day')).day);
  const schedule = scheduledPayments({
    amountVnd: number(stateRow.app_amount_vnd), termMonths: stateRow.app_term_months,
    annualInterestPct: number(stateRow.annual_interest_pct), repaymentMethod: stateRow.repayment_method
  });
  const loan = await first(db, `INSERT INTO fintrust.lending_loans
    (application_id,borrower_id,organization_id,policy_id,package_version_id,principal_vnd,term_months,
     annual_interest_pct,repayment_method,opened_financial_revision,status)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'ACTIVE') RETURNING *`,
  [applicationId, stateRow.borrower_id, stateRow.organization_id, stateRow.policy_id,
    stateRow.package_version_id, stateRow.app_amount_vnd, stateRow.app_term_months,
    stateRow.annual_interest_pct, stateRow.repayment_method, stateRow.borrower_revision]);
  for (const [index, row] of schedule.entries()) {
    await db.query(`INSERT INTO fintrust.lending_installments
      (loan_id,installment_no,due_date,principal_vnd,interest_vnd,amount_vnd)
      VALUES($1,$2,$3,$4,$5,$6)`,
    [loan.id, index + 1, addMonths(businessDate, index + 1), row.principalVnd, row.interestVnd, row.amountVnd]);
  }
  const fee = commissionVnd(number(stateRow.app_amount_vnd));
  await db.query(`INSERT INTO fintrust.lending_commissions
    (application_id,organization_id,loan_id,amount_vnd,provider_reference)
    VALUES($1,$2,$3,$4,$5)`,
  [applicationId, stateRow.organization_id, loan.id, fee, receipt.providerReference]);
  const confirmedEpoch = Math.floor(new Date(receipt.confirmedAt ?? Date.now()).getTime() / 1000);
  const proof = disbursementProof({
    payoutRef: opaque('payout:' + receipt.providerReference),
    applicationRef: opaque('application:' + applicationId),
    loanRef: opaque('loan:' + loan.id),
    actualAmountVnd: number(stateRow.app_amount_vnd),
    confirmedAt: confirmedEpoch
  });
  await db.query(`INSERT INTO fintrust.lending_lifecycle_proofs
    (proof_key,kind,application_id,loan_id,proof_ref,digest)
    VALUES($1,'DISBURSEMENT',$2,$3,$4,$5) ON CONFLICT (proof_key) DO NOTHING`,
  [`DISBURSEMENT:${applicationId}`, applicationId, loan.id, proof.proofRef, proof.digest]);
  await db.query(`UPDATE fintrust.lending_payouts SET status='SUCCESS',provider_reference=$2,
    confirmed_at=clock_timestamp() WHERE application_id=$1`, [applicationId, receipt.providerReference]);
  if (!(await refreshLoanObligation(db, loan.id))) throw new Error('LENDING_REVISION_UNAVAILABLE');
  await db.query(`UPDATE fintrust.lending_application_states SET status='DISBURSED',
    processing_status='COMPLETE',closed_at=clock_timestamp(),updated_at=clock_timestamp()
    WHERE application_id=$1`, [applicationId]);
  await audit(db, null, stateRow.organization_id, 'LENDING_DISBURSED', applicationId);
  await notifyLendingEvent(db,applicationId,'LOAN_DISBURSED',
    stateRow.disbursement_mode==='AUTO' ? ['BORROWER','LENDER'] : ['BORROWER']);
  return loan;
}

async function finalizePayout(pool, applicationId, receipt) {
  return transaction(pool, async db => {
    const payout = await first(db, 'SELECT * FROM fintrust.lending_payouts WHERE application_id=$1 FOR UPDATE',
      [applicationId]);
    if (!payout) missing();
    if (!['PENDING','UNKNOWN'].includes(payout.status)) return {status:payout.status};
    if (receipt.status === 'UNKNOWN') {
      await db.query(`UPDATE fintrust.lending_payouts SET status='UNKNOWN' WHERE application_id=$1`,
        [applicationId]);
      await db.query(`UPDATE fintrust.lending_application_states SET status='PAYOUT_UNKNOWN',
        updated_at=clock_timestamp() WHERE application_id=$1`, [applicationId]);
      await notifyLendingEvent(db,applicationId,'PAYOUT_UNKNOWN',['BORROWER']);
      return { status: 'UNKNOWN' };
    }
    if (receipt.status === 'FAILED') {
      await db.query(`UPDATE fintrust.lending_payouts SET status='FAILED',provider_reference=$2
        WHERE application_id=$1`,[applicationId,receipt.providerReference]);
      await db.query(`UPDATE fintrust.lending_application_states SET status='PAYOUT_FAILED',
        closed_at=clock_timestamp(),updated_at=clock_timestamp() WHERE application_id=$1`,[applicationId]);
      const app = await first(db,'SELECT organization_id FROM fintrust.applications WHERE id=$1',[applicationId]);
      await audit(db,null,app.organization_id,'LENDING_PAYOUT_FAILED',applicationId);
      await notifyLendingEvent(db,applicationId,'PAYOUT_FAILED',['BORROWER']);
      return {status:'FAILED'};
    }
    if (receipt.status !== 'SUCCESS') throw Error('UNEXPECTED_PAYOUT_RECEIPT');
    await settleConfirmedPayout(db, applicationId, receipt, payout);
    return { status: 'SUCCESS' };
  });
}

async function payoutsEnabled(db, applicationId) {
  return first(db, 'SELECT 1 FROM fintrust.lending_application_states WHERE application_id=$1', [applicationId]);
}

async function finalizePayment(db, payment, receipt) {
  const paymentId = payment.id;
  if (['SUCCESS', 'FAILED', 'INSUFFICIENT_FUNDS'].includes(payment.status)) return payment;
  if (receipt.status === 'UNKNOWN') {
    await db.query("UPDATE fintrust.lending_payments SET status='UNKNOWN' WHERE id=$1", [paymentId]);
    return payment;
  }
  if (receipt.status !== 'SUCCESS') {
    const code = receipt.status === 'INSUFFICIENT_FUNDS' ? 'INSUFFICIENT_FUNDS' : 'FAILED';
    await db.query(`UPDATE fintrust.lending_payments SET status=$2,failure_code=$3 WHERE id=$1`,
      [paymentId, code, receipt.status]);
    return payment;
  }
  const businessDate = dateString((await first(db, 'SELECT fintrust.lending_business_date() AS day')).day);
  await db.query(`UPDATE fintrust.lending_payments SET status='SUCCESS',provider_reference=$2,
    confirmed_at=clock_timestamp() WHERE id=$1`, [paymentId, receipt.providerReference]);
  if (payment.kind==='AUTOPAY_FEE') {
    const enabled=await first(db,`UPDATE fintrust.lending_autopay_agreements SET status='ACTIVE',
      authorized_at=clock_timestamp() WHERE loan_id=$1 AND fee_payment_id=$2 AND status='PENDING' RETURNING loan_id`,
    [payment.loan_id,paymentId]);
    if (enabled) await audit(db,payment.borrower_id,payment.organization_id,'LENDING_AUTOPAY_ACTIVATED',payment.application_id);
  }
  if (payment.installment_id) {
    const installment = await first(db, 'SELECT * FROM fintrust.lending_installments WHERE id=$1 FOR UPDATE',
      [payment.installment_id]);
    const overdue = Math.max(0, daysBetween(installment.due_date, businessDate));
    await db.query(`UPDATE fintrust.lending_installments SET status='PAID',paid_at=clock_timestamp(),
      paid_amount_vnd=$2,payment_id=$3,overdue_days=greatest(overdue_days,$4) WHERE id=$1`,
    [installment.id, payment.amount_vnd, payment.id, overdue]);
    const remaining = await first(db, `SELECT count(*)::int AS count FROM fintrust.lending_installments
      WHERE loan_id=$1 AND status<>'PAID'`, [payment.loan_id]);
    if (remaining.count === 0) {
      await db.query(`UPDATE fintrust.lending_loans SET status='SETTLED',settled_at=clock_timestamp()
        WHERE id=$1 AND status='ACTIVE'`, [payment.loan_id]);
    }
    await refreshLoanObligation(db, payment.loan_id);
    await audit(db, null, payment.organization_id, 'LENDING_PAYMENT_SUCCEEDED', payment.application_id);
    await notify(db, payment.borrower_id ?? null, payment.application_id, payment.kind==='AUTOPAY' ? 'AUTOPAY_PAYMENT_SUCCEEDED' : 'LOAN_PAYMENT_SUCCEEDED');
  }
  return payment;
}

async function resumePayment(pool, simulator, paymentId) {
  if (!simulator) fail(503,'TEMPORARILY_UNAVAILABLE','Ngân hàng mô phỏng chưa sẵn sàng.');
  return transaction(pool,async db=>{
    const owner = await first(db,'SELECT loan_id FROM fintrust.lending_payments WHERE id=$1',[paymentId]);
    if (!owner) missing();
    await first(db,'SELECT id FROM fintrust.lending_loans WHERE id=$1 FOR UPDATE',[owner.loan_id]);
    const payment = await first(db,'SELECT * FROM fintrust.lending_payments WHERE id=$1 FOR UPDATE',[paymentId]);
    if (!['PENDING','UNKNOWN'].includes(payment.status)) return payment.status;
    let receipt = await simulator.reconcile(payment.provider_key);
    if (!receipt && payment.status==='UNKNOWN') return 'UNKNOWN';
    if (!receipt && payment.installment_id) {
      const installment = await first(db,'SELECT status FROM fintrust.lending_installments WHERE id=$1 FOR UPDATE',
        [payment.installment_id]);
      const agreement = payment.kind==='AUTOPAY' && await first(db,
        'SELECT status FROM fintrust.lending_autopay_agreements WHERE loan_id=$1',[payment.loan_id]);
      if (installment.status==='PAID' || (payment.kind==='AUTOPAY' && agreement?.status!=='ACTIVE')) {
        await db.query("UPDATE fintrust.lending_payments SET status='FAILED',failure_code=$2 WHERE id=$1",
          [payment.id,installment.status==='PAID'?'INSTALLMENT_ALREADY_PAID':'AUTOPAY_CANCELLED']);
        return 'FAILED';
      }
    }
    if (!receipt && payment.kind==='AUTOPAY_FEE' && !(await first(db,
      "SELECT 1 FROM fintrust.lending_autopay_agreements WHERE loan_id=$1 AND fee_payment_id=$2 AND status='PENDING'",
      [payment.loan_id,payment.id]))) {
      return 'PENDING';
    }
    receipt ??= await simulator.submit({providerKey:payment.provider_key,
      operation:payment.kind==='AUTOPAY_FEE'?'AUTOPAY_FEE':'PAYMENT',
      accountRef:opaque('borrower:'+payment.borrower_id),amountVnd:number(payment.amount_vnd),scenario:payment.scenario});
    await finalizePayment(db,payment,receipt);
    return receipt.status;
  });
}

async function prepareInstallmentDebit(pool, borrowerId, loanId, installmentId, kind, providerKey, scenario) {
  return transaction(pool,async db=>{
    const loan = await first(db,'SELECT * FROM fintrust.lending_loans WHERE id=$1 AND borrower_id=$2 FOR UPDATE',
      [loanId,borrowerId]);
    if (!loan) missing();
    const installment = await first(db,'SELECT * FROM fintrust.lending_installments WHERE loan_id=$1 AND id=$2 FOR UPDATE',
      [loanId,installmentId]);
    if (!installment) missing();
    const previous = await first(db,'SELECT * FROM fintrust.lending_payments WHERE provider_key=$1',[providerKey]);
    if (previous) return {payment:previous,created:false};
    if (installment.status==='PAID') return {payment:await first(db,
      'SELECT * FROM fintrust.lending_payments WHERE id=$1',[installment.payment_id]),created:false};
    const inflight = await first(db,`SELECT * FROM fintrust.lending_payments
      WHERE installment_id=$1 AND status IN ('PENDING','UNKNOWN')`,[installmentId]);
    if (inflight) return {payment:inflight,created:false};
    if (kind==='AUTOPAY') {
      const agreement = await first(db,'SELECT status FROM fintrust.lending_autopay_agreements WHERE loan_id=$1',[loanId]);
      if (agreement?.status!=='ACTIVE') return {payment:null,created:false};
    }
    const payment = await first(db,`INSERT INTO fintrust.lending_payments
      (loan_id,application_id,borrower_id,organization_id,installment_id,kind,provider_key,amount_vnd,scenario)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [loanId,loan.application_id,borrowerId,loan.organization_id,installmentId,kind,providerKey,installment.amount_vnd,scenario]);
    if (kind==='MANUAL') await audit(db,borrowerId,loan.organization_id,'LENDING_PAYMENT_REQUESTED',loan.application_id);
    return {payment,created:true};
  });
}

export function createLendingLifecycle(pool, { simulator, demoControls = false } = {}) {
  const payout = createDisbursementService(pool);

  async function accept(session, id, input, key, options = {}) {
    requireBorrower(session);
    if (!uuid(id)) missing();
    if (!(await payoutsEnabled(pool, id))) return payout.accept(session, id, input, key);
    if (Object.keys(input).length !== 1 || !uuid(input.termsVersionId)) invalid('Cần phiên bản điều khoản hợp lệ.');
    id = id.toLowerCase();
    const versionId = input.termsVersionId.toLowerCase();
    const prepared = await transaction(pool, async db => {
      const owner = await first(db, `SELECT id,payout_account_id,amount_vnd FROM fintrust.applications
        WHERE id=$1 AND borrower_id=$2 AND submitted_at IS NOT NULL FOR UPDATE`, [id, session.userId]);
      if (!owner) missing();
      return idempotent(db,{actor:session.userId,scope:id,operation:'lending.accept',key,input:[versionId]},async ()=>{
        const stateRow = await lendingState(db, id, true);
        const accepted = await first(db, `SELECT t.*,a.accepted_at,t.expires_at<=clock_timestamp() AS expired FROM fintrust.lending_terms_versions t
          JOIN fintrust.applications app ON app.id=t.application_id
          JOIN fintrust.bank_accounts b ON b.id=app.payout_account_id
          LEFT JOIN fintrust.lending_terms_acceptances a ON a.terms_version_id=t.id
          WHERE t.application_id=$1`, [id]);
        if (!accepted || accepted.id !== versionId) state('Điều khoản đã thay đổi. Hãy tải lại hồ sơ.');
        if (accepted.accepted_at) return {expired:false};
        if (accepted.expired) {
          await db.query(`UPDATE fintrust.lending_application_states SET status='TERMS_EXPIRED',
            closed_at=clock_timestamp(),updated_at=clock_timestamp() WHERE application_id=$1`, [id]);
          return {expired:true};
        }
        if (stateRow.status !== 'AWAITING_TERMS_ACCEPTANCE') {
          state('Hồ sơ không còn chờ chấp nhận điều khoản.');
        }
        const account = await first(db, 'SELECT linked FROM fintrust.bank_accounts WHERE id=$1 FOR SHARE',
          [owner.payout_account_id]);
        if (!account?.linked) fail(422, 'PRECONDITION_FAILED', 'Cần kết nối lại tài khoản nhận đã khóa.');
        await db.query(`INSERT INTO fintrust.lending_terms_acceptances(application_id,terms_version_id,borrower_id)
          VALUES($1,$2,$3)`, [id, versionId, session.userId]);
        const providerKey = `lending-payout:${id}`;
        await db.query(`INSERT INTO fintrust.lending_payouts
          (application_id,terms_version_id,recipient_account_id,amount_vnd,provider_key,scenario)
          VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (application_id) DO NOTHING`,
        [id, versionId, owner.payout_account_id, owner.amount_vnd, providerKey, demoControls ? options.scenario ?? 'SUCCESS' : 'SUCCESS']);
        await db.query(`UPDATE fintrust.lending_application_states SET status='PAYOUT_PENDING',
          updated_at=clock_timestamp() WHERE application_id=$1`, [id]);
        await audit(db, session.userId, stateRow.organization_id, 'LENDING_TERMS_ACCEPTED', id);
        if (stateRow.disbursement_mode==='AUTO') {
          await notifyLendingEvent(db,id,'TERMS_ACCEPTED',['BORROWER']);
          await notifyLendingEvent(db,id,'PAYOUT_PENDING',['BORROWER']);
        }
        return {expired:false};
      });
    });
    if (prepared.expired) state('Điều khoản đã hết hiệu lực. Hãy tải lại hồ sơ.');
    await resumePayout(id);
    return transaction(pool, async db => ({
      application: await applicationDtoFor(db, id, session.userId),
      receipt: await lendingReceipt(db, id)
    }));
  }

  async function terms(session, id) {
    requireBorrower(session);
    if (!uuid(id)) missing();
    if (!(await payoutsEnabled(pool, id))) return payout.terms(session, id);
    const row = await first(pool, `SELECT t.*,a.accepted_at,b.account_mask
      FROM fintrust.lending_terms_versions t
      JOIN fintrust.applications app ON app.id=t.application_id AND app.borrower_id=$2
      JOIN fintrust.bank_accounts b ON b.id=app.payout_account_id
      LEFT JOIN fintrust.lending_terms_acceptances a ON a.terms_version_id=t.id
      WHERE t.application_id=$1`, [id, session.userId]);
    if (!row) missing();
    return lendingTermsDto(row);
  }

  async function bankDecide(session, id, input, key) {
    if (!uuid(id)) missing();
    if (!(await payoutsEnabled(pool, id))) return payout.decide(session, id, input, key);
    const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
    if (Object.keys(input).length !== 3 || !['AGREE', 'DECLINE'].includes(input.decision)
      || !uuid(input.reportVersionId) || !reason || reason.length > 1000) {
      invalid('Cần quyết định, lý do và phiên bản PDF hợp lệ.');
    }
    return transaction(pool, async db => {
      const access = await reviewAccess(db, session, 'lender', id, { lock: true });
      return idempotent(db, { actor: session.userId, scope: access.applicationId, operation: 'lending.bank-decision', key,
        input: [input.decision, reason, input.reportVersionId.toLowerCase()] }, async () => {
        const row = await lendingState(db, id, true);
        if (!row.handed_off_at || (row.disbursement_mode !== 'MANUAL' && row.outcome!=='CONTRACT_FAIL')) missing();
        if (row.status !== 'PENDING_BANK_CONFIRMATION') state('Hồ sơ không còn chờ ngân hàng xác nhận.');
        await requirePdfView(db, access, input.reportVersionId.toLowerCase());
        await authorizeLendingBank(db, {
          applicationId: id, decision: input.decision, source: 'BANK_MEMBER',
          actorMemberId: access.memberId, reason
        });
        const current = await first(db, applicationQuery + ' WHERE a.id=$1', [id]);
        return applicationDto(current, { hideAssignment: true });
      });
    });
  }

  async function lenderReceipt(session, id) {
    if (!uuid(id)) missing();
    if (!(await payoutsEnabled(pool, id))) return payout.lenderReceipt(session, id);
    return transaction(pool, async db => {
      await reviewAccess(db, session, 'lender', id);
      return lendingReceipt(db, id);
    });
  }

  async function loans(session, loanId = null) {
    requireBorrower(session);
    const { rows } = await pool.query(`SELECT l.*,v.name AS package_name,o.name AS organization_name,
        stats.*,coalesce(ap.status,'FREE') AS autopay_status
      FROM fintrust.lending_loans l
      JOIN fintrust.package_versions v ON v.id=l.package_version_id
      JOIN fintrust.organizations o ON o.id=l.organization_id
      LEFT JOIN fintrust.lending_autopay_agreements ap ON ap.loan_id=l.id
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS installment_count,count(*) FILTER (WHERE i.status='PAID')::int AS paid_count,
          min(i.due_date) FILTER (WHERE i.status<>'PAID') AS next_due_date,
          coalesce(sum(i.principal_vnd) FILTER (WHERE i.status<>'PAID'),0) AS outstanding
        FROM fintrust.lending_installments i WHERE i.loan_id=l.id
      ) stats
      WHERE l.borrower_id=$1 AND ($2::uuid IS NULL OR l.id=$2) ORDER BY l.disbursed_at DESC,l.id`,
    [session.userId,loanId]);
    return rows.map(row => ({
      id: row.id, applicationId: row.application_id, packageVersionId: row.package_version_id,
      packageName: row.package_name, organizationName: row.organization_name, principalVnd: number(row.principal_vnd),
      amountVnd: number(row.principal_vnd), outstandingPrincipalVnd: number(row.outstanding),
      termMonths: row.term_months, annualInterestPct: number(row.annual_interest_pct),
      repaymentMethod: row.repayment_method, status: row.status, autopayStatus: row.autopay_status,
      disbursedAt: row.disbursed_at.toISOString(), settledAt: row.settled_at?.toISOString() ?? null,
      installmentCount: row.installment_count, paidCount: row.paid_count,
      nextDueOn: row.next_due_date == null ? null : dateString(row.next_due_date),
      nextDueDate: row.next_due_date == null ? null : dateString(row.next_due_date)
    }));
  }

  async function loan(session, id) {
    if (!uuid(id)) missing();
    const [summary] = await loans(session,id);
    if (!summary) missing();
    const installments = await pool.query(`SELECT i.*, to_jsonb(p) AS payment
      FROM fintrust.lending_installments i LEFT JOIN LATERAL (
        SELECT * FROM fintrust.lending_payments p WHERE p.installment_id=i.id
        ORDER BY (p.id=i.payment_id) DESC NULLS LAST,p.attempted_at DESC,p.id DESC LIMIT 1
      ) p ON true
      WHERE i.loan_id=$1 ORDER BY i.installment_no`, [id]);
    return { ...summary, loan: summary, installments: installments.rows.map(installmentDto) };
  }

  async function installments(session, id) {
    const detail = await loan(session, id);
    return detail.installments;
  }

  async function pay(session, loanId, installmentId, input, key, options = {}) {
    requireBorrower(session);
    if (!uuid(loanId) || !uuid(installmentId)) missing();
    if (Object.keys(input ?? {}).length) invalid('Nội dung thanh toán phải rỗng.');
    requireKey(key);
    loanId=loanId.toLowerCase();
    installmentId=installmentId.toLowerCase();
    const providerKey = `lending-payment:${sha(`${loanId}:${installmentId}:${key}`).slice(0,48)}`;
    const {payment:prepared} = await prepareInstallmentDebit(pool,session.userId,loanId,installmentId,
      'MANUAL',providerKey,demoControls ? options.scenario ?? 'SUCCESS' : 'SUCCESS');
    if (prepared && ['PENDING','UNKNOWN'].includes(prepared.status)) await resumePayment(pool,simulator,prepared.id);
    return transaction(pool, async db => {
      const payment = prepared && await first(db,'SELECT * FROM fintrust.lending_payments WHERE id=$1',[prepared.id]);
      const installment = await first(db, 'SELECT * FROM fintrust.lending_installments WHERE id=$1', [installmentId]);
      const currentLoan = await first(db, 'SELECT status FROM fintrust.lending_loans WHERE id=$1', [loanId]);
      const dto = payment ? paymentDto(payment) : null;
      return { ...dto, payment: dto,
        installment: installment ? installmentDto({...installment,payment}) : null,
        loanStatus: currentLoan?.status ?? null, receipt: dto?.receipt ?? null
      };
    });
  }

  async function autopay(session, loanId) {
    requireBorrower(session);
    if (!uuid(loanId)) missing();
    const loanRow = await first(pool, 'SELECT id FROM fintrust.lending_loans WHERE id=$1 AND borrower_id=$2',
      [loanId, session.userId]);
    if (!loanRow) missing();
    const row = await first(pool, 'SELECT a.*,p.status AS fee_status FROM fintrust.lending_autopay_agreements a LEFT JOIN fintrust.lending_payments p ON p.id=a.fee_payment_id WHERE a.loan_id=$1', [loanId]);
    return row ? {
      loanId: row.loan_id, feeVnd: number(row.fee_vnd), status: row.status,
      feeStatus: row.fee_status === 'INSUFFICIENT_FUNDS' ? 'FAILED' : row.fee_status,
      authorizationVersion: 'AUTOPAY-DEMO-1',
      authorizedAt: row.authorized_at?.toISOString() ?? null,
      cancelledAt: row.cancelled_at?.toISOString() ?? null,
      createdAt: row.created_at.toISOString()
    } : { loanId, feeVnd: 19000, status: 'FREE', feeStatus: null, authorizationVersion: null, authorizedAt: null, cancelledAt: null, createdAt: null };
  }

  async function enableAutopay(session, loanId, input, key, options = {}) {
    requireBorrower(session);
    if (!uuid(loanId)) missing();
    const modern = Object.keys(input ?? {}).length === 3 && input.feeVnd === 19000
      && input.authorizationVersion === 'AUTOPAY-DEMO-1' && input.authorized === true;
    const legacy = Object.keys(input ?? {}).length === 2 && input.authorizationAccepted === true && input.feeConfirmed === true;
    if (!modern && !legacy) {
      invalid('Cần xác nhận ủy quyền và phí AutoPay 19.000 ₫.');
    }
    requireKey(key);
    loanId = loanId.toLowerCase();
    const prepared = await transaction(pool, async db => {
      const loan = await first(db, `SELECT * FROM fintrust.lending_loans
        WHERE id=$1 AND borrower_id=$2 FOR UPDATE`,[loanId,session.userId]);
      if (!loan) missing();
      return idempotent(db,{
        actor:session.userId,scope:loanId,operation:'lending.autopay.enable',key,
        input:[19000,'AUTOPAY-DEMO-1',true]
      },async ()=>{
        if (loan.status !== 'ACTIVE') state('Khoản vay không còn hoạt động.');
        const agreement = await first(db,'SELECT status FROM fintrust.lending_autopay_agreements WHERE loan_id=$1',[loanId]);
        if (agreement?.status==='ACTIVE') return {paymentId:null};

        let payment = await first(db,`SELECT id,status FROM fintrust.lending_payments WHERE loan_id=$1
          AND kind='AUTOPAY_FEE' AND status IN ('SUCCESS','PENDING','UNKNOWN')`,[loanId]);
        if (!payment) {
          const providerKey = `lending-autopay-fee:${loanId}:${sha(key).slice(0,48)}`;
          payment = await first(db,`INSERT INTO fintrust.lending_payments
            (loan_id,application_id,borrower_id,organization_id,kind,provider_key,amount_vnd,scenario)
            VALUES($1,$2,$3,$4,'AUTOPAY_FEE',$5,19000,$6) RETURNING id,status`,
          [loanId,loan.application_id,loan.borrower_id,loan.organization_id,providerKey,
            demoControls ? options.scenario ?? 'SUCCESS' : 'SUCCESS']);
        }
        const status = payment.status==='SUCCESS' ? 'ACTIVE' : 'PENDING';
        await db.query(`INSERT INTO fintrust.lending_autopay_agreements
          (loan_id,borrower_id,organization_id,status,fee_payment_id,authorized_at)
          VALUES($1,$2,$3,$4,$5,CASE WHEN $4='ACTIVE' THEN clock_timestamp() END)
          ON CONFLICT (loan_id) DO UPDATE SET status=excluded.status,fee_payment_id=excluded.fee_payment_id,
            authorized_at=excluded.authorized_at,cancelled_at=NULL`,
        [loanId,loan.borrower_id,loan.organization_id,status,payment.id]);
        if (status==='ACTIVE') await audit(db,session.userId,loan.organization_id,'LENDING_AUTOPAY_ACTIVATED',loan.application_id);
        return {paymentId:status==='PENDING' ? payment.id : null};
      });
    });
    if (prepared.paymentId && await first(pool,`SELECT 1 FROM fintrust.lending_payments
      WHERE id=$1 AND status IN ('PENDING','UNKNOWN')`,[prepared.paymentId])) {
      await resumePayment(pool,simulator,prepared.paymentId);
    }
    return autopay(session, loanId);
  }

  async function cancelAutopay(session, loanId) {
    requireBorrower(session);
    if (!uuid(loanId)) missing();
    await transaction(pool, async db => {
      const row = await first(db, `SELECT l.id,l.application_id,l.organization_id FROM fintrust.lending_loans l
        WHERE l.id=$1 AND l.borrower_id=$2 FOR UPDATE`, [loanId, session.userId]);
      if (!row) missing();
      const updated = await first(db, `UPDATE fintrust.lending_autopay_agreements
        SET status='CANCELLED',cancelled_at=coalesce(cancelled_at,clock_timestamp())
        WHERE loan_id=$1 AND status<>'CANCELLED' RETURNING *`, [loanId]);
      if (updated) await audit(db, session.userId, row.organization_id, 'LENDING_AUTOPAY_CANCELLED', row.application_id);
    });
    return autopay(session, loanId);
  }

  async function resumePayout(applicationId) {
    const row = await first(pool,'SELECT * FROM fintrust.lending_payouts WHERE application_id=$1',[applicationId]);
    if (!row || !['PENDING','UNKNOWN'].includes(row.status)) return;
    if (!simulator) fail(503,'TEMPORARILY_UNAVAILABLE','Ngân hàng mô phỏng chưa sẵn sàng.');
    let receipt = await simulator.reconcile(row.provider_key);
    if (!receipt && row.status === 'PENDING') {
      receipt = await simulator.submit({providerKey:row.provider_key,operation:'PAYOUT',
        accountRef:opaque('account:'+row.recipient_account_id),amountVnd:number(row.amount_vnd),scenario:row.scenario ?? 'SUCCESS'});
    }
    if (receipt) await finalizePayout(pool,applicationId,receipt);
  }

  async function reconcile(session, applicationId) {
    requireAdmin(session);
    if (!uuid(applicationId)) missing();
    const access = await reviewAccess(pool, session, 'admin', applicationId);
    if (!(await first(pool,'SELECT 1 FROM fintrust.lending_payouts WHERE application_id=$1',[access.applicationId]))) missing();
    await resumePayout(access.applicationId);
    return transaction(pool, async db => ({
      application: await applicationDtoFor(db, access.applicationId),
      receipt: await lendingReceipt(db, access.applicationId)
    }));
  }

  async function recoverPending() {
    if (!simulator) return;
    const {rows:payouts} = await pool.query(`WITH ready AS (
      SELECT application_id FROM fintrust.lending_payouts WHERE status IN ('PENDING','UNKNOWN')
        AND recovery_after<=clock_timestamp() ORDER BY recovery_after,application_id LIMIT 20 FOR UPDATE SKIP LOCKED
    ) UPDATE fintrust.lending_payouts p SET recovery_after=clock_timestamp()+interval '15 seconds'
      FROM ready WHERE p.application_id=ready.application_id RETURNING p.application_id`);
    const {rows:payments} = await pool.query(`WITH ready AS (
      SELECT p.id FROM fintrust.lending_payments p WHERE p.status IN ('PENDING','UNKNOWN')
        AND p.recovery_after<=clock_timestamp() AND (p.kind<>'AUTOPAY_FEE' OR p.status='UNKNOWN'
        OR EXISTS (SELECT 1 FROM fintrust.lending_autopay_agreements a WHERE a.fee_payment_id=p.id AND a.status='PENDING'))
      ORDER BY p.recovery_after,p.id LIMIT 20 FOR UPDATE SKIP LOCKED
    ) UPDATE fintrust.lending_payments p SET recovery_after=clock_timestamp()+interval '15 seconds'
      FROM ready WHERE p.id=ready.id RETURNING p.id`);
    for (const job of [
      ...payouts.map(row=>()=>resumePayout(row.application_id)),
      ...payments.map(row=>()=>resumePayment(pool,simulator,row.id))
    ]) {
      try { await job(); }
      catch (error) { console.error('FinTrust lending recovery:',error.code ?? error.name); }
    }
  }

  async function clock() {
    const row = await first(pool, `SELECT offset_days,updated_at,fintrust.lending_business_date() AS business_date
      FROM fintrust.lending_demo_clock WHERE singleton`);
    return { offsetDays: row.offset_days, businessDate: dateString(row.business_date),
      updatedAt: row.updated_at.toISOString(), controlsEnabled: demoControls };
  }

  async function setClock(session, input) {
    requireAdmin(session);
    if (!demoControls) fail(403,'FORBIDDEN','Đồng hồ demo chỉ khả dụng khi bật cấu hình local.');
    if (Object.keys(input).length !== 1 || !Number.isInteger(input.offsetDays)
      || input.offsetDays < -3650 || input.offsetDays > 3650) invalid('Độ lệch đồng hồ demo không hợp lệ.');
    const row = await first(pool, `UPDATE fintrust.lending_demo_clock SET offset_days=$1,updated_at=clock_timestamp()
      WHERE singleton RETURNING offset_days,updated_at,fintrust.lending_business_date() AS business_date`,
    [input.offsetDays]);
    return { offsetDays: row.offset_days, businessDate: dateString(row.business_date), updatedAt: row.updated_at.toISOString() };
  }

  async function runJobs(session, input = {}) {
    requireAdmin(session);
    if (!demoControls) fail(403,'FORBIDDEN','Điều khiển job demo chỉ khả dụng khi bật cấu hình local.');
    if (Object.keys(input).some(key => !['businessDay','autopayScenario'].includes(key))
      || (input.businessDay !== undefined
      && (typeof input.businessDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.businessDay)))
      || (input.autopayScenario !== undefined
      && !['SUCCESS','FAILED','UNKNOWN','INSUFFICIENT_FUNDS'].includes(input.autopayScenario))) {
      invalid('Ngày chạy job demo không hợp lệ.');
    }
    return runLendingServicing(pool, { simulator, businessDay: input.businessDay, autopayScenario: input.autopayScenario });
  }

  async function setOrganizationLendingStatus(session, organizationId, input) {
    requireAdmin(session);
    if (!uuid(organizationId)) missing();
    const status = input.status;
    if (!['ACTIVE', 'PAUSED', 'STOPPED'].includes(status)) invalid('Trạng thái tiếp nhận không hợp lệ.');
    return transaction(pool, async db => {
      const org = await first(db, 'SELECT id,name,status,lending_status FROM fintrust.organizations WHERE id=$1 FOR UPDATE',
        [organizationId]);
      if (!org) missing();
      if (status === 'STOPPED') {
        const open = await first(db, `SELECT
            (SELECT count(*) FROM fintrust.lending_application_states s
              JOIN fintrust.applications a ON a.id=s.application_id
              WHERE a.organization_id=$1 AND s.closed_at IS NULL)::int AS applications,
            (SELECT count(*) FROM fintrust.lending_loans
              WHERE organization_id=$1 AND status='ACTIVE')::int AS loans`, [organizationId]);
        if (open.applications > 0 || open.loans > 0) {
          fail(409, 'ORGANIZATION_OBLIGATIONS_OPEN',
            'Tổ chức còn hồ sơ hoặc khoản vay đang xử lý, chưa thể dừng.');
        }
      }
      const updated = await first(db, `UPDATE fintrust.organizations SET lending_status=$2
        WHERE id=$1 RETURNING id,name,status,lending_status`, [organizationId, status]);
      await audit(db, session.userId, organizationId, `ORGANIZATION_LENDING_${status}`, organizationId);
      return { id: updated.id, name: updated.name, status: updated.status, lendingStatus: updated.lending_status };
    });
  }

  return {
    terms, accept, bankDecide, lenderReceipt, loans, loan, installments, pay, recoverPending,
    autopay, enableAutopay, cancelAutopay, reconcile, clock, setClock, runJobs,
    setOrganizationLendingStatus
  };
}

export async function expireLendingTerms(db, borrowerId = null) {
  return db.query(`UPDATE fintrust.lending_application_states s SET status='TERMS_EXPIRED',
    closed_at=clock_timestamp(),updated_at=clock_timestamp()
    FROM fintrust.lending_terms_versions t WHERE t.application_id=s.application_id
      AND s.status='AWAITING_TERMS_ACCEPTANCE' AND t.expires_at<=clock_timestamp()
      AND ($1::uuid IS NULL OR s.borrower_id=$1)`,[borrowerId]);
}

export async function runLendingServicing(pool, { simulator, businessDay = null, autopayScenario = 'SUCCESS' } = {}) {
  const day = dateString(businessDay ?? (await first(pool, 'SELECT fintrust.lending_business_date() AS day')).day);
  const loans = (await pool.query(`SELECT l.*,a.payout_account_id FROM fintrust.lending_loans l
    JOIN fintrust.applications a ON a.id=l.application_id WHERE l.status='ACTIVE' ORDER BY l.id`)).rows;
  const counts = { businessDay: day, reminders: 0, overdueProofs: 0, autopayAttempts: 0 };
  for (const loan of loans) {
    const agreement = await first(pool, 'SELECT * FROM fintrust.lending_autopay_agreements WHERE loan_id=$1', [loan.id]);
    const auto = agreement?.status === 'ACTIVE';
    const installments = (await pool.query(`SELECT * FROM fintrust.lending_installments
      WHERE loan_id=$1 AND status<>'PAID' ORDER BY installment_no`, [loan.id])).rows;
    for (const installment of installments) {
      const days = daysBetween(day, installment.due_date);
      const codes = auto
        ? { 10: 'AUTOPAY_T10', 5: 'AUTOPAY_T5', 3: 'AUTOPAY_T3', 1: 'AUTOPAY_T1', 0: 'AUTOPAY_DUE' }
        : { 3: 'FREE_T3', 1: 'FREE_T1' };
      const code = codes[days];
      if (code) counts.reminders += await createReminder(pool, loan, installment, code, day);
      if (days < 0) {
        const overdue = await transaction(pool,async db=>{
          await first(db,'SELECT id FROM fintrust.lending_loans WHERE id=$1 FOR UPDATE',[loan.id]);
          const updated=await first(db,`UPDATE fintrust.lending_installments
            SET status='OVERDUE',overdue_days=greatest(overdue_days,$2)
            WHERE id=$1 AND status<>'PAID' RETURNING id`,[installment.id,-days]);
          if (!updated) return null;
          await refreshLoanObligation(db,loan.id);
          return createOverdueProof(db,loan,installment,day,-days);
        });
        if (overdue!==null) {
          counts.overdueProofs += overdue;
          counts.reminders += await createReminder(pool,loan,installment,'LATE',day);
        }
      }
      if (auto && days === 0) {
        counts.autopayAttempts += await attemptAutopay(pool, simulator, loan, installment, autopayScenario);
      }
    }
  }
  await pool.query(`INSERT INTO fintrust.lending_daily_runs(business_day,reminders,overdue_proofs,autopay_attempts)
    VALUES($1,$2,$3,$4) ON CONFLICT (business_day) DO UPDATE SET processed_at=clock_timestamp(),
      reminders=lending_daily_runs.reminders+excluded.reminders,
      overdue_proofs=lending_daily_runs.overdue_proofs+excluded.overdue_proofs,
      autopay_attempts=lending_daily_runs.autopay_attempts+excluded.autopay_attempts`,
  [day, counts.reminders, counts.overdueProofs, counts.autopayAttempts]);
  return counts;
}

async function createReminder(pool, loan, installment, code, day) {
  return transaction(pool,async db=>{
    await first(db,'SELECT id FROM fintrust.lending_loans WHERE id=$1 FOR UPDATE',[loan.id]);
    const current=await first(db,'SELECT status FROM fintrust.lending_installments WHERE id=$1 FOR UPDATE',[installment.id]);
    if (current?.status==='PAID') return 0;
    const result = await db.query(`INSERT INTO fintrust.lending_reminders
      (loan_id,installment_id,application_id,user_id,code,business_day)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (installment_id,code,business_day) DO NOTHING RETURNING id`,
    [loan.id, installment.id, loan.application_id, loan.borrower_id, code, day]);
    await db.query(`INSERT INTO fintrust.notifications(user_id,application_id,event_key)
      VALUES($1,$2,$3) ON CONFLICT (user_id,event_key) DO NOTHING`,
    [loan.borrower_id, loan.application_id, `LENDING_REMINDER:${installment.id}:${code}:${day}`]);
    return result.rowCount;
  });
}

async function createOverdueProof(pool, loan, installment, day, overdueDays) {
  const { overdueDayProof } = await import('./lending-lifecycle-proof.mjs');
  const proof = overdueDayProof({
    installmentRef: opaque('installment:' + installment.id),
    loanRef: opaque('loan:' + loan.id),
    businessDay: day,
    overdueDays,
    overdueAmountVnd: Number(installment.amount_vnd)
  });
  const result = await pool.query(`INSERT INTO fintrust.lending_lifecycle_proofs
    (proof_key,kind,application_id,loan_id,installment_id,business_day,proof_ref,digest)
    VALUES($1,'OVERDUE_DAY',$2,$3,$4,$5,$6,$7) ON CONFLICT (proof_key) DO NOTHING`,
  [`OVERDUE_DAY:${installment.id}:${day}`, loan.application_id, loan.id, installment.id, day,
    proof.proofRef, proof.digest]);
  return result.rowCount ? 1 : 0;
}

async function attemptAutopay(pool, simulator, loan, installment, scenario) {
  if (!simulator) return 0;
  const dueDay = dateString(installment.due_date);
  const providerKey = `lending-autopay-payment:${installment.id}:${dueDay}`;
  const {payment,created} = await prepareInstallmentDebit(pool,loan.borrower_id,loan.id,installment.id,
    'AUTOPAY',providerKey,scenario);
  if (!payment || payment.kind!=='AUTOPAY' || !['PENDING','UNKNOWN'].includes(payment.status)) return 0;
  const status = await resumePayment(pool,simulator,payment.id);
  if (status==='INSUFFICIENT_FUNDS') await createReminder(pool,loan,installment,'AUTOPAY_INSUFFICIENT',dueDay);
  return created ? 1 : 0;
}
