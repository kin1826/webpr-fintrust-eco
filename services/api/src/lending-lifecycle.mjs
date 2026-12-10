import { createHash } from 'node:crypto';
import { applicationDto, applicationQuery, reviewAccess } from './application-access-v02.mjs';
import { requirePdfView } from './application-reports-v02.mjs';
import { createDisbursementService } from './disbursements-v02.mjs';
import { latestFinancialState, pinLendingFinancialState } from './lending-financial-demo.mjs';
import { disbursementProof } from './lending-lifecycle-proof.mjs';
import { commissionVnd, scheduledPayments } from './lending-schedule-demo.mjs';
import { authorizeLendingBank, lendingTermsDto } from './lending-terms.mjs';
import { audit, fail, first, idempotent, invalid, missing, state, transaction, transaction as tx, uuid } from './phase04-db.mjs';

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
  const current = await first(db,
    'SELECT * FROM fintrust.lending_financial_states WHERE borrower_id=$1 ORDER BY revision DESC LIMIT 1',
    [borrowerId]);
  if (!current) return null;
  const snapshot = await first(db, 'SELECT * FROM fintrust.financial_snapshots WHERE id=$1',
    [current.bank_snapshot_id]);
  const assessment = await first(db, 'SELECT * FROM fintrust.fhs_assessments WHERE id=$1',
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
      late_installments=excluded.late_installments,observed_at=excluded.observed_at`,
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
  await refreshLoanObligation(db, loan.id);
  await db.query(`UPDATE fintrust.lending_application_states SET status='DISBURSED',
    processing_status='COMPLETE',closed_at=clock_timestamp(),updated_at=clock_timestamp()
    WHERE application_id=$1`, [applicationId]);
  await audit(db, null, stateRow.organization_id, 'LENDING_DISBURSED', applicationId);
  await notify(db, stateRow.borrower_id, applicationId, 'LOAN_DISBURSED');
  return loan;
}

async function finalizePayout(pool, applicationId, receipt) {
  return transaction(pool, async db => {
    const payout = await first(db, 'SELECT * FROM fintrust.lending_payouts WHERE application_id=$1 FOR UPDATE',
      [applicationId]);
    if (!payout) missing();
    if (payout.status === 'SUCCESS') return { status: 'SUCCESS' };
    if (receipt.status === 'UNKNOWN') {
      await db.query(`UPDATE fintrust.lending_payouts SET status='UNKNOWN' WHERE application_id=$1`,
        [applicationId]);
      await db.query(`UPDATE fintrust.lending_application_states SET status='PAYOUT_UNKNOWN',
        updated_at=clock_timestamp() WHERE application_id=$1`, [applicationId]);
      return { status: 'UNKNOWN' };
    }
    if (receipt.status !== 'SUCCESS') {
      await db.query(`UPDATE fintrust.lending_payouts SET status='FAILED' WHERE application_id=$1`,
        [applicationId]);
      await db.query(`UPDATE fintrust.lending_application_states SET status='PAYOUT_FAILED',
        updated_at=clock_timestamp() WHERE application_id=$1`, [applicationId]);
      return { status: 'FAILED' };
    }
    await settleConfirmedPayout(db, applicationId, receipt, payout);
    return { status: 'SUCCESS' };
  });
}

async function payoutsEnabled(db, applicationId) {
  return first(db, 'SELECT 1 FROM fintrust.lending_application_states WHERE application_id=$1', [applicationId]);
}

export function createLendingLifecycle(pool, { simulator, demoControls = false } = {}) {
  const payout = createDisbursementService(pool);

  async function accept(session, id, input, key, options = {}) {
    requireBorrower(session);
    if (!uuid(id)) missing();
    if (!(await payoutsEnabled(pool, id))) return payout.accept(session, id, input, key);
    if (Object.keys(input).length !== 1 || !uuid(input.termsVersionId)) invalid('Cần phiên bản điều khoản hợp lệ.');
    const versionId = input.termsVersionId.toLowerCase();
    const prepared = await transaction(pool, async db => {
      const owner = await first(db, `SELECT id,payout_account_id,amount_vnd FROM fintrust.applications
        WHERE id=$1 AND borrower_id=$2 AND submitted_at IS NOT NULL FOR UPDATE`, [id, session.userId]);
      if (!owner) missing();
      const stateRow = await lendingState(db, id, true);
      const accepted = await first(db, `SELECT t.*,a.accepted_at,b.account_mask FROM fintrust.lending_terms_versions t
        JOIN fintrust.applications app ON app.id=t.application_id
        JOIN fintrust.bank_accounts b ON b.id=app.payout_account_id
        LEFT JOIN fintrust.lending_terms_acceptances a ON a.terms_version_id=t.id
        WHERE t.application_id=$1`, [id]);
      if (accepted?.accepted_at) {
        return { existing: true, version: accepted.id };
      }
      if (!accepted || accepted.id !== versionId) state('Điều khoản đã thay đổi. Hãy tải lại hồ sơ.');
      if (new Date(accepted.expires_at).getTime() <= Date.now()) {
        await db.query(`UPDATE fintrust.lending_application_states SET status='TERMS_EXPIRED',
          closed_at=clock_timestamp(),updated_at=clock_timestamp() WHERE application_id=$1`, [id]);
        state('Điều khoản đã hết hiệu lực. Hãy tải lại hồ sơ.');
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
      [id, versionId, owner.payout_account_id, owner.amount_vnd, providerKey, options.scenario ?? 'SUCCESS']);
      await db.query(`UPDATE fintrust.lending_application_states SET status='PAYOUT_PENDING',
        updated_at=clock_timestamp() WHERE application_id=$1`, [id]);
      await audit(db, session.userId, stateRow.organization_id, 'LENDING_TERMS_ACCEPTED', id);
      return { existing: false, providerKey, amountVnd: number(owner.amount_vnd), accountId: owner.payout_account_id };
    });
    if (!prepared.existing) {
      const scenario = demoControls ? options.scenario ?? 'SUCCESS' : 'SUCCESS';
      const receipt = await simulator.submit({
        providerKey: prepared.providerKey, operation: 'PAYOUT',
        accountRef: opaque('account:' + prepared.accountId), amountVnd: prepared.amountVnd, scenario
      });
      await finalizePayout(pool, id, receipt);
    }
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
      const access = await reviewAccess(db, session, 'lender', id, { lock: true, operator: true });
      return idempotent(db, { actor: session.userId, scope: access.applicationId, operation: 'lending.bank-decision', key,
        input: [input.decision, reason, input.reportVersionId.toLowerCase()] }, async () => {
        const row = await lendingState(db, id, true);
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
    if (typeof key !== 'string' || !key.trim() || key.length > 120) invalid('Thiếu hoặc sai Idempotency-Key.');
    const prepared = await transaction(pool, async db => {
      const row = await first(db, `SELECT l.id AS loan_id,l.application_id,l.borrower_id,l.organization_id,
          i.id AS installment_id,i.status,i.amount_vnd
        FROM fintrust.lending_loans l
        JOIN fintrust.lending_installments i ON i.loan_id=l.id AND i.id=$3
        WHERE l.id=$1 AND l.borrower_id=$2 FOR UPDATE OF l,i`, [loanId, session.userId, installmentId]);
      if (!row) missing();
      if (row.status === 'PAID') return { alreadyPaid: true };
      const inflight = await first(db, `SELECT * FROM fintrust.lending_payments
        WHERE installment_id=$1 AND status IN ('PENDING','UNKNOWN')`, [installmentId]);
      if (inflight) return { existing: inflight };
      const providerKey = `lending-payment:${sha(`${loanId}:${installmentId}:${key}`).slice(0,48)}`;
      const previous = await first(db, 'SELECT * FROM fintrust.lending_payments WHERE provider_key=$1', [providerKey]);
      if (previous) return { existing: previous };
      const payment = await first(db, `INSERT INTO fintrust.lending_payments
        (loan_id,application_id,borrower_id,organization_id,installment_id,kind,provider_key,amount_vnd)
        VALUES($1,$2,$3,$4,$5,'MANUAL',$6,$7) RETURNING *`,
      [loanId, row.application_id, row.borrower_id, row.organization_id, installmentId, providerKey, row.amount_vnd]);
      await audit(db, session.userId, row.organization_id, 'LENDING_PAYMENT_REQUESTED', row.application_id);
      return { payment, amountVnd: number(row.amount_vnd) };
    });
    if (prepared.payment) {
      const scenario = demoControls ? options?.scenario ?? 'SUCCESS' : 'SUCCESS';
      const receipt = await simulator.submit({
        providerKey: prepared.payment.provider_key, operation: 'PAYMENT',
        accountRef: opaque('borrower:' + session.userId), amountVnd: prepared.amountVnd, scenario
      });
      await finalizePayment(prepared.payment.id, receipt);
    } else if (prepared.existing?.status === 'UNKNOWN') {
      const receipt = await simulator.reconcile(prepared.existing.provider_key);
      if (receipt) await finalizePayment(prepared.existing.id, receipt);
    }
    return transaction(pool, async db => {
      const payment = await first(db, 'SELECT * FROM fintrust.lending_payments WHERE loan_id=$1 AND installment_id=$2 ORDER BY attempted_at DESC,id DESC LIMIT 1',
        [loanId, installmentId]);
      const installment = await first(db, 'SELECT * FROM fintrust.lending_installments WHERE id=$1', [installmentId]);
      const currentLoan = await first(db, 'SELECT status FROM fintrust.lending_loans WHERE id=$1', [loanId]);
      const dto = payment ? paymentDto(payment) : null;
      return { ...dto, payment: dto,
        installment: installment ? installmentDto({...installment,payment}) : null,
        loanStatus: currentLoan?.status ?? null, receipt: dto?.receipt ?? null
      };
    });
  }

  async function finalizePayment(paymentId, receipt) {
    return transaction(pool, async db => {
      const payment = await first(db, 'SELECT * FROM fintrust.lending_payments WHERE id=$1 FOR UPDATE', [paymentId]);
      if (!payment) missing();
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
        await notify(db, payment.borrower_id ?? null, payment.application_id, 'LOAN_PAYMENT_SUCCEEDED');
      }
      return payment;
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
    if (typeof key !== 'string' || !key.trim() || key.length > 120) invalid('Thiếu hoặc sai Idempotency-Key.');
    const prepared = await transaction(pool, async db => {
      const row = await first(db, `SELECT l.* FROM fintrust.lending_loans l
        WHERE l.id=$1 AND l.borrower_id=$2 FOR UPDATE OF l`, [loanId, session.userId]);
      if (!row) missing();
      if (row.status !== 'ACTIVE') state('Khoản vay không còn hoạt động.');
      const agreement = await first(db, 'SELECT * FROM fintrust.lending_autopay_agreements WHERE loan_id=$1 FOR UPDATE', [loanId]);
      if (agreement?.status === 'ACTIVE') return { active: true };
      const providerKey = `lending-autopay-fee:${loanId}`;
      let payment = await first(db, 'SELECT * FROM fintrust.lending_payments WHERE provider_key=$1', [providerKey]);
      if (payment?.status === 'SUCCESS') {
        await db.query(`UPDATE fintrust.lending_autopay_agreements SET status='ACTIVE',
          authorized_at=coalesce(authorized_at,clock_timestamp()),cancelled_at=NULL,fee_payment_id=$2
          WHERE loan_id=$1`, [loanId, payment.id]);
        return { active: true };
      }
      if (!payment) {
        payment = await first(db, `INSERT INTO fintrust.lending_payments
          (loan_id,application_id,borrower_id,organization_id,kind,provider_key,amount_vnd)
          VALUES($1,$2,$3,$4,'AUTOPAY_FEE',$5,19000) RETURNING *`,
        [loanId, row.application_id, row.borrower_id, row.organization_id, providerKey]);
      }
      await db.query(`INSERT INTO fintrust.lending_autopay_agreements
        (loan_id,borrower_id,organization_id,status,fee_payment_id)
        VALUES($1,$2,$3,'PENDING',$4)
        ON CONFLICT (loan_id) DO UPDATE SET status=CASE WHEN lending_autopay_agreements.status='ACTIVE'
          THEN 'ACTIVE' ELSE 'PENDING' END,fee_payment_id=excluded.fee_payment_id,cancelled_at=NULL`,
      [loanId, row.borrower_id, row.organization_id, payment.id]);
      return { payment };
    });
    if (prepared.payment) {
      const scenario = demoControls ? options?.scenario ?? 'SUCCESS' : 'SUCCESS';
      const receipt = await simulator.submit({
        providerKey: prepared.payment.provider_key, operation: 'AUTOPAY_FEE',
        accountRef: opaque('borrower:' + session.userId), amountVnd: 19000, scenario
      });
      if (receipt.status === 'SUCCESS') {
        await transaction(pool, async db => {
          await db.query(`UPDATE fintrust.lending_payments SET status='SUCCESS',provider_reference=$2,
            confirmed_at=clock_timestamp() WHERE id=$1`, [prepared.payment.id, receipt.providerReference]);
          await db.query(`UPDATE fintrust.lending_autopay_agreements SET status='ACTIVE',
            authorized_at=clock_timestamp(),cancelled_at=NULL,fee_payment_id=$2 WHERE loan_id=$1`,
          [loanId, prepared.payment.id]);
          await audit(db, session.userId, null, 'LENDING_AUTOPAY_ACTIVATED', prepared.payment.application_id);
        });
      } else {
        await transaction(pool, async db => {
          await db.query(`UPDATE fintrust.lending_payments SET status=$2,failure_code=$3 WHERE id=$1`,
            [prepared.payment.id, receipt.status === 'INSUFFICIENT_FUNDS' ? 'INSUFFICIENT_FUNDS' : 'FAILED', receipt.status]);
        });
      }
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

  async function reconcile(session, applicationId) {
    requireAdmin(session);
    if (!uuid(applicationId)) missing();
    const access = await reviewAccess(pool, session, 'admin', applicationId);
    const payoutRow = await first(pool, 'SELECT * FROM fintrust.lending_payouts WHERE application_id=$1',
      [access.applicationId]);
    if (!payoutRow) missing();
    const receipt = await simulator.reconcile(payoutRow.provider_key);
    if (!receipt) fail(409, 'INVALID_STATE', 'Chưa có kết quả từ ngân hàng mô phỏng.');
    await finalizePayout(pool, access.applicationId, receipt);
    return transaction(pool, async db => ({
      application: await applicationDtoFor(db, access.applicationId),
      receipt: await lendingReceipt(db, access.applicationId)
    }));
  }

  async function clock() {
    const row = await first(pool, `SELECT offset_days,updated_at,fintrust.lending_business_date() AS business_date
      FROM fintrust.lending_demo_clock WHERE singleton`);
    return { offsetDays: row.offset_days, businessDate: dateString(row.business_date),
      updatedAt: row.updated_at.toISOString(), controlsEnabled: demoControls };
  }

  async function setClock(session, input) {
    requireAdmin(session);
    if (Object.keys(input).length !== 1 || !Number.isInteger(input.offsetDays)
      || input.offsetDays < -3650 || input.offsetDays > 3650) invalid('Độ lệch đồng hồ demo không hợp lệ.');
    const row = await first(pool, `UPDATE fintrust.lending_demo_clock SET offset_days=$1,updated_at=clock_timestamp()
      WHERE singleton RETURNING offset_days,updated_at,fintrust.lending_business_date() AS business_date`,
    [input.offsetDays]);
    return { offsetDays: row.offset_days, businessDate: dateString(row.business_date), updatedAt: row.updated_at.toISOString() };
  }

  async function runJobs(session, input = {}) {
    requireAdmin(session);
    if (Object.keys(input).some(key => !['businessDay','autopayScenario'].includes(key))
      || (input.businessDay !== undefined
      && (typeof input.businessDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.businessDay)))
      || (input.autopayScenario !== undefined
      && !['SUCCESS','FAILED','INSUFFICIENT_FUNDS'].includes(input.autopayScenario))) {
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
    terms, accept, bankDecide, lenderReceipt, loans, loan, installments, pay,
    autopay, enableAutopay, cancelAutopay, reconcile, clock, setClock, runJobs,
    setOrganizationLendingStatus
  };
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
      if (days < 0 && installment.status !== 'OVERDUE') {
        await pool.query(`UPDATE fintrust.lending_installments SET status='OVERDUE',overdue_days=greatest(1,$2)
          WHERE id=$1 AND status='DUE'`, [installment.id, -days]);
      } else if (days < 0) {
        await pool.query(`UPDATE fintrust.lending_installments SET overdue_days=greatest(overdue_days,$2)
          WHERE id=$1`, [installment.id, -days]);
      }
      if (days < 0) {
        counts.overdueProofs += await createOverdueProof(pool, loan, installment, day, -days);
        counts.reminders += await createReminder(pool, loan, installment, 'LATE', day);
      }
      if (auto && days === 0) {
        counts.autopayAttempts += await attemptAutopay(pool, simulator, loan, installment, agreement, autopayScenario);
      }
    }
    await refreshLoanObligationStandalone(pool, loan.id);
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
  const result = await pool.query(`INSERT INTO fintrust.lending_reminders
    (loan_id,installment_id,application_id,user_id,code,business_day)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (installment_id,code,business_day) DO NOTHING RETURNING id`,
  [loan.id, installment.id, loan.application_id, loan.borrower_id, code, day]);
  if (!result.rowCount) return 0;
  await pool.query(`INSERT INTO fintrust.notifications(user_id,application_id,event_key)
    VALUES($1,$2,$3) ON CONFLICT (user_id,event_key) DO NOTHING`,
  [loan.borrower_id, loan.application_id, `LENDING_REMINDER:${installment.id}:${code}:${day}`]);
  return 1;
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

async function attemptAutopay(pool, simulator, loan, installment, agreement, scenario = 'SUCCESS') {
  if (!simulator) return 0;
  const providerKey = `lending-autopay-payment:${installment.id}:${installment.due_date}`;
  const existing = await first(pool, 'SELECT * FROM fintrust.lending_payments WHERE provider_key=$1', [providerKey]);
  if (existing) return 0;
  const payment = await first(pool, `INSERT INTO fintrust.lending_payments
    (loan_id,application_id,borrower_id,organization_id,installment_id,kind,provider_key,amount_vnd)
    VALUES($1,$2,$3,$4,$5,'AUTOPAY',$6,$7) RETURNING *`,
  [loan.id, loan.application_id, loan.borrower_id, loan.organization_id, installment.id, providerKey, installment.amount_vnd]);
  const receipt = await simulator.submit({
    providerKey, operation: 'PAYMENT', accountRef: opaque('borrower:' + loan.borrower_id),
    amountVnd: Number(installment.amount_vnd), scenario
  });
  if (receipt.status === 'SUCCESS') {
    await transaction(pool, async db => {
      await db.query(`UPDATE fintrust.lending_payments SET status='SUCCESS',provider_reference=$2,
        confirmed_at=clock_timestamp() WHERE id=$1`, [payment.id, receipt.providerReference]);
      await db.query(`UPDATE fintrust.lending_installments SET status='PAID',paid_at=clock_timestamp(),
        paid_amount_vnd=$2,payment_id=$3 WHERE id=$1`, [installment.id, payment.amount_vnd, payment.id]);
      const remaining = await first(db, `SELECT count(*)::int AS count FROM fintrust.lending_installments
        WHERE loan_id=$1 AND status<>'PAID'`, [loan.id]);
      if (remaining.count === 0) {
        await db.query("UPDATE fintrust.lending_loans SET status='SETTLED',settled_at=clock_timestamp() WHERE id=$1",
          [loan.id]);
      }
      await audit(db, null, loan.organization_id, 'LENDING_AUTOPAY_PAYMENT_SUCCEEDED', loan.application_id);
      await notify(db, loan.borrower_id, loan.application_id, 'LOAN_AUTOPAY_SUCCEEDED');
    });
    return 1;
  }
  await pool.query(`UPDATE fintrust.lending_payments SET status=$2,failure_code=$3 WHERE id=$1`,
    [payment.id, receipt.status === 'INSUFFICIENT_FUNDS' ? 'INSUFFICIENT_FUNDS' : 'FAILED', receipt.status]);
  if (receipt.status === 'INSUFFICIENT_FUNDS') {
    await createReminder(pool, loan, installment, 'AUTOPAY_INSUFFICIENT', installment.due_date);
  }
  return 1;
}

async function refreshLoanObligationStandalone(pool, loanId) {
  const loan = await first(pool, 'SELECT * FROM fintrust.lending_loans WHERE id=$1', [loanId]);
  if (!loan) return null;
  const totals = await first(pool, `SELECT
      coalesce(sum(principal_vnd) FILTER (WHERE status<>'PAID'),0)::bigint AS outstanding,
      coalesce(max(overdue_days) FILTER (WHERE status<>'PAID'),0)::bigint AS active_overdue_days,
      count(*) FILTER (WHERE overdue_days>0)::bigint AS late_installments,
      coalesce(max(amount_vnd) FILTER (WHERE status<>'PAID'),0)::bigint AS monthly
    FROM fintrust.lending_installments WHERE loan_id=$1`, [loanId]);
  const settled = loan.status === 'SETTLED';
  await pool.query(`INSERT INTO fintrust.lending_obligation_sources
      (borrower_id,source,source_ref,canonical_ref,outstanding_vnd,monthly_obligation_vnd,scoring_payment_vnd,
       active_overdue_days,late_installments,observed_at)
    VALUES($1,'FINTRUST',$2,$3,$4,$5,$5,$6,$7,clock_timestamp())
    ON CONFLICT (borrower_id,source,source_ref) DO UPDATE SET
      outstanding_vnd=excluded.outstanding_vnd,monthly_obligation_vnd=excluded.monthly_obligation_vnd,
      scoring_payment_vnd=excluded.scoring_payment_vnd,active_overdue_days=excluded.active_overdue_days,
      late_installments=excluded.late_installments,observed_at=excluded.observed_at`,
  [loan.borrower_id, loan.id, `fintrust:${loan.id}`,
    settled ? 0 : number(totals.outstanding), settled ? 0 : number(totals.monthly),
    settled ? 0 : number(totals.active_overdue_days), number(totals.late_installments)]);
  const current = await first(pool,
    'SELECT * FROM fintrust.lending_financial_states WHERE borrower_id=$1 ORDER BY revision DESC LIMIT 1',
    [loan.borrower_id]);
  if (!current) return null;
  const snapshot = await first(pool, 'SELECT * FROM fintrust.financial_snapshots WHERE id=$1', [current.bank_snapshot_id]);
  const assessment = await first(pool, 'SELECT * FROM fintrust.fhs_assessments WHERE id=$1', [current.assessment_id]);
  if (!snapshot || !assessment) return null;
  return tx(pool, db => pinLendingFinancialState(db, loan.borrower_id, snapshot, assessment));
}
