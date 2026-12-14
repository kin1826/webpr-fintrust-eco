import { first } from './phase04-db.mjs';
import { mergeObligations } from './lending-financial-demo.mjs';
import { scoreModel, scoreWithMonthlyPayment } from './score-engine-v04.mjs';
import { calculateFourFactor, currentScoreModel } from './score-engine-fts.mjs';

const safeAmount = value => Number.isSafeInteger(value) && value>=0;
const safeScore = value => Number.isInteger(value) && value>=0 && value<=100;
const sameDebt = (a,b)=>['outstandingVnd','monthlyObligationVnd','scoringPaymentVnd',
  'activeOverdueDays','lateInstallments'].every(key=>a[key]===b[key]);

// An institution verifies an aggregate value. Replacing that estimate avoids
// summing duplicated salary transfers or expenses already in the baseline.
export function combineLookupObservations(baseline, observed, bankId, observedAt) {
  const modern = baseline.model_version === currentScoreModel;
  const fields=[];
  const components={ ...baseline.lookup_components };
  let income;
  let expenses;
  let ftsInputs = null;
  if (modern) {
    const pinned = baseline.fts_inputs;
    ftsInputs = { ...pinned };
    const window = pinned.windowEndMonth;
    const history = observed.income?.monthlyIncomeHistoryVnd;
    if (observed.income?.windowEndMonth === window && Array.isArray(history) && history.length === 6
      && history.every(safeAmount) && history.some(value=>value>0)
      && history.some((value,index) => String(value)!==pinned.monthlyIncomeHistoryVnd[index])) {
      ftsInputs.monthlyIncomeHistoryVnd=history.map(String);
      fields.push('income');
    }
    const observation=observed.expenses;
    const essential=observation?.monthlyEssentialExpenseVnd;
    const spend=observation?.monthlyExpenseExcludingDebtVnd;
    if (observation?.windowEndMonth === window && safeAmount(essential) && essential>0 && safeAmount(spend) && spend>=essential
      && (String(essential)!==pinned.monthlyEssentialExpenseVnd || String(spend)!==pinned.monthlyExpenseExcludingDebtVnd)) {
      ftsInputs.monthlyEssentialExpenseVnd=String(essential);
      ftsInputs.monthlyExpenseExcludingDebtVnd=String(spend);
      fields.push('expenses');
    }
    const reserve=observed.reserve?.reserveBalanceVnd;
    if (safeAmount(reserve) && String(reserve)!==pinned.reserveBalanceVnd) {
      ftsInputs.reserveBalanceVnd=String(reserve);
      fields.push('reserve');
    }
  } else {
    const incomeBefore=BigInt(baseline.synthetic_inputs.monthlyIncomeVnd);
    const expensesBefore=BigInt(baseline.synthetic_inputs.monthlyEssentialExpenseVnd);
    income=safeAmount(observed.income?.monthlyIncomeVnd) && observed.income.monthlyIncomeVnd>0
      ? BigInt(observed.income.monthlyIncomeVnd) : incomeBefore;
    expenses=safeAmount(observed.expenses?.monthlyEssentialExpenseVnd)
      ? BigInt(observed.expenses.monthlyEssentialExpenseVnd) : expensesBefore;
    if (income!==incomeBefore) fields.push('income');
    if (expenses!==expensesBefore) fields.push('expenses');

    for (const key of ['savings','reserve']) {
      const score=observed[key]?.score;
      if (safeScore(score) && score!==components[key]) {
        components[key]=score;
        fields.push(key);
      }
    }

  }

  let items=baseline.source_items.flatMap(item=>item.observations);
  const debt=observed.debt;
  const history=observed.paymentHistory;
  const canonicalRef=debt?.canonicalRef??history?.canonicalRef;
  const known=items.find(item=>item.canonicalRef===canonicalRef);
  const paymentKnown=history?.canonicalRef===canonicalRef && safeAmount(history?.activeOverdueDays)
    && safeAmount(history?.lateInstallments) && (history.activeOverdueDays===0 || history.lateInstallments>0);
  const debtKnown=debt && safeAmount(debt.outstandingVnd) && safeAmount(debt.monthlyObligationVnd)
    && Number.isInteger(debt.remainingMonths) && (debt.outstandingVnd===0 ? debt.remainingMonths===0 : debt.remainingMonths>0);
  if (typeof canonicalRef==='string' && canonicalRef && canonicalRef.length<=160 && (debtKnown || known) && (paymentKnown || known)) {
    const item={
      source:'BANK', sourceRef:`lookup:${bankId}:${canonicalRef}`, canonicalRef, observedAt,
      outstandingVnd:debtKnown?debt.outstandingVnd:known.outstandingVnd,
      monthlyObligationVnd:debtKnown?debt.monthlyObligationVnd:known.monthlyObligationVnd,
      scoringPaymentVnd:debtKnown?(debt.remainingMonths?Math.ceil(debt.outstandingVnd/debt.remainingMonths):0):known.scoringPaymentVnd,
      activeOverdueDays:paymentKnown?history.activeOverdueDays:known.activeOverdueDays,
      lateInstallments:paymentKnown?history.lateInstallments:known.lateInstallments
    };
    if ((!known || !sameDebt(known,item)) && !items.some(candidate=>candidate.canonicalRef===canonicalRef && candidate.source==='FINTRUST')) {
      items=items.filter(candidate=>candidate.canonicalRef!==canonicalRef).concat(item);
      if (debtKnown) fields.push('debt');
      if (paymentKnown) fields.push('paymentHistory');
    }
  }

  const totals=mergeObligations(items);
  if (ftsInputs) ftsInputs.monthlyDebtPaymentVnd=String(totals.monthlyObligationVnd);
  const score=ftsInputs ? calculateFourFactor(ftsInputs) : scoreWithMonthlyPayment(income,expenses,BigInt(totals.scoringPaymentVnd));
  return { totals, score, components, fields, ftsInputs };
}

export async function createLookupFinancialSnapshot(db, application, lookup) {
  await first(db,'SELECT user_id FROM fintrust.borrowers WHERE user_id=$1 FOR UPDATE',[application.borrower_id]);
  const baseline=await first(db,`SELECT f.*,s.synthetic_inputs,
      least(bc.expires_at,ac.expires_at,sc.expires_at,l.expires_at) AS authorised_until
    FROM fintrust.lending_financial_states f
    JOIN fintrust.financial_snapshots s ON s.id=f.bank_snapshot_id
    JOIN fintrust.applications a ON a.id=$3
    JOIN fintrust.bank_accounts bank ON bank.id=s.bank_account_id AND bank.linked
    JOIN fintrust.consents bc ON bc.id=s.bank_read_consent_id AND bc.revoked_at IS NULL
    JOIN fintrust.consents ac ON ac.id=a.assessment_consent_id AND ac.revoked_at IS NULL
    JOIN fintrust.consents sc ON sc.id=a.sharing_consent_id AND sc.revoked_at IS NULL
    JOIN fintrust.lending_lookup_requests l ON l.id=$4 AND l.application_id=a.id
      AND l.data_model_version=f.model_version AND l.consent_status='GRANTED'
    WHERE f.borrower_id=$1 AND f.revision=$2`,
  [application.borrower_id,application.borrower_revision,application.application_id,lookup.id]);
  if (!baseline || +baseline.authorised_until<=Date.now()+1000) {
    return { status:'EXPIRED',reason:'Quyền sử dụng dữ liệu đã hết hiệu lực trước khi có thể tính lại điểm.' };
  }
  const {totals,score,components,fields,ftsInputs}=combineLookupObservations(baseline,lookup.observations,lookup.bank_id,lookup.resolved_at.toISOString());
  if (!fields.length || score.status!=='READY') return { status:'NO_DATA',reason:'Dữ liệu nhận được đã có trong bản chụp hoặc chưa đủ để điều chỉnh.' };
  const latest=await first(db,`SELECT revision FROM fintrust.lending_financial_states
    WHERE borrower_id=$1 ORDER BY revision DESC LIMIT 1`,[application.borrower_id]);
  if (latest.revision!==baseline.revision) {
    return { status:'FAILED',reason:'Dữ liệu tài chính đã thay đổi trong lúc tra cứu. Hồ sơ cần thẩm định lại.' };
  }
  const revision=(BigInt(latest.revision)+1n).toString();
  await db.query(`INSERT INTO fintrust.lending_financial_states
    (borrower_id,revision,bank_snapshot_id,assessment_id,model_version,source_items,outstanding_vnd,monthly_obligation_vnd,
     active_overdue_days,late_installments,cash_flow_score,repayment_capacity_score,fts_total,lookup_request_id,lookup_components,
     savings_score,reserve_score,income_stability_score,fts_inputs,fts_metrics)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
  [application.borrower_id,revision,baseline.bank_snapshot_id,baseline.assessment_id,baseline.model_version??scoreModel,JSON.stringify(totals.provenance),
    totals.outstandingVnd,totals.monthlyObligationVnd,totals.activeOverdueDays,totals.lateInstallments,
    score.components.cashFlow,score.components.repaymentCapacity,score.score,lookup.id,components,
    score.components.savings??null,score.components.reserve??null,score.components.incomeStability??null,ftsInputs,score.metrics??null]);
  const updated=await db.query(`UPDATE fintrust.lending_application_states
    SET borrower_revision=$2,snapshot_issued_at=date_trunc('second',statement_timestamp()),
      snapshot_expires_at=least(date_trunc('second',$3::timestamptz),date_trunc('second',statement_timestamp())+interval '900 seconds'),
      processing_status='QUEUED',updated_at=clock_timestamp()
    WHERE application_id=$1 AND borrower_revision=$4 AND outcome IS NULL`,
  [application.application_id,revision,baseline.authorised_until,baseline.revision]);
  if (!updated.rowCount) throw Error('LOOKUP_APPLICATION_CHANGED');
  await db.query(`UPDATE fintrust.lending_lookup_requests SET added_fields=$2,consumed_at=clock_timestamp()
    WHERE id=$1`,[lookup.id,fields]);
  return {status:'COMPLETED',revision};
}
