import { first, fail } from './phase04-db.mjs';
import { normalizeScoreInput, scoreWithMonthlyPayment } from './score-engine-v04.mjs';
import { calculateFourFactor, currentScoreModel, normalizeFourFactorInput } from './score-engine-fts.mjs';

const maxVnd = Number.MAX_SAFE_INTEGER;
const maxU32 = 0xffffffff;
const moneyFields = ['outstandingVnd','monthlyObligationVnd','scoringPaymentVnd'];
const fields = [...moneyFields, 'activeOverdueDays', 'lateInstallments'];
const unavailable = () => fail(422,'PRECONDITION_FAILED','Cần dữ liệu nghĩa vụ mô phỏng đã xác nhận để nộp hồ sơ.');
const textOrder = (a,b) => (a<b ? -1 : a>b ? 1 : 0);

export function mergeObligations(items) {
  const bySource = new Map();
  const byDebt = new Map();
  for (const item of items) {
    const { source, sourceRef, canonicalRef, observedAt } = item;
    if (!['BANK','FINTRUST'].includes(source) || typeof sourceRef !== 'string' || !sourceRef
      || typeof canonicalRef !== 'string' || !canonicalRef || !observedAt
      || moneyFields.some(field => !Number.isSafeInteger(item[field]) || item[field]<0)
      || fields.slice(3).some(field => !Number.isInteger(item[field]) || item[field]<0 || item[field]>maxU32)
      || (item.activeOverdueDays>0 && item.lateInstallments===0)) unavailable();
    const key = `${source}:${sourceRef}`;
    const earlier = bySource.get(key);
    if (earlier) {
      if (earlier.canonicalRef !== canonicalRef || fields.some(field => earlier[field] !== item[field])) unavailable();
      continue;
    }
    bySource.set(key,item);
    const debt = byDebt.get(canonicalRef) ?? [];
    debt.push(item);
    byDebt.set(canonicalRef,debt);
  }
  const totals = { outstandingVnd:0, monthlyObligationVnd:0, scoringPaymentVnd:0, activeOverdueDays:0, lateInstallments:0 };
  const provenance = [...byDebt].sort(([a],[b])=>textOrder(a,b)).map(([canonicalRef, debt]) => {
    debt.sort((a,b)=>textOrder(b.source,a.source)||textOrder(a.sourceRef,b.sourceRef));
    const primary = debt[0];
    if (debt.some(item=>item.source===primary.source && fields.some(field=>item[field]!==primary[field]))) unavailable();
    for (const field of moneyFields) {
      totals[field] += primary[field];
      if (totals[field]>maxVnd) unavailable();
    }
    totals.activeOverdueDays = Math.max(totals.activeOverdueDays,primary.activeOverdueDays);
    totals.lateInstallments += primary.lateInstallments;
    if (totals.lateInstallments>maxU32) unavailable();
    return { canonicalRef, selectedSource: primary.source, selectedRef: primary.sourceRef, observations: debt };
  });
  return { ...totals, provenance };
}

async function externalObligation(db, snapshot, input) {
  const synthetic = snapshot.synthetic_inputs;
  let bank = synthetic;
  if (!Object.hasOwn(synthetic,'externalObligationRef')) {
    // Old v0.4 links only pinned the scenario ID and model inputs.
    bank = await first(db,`SELECT a.demo_account_ref AS "externalObligationRef",
        scenario.monthly_debt_payment_vnd AS "monthlyDebtPaymentVnd",
        scenario.payment_status AS "paymentStatus", scenario.payment_history_days_late AS "paymentHistoryDaysLate"
      FROM fintrust.bank_accounts a JOIN fintrust.synthetic_financial_scenarios scenario
        ON scenario.code=$2 AND scenario.version::text=$3
      WHERE a.id=$1`,[snapshot.account_id,synthetic.scenarioCode,String(synthetic.datasetVersion)]);
  }
  if (!bank || !Array.isArray(bank.paymentHistoryDaysLate) || bank.paymentHistoryDaysLate.some(days =>
    !Number.isInteger(days) || days<0) || !bank.paymentStatus || bank.paymentStatus==='UNKNOWN'
    || bank.monthlyDebtPaymentVnd==null) unavailable();
  const lastPeriod = bank.paymentHistoryDaysLate.at(-1);
  if (bank.paymentStatus==='OVERDUE' && (!lastPeriod || lastPeriod<1)) unavailable();
  const debt = BigInt(input.outstandingDebtVnd);
  const months = BigInt(input.remainingDebtMonths);
  const scoringPayment = input.hasDebt ? (debt+months-1n)/months : 0n;
  return {
    source:'BANK', sourceRef:bank.externalObligationRef, canonicalRef:`bank:${bank.externalObligationRef}`,
    outstandingVnd:Number(debt), monthlyObligationVnd:Number(bank.monthlyDebtPaymentVnd), scoringPaymentVnd:Number(scoringPayment),
    activeOverdueDays:bank.paymentStatus==='OVERDUE' ? lastPeriod : 0,
    lateInstallments:bank.paymentHistoryDaysLate.filter(days=>days>0).length,
    observedAt:snapshot.captured_at.toISOString()
  };
}

export function latestFinancialState(db, borrower, snapshotId) {
  return first(db,`SELECT * FROM fintrust.lending_financial_states
    WHERE borrower_id=$1 AND lookup_request_id IS NULL
      AND ($2::uuid IS NULL OR bank_snapshot_id=$2) ORDER BY revision DESC LIMIT 1`,
  [borrower,snapshotId ?? null]);
}

export async function snapshotObligations(db, borrower, snapshot, input) {
  const { rows } = await db.query(`SELECT source,source_ref AS "sourceRef",canonical_ref AS "canonicalRef",
      outstanding_vnd AS "outstandingVnd",monthly_obligation_vnd AS "monthlyObligationVnd",
      scoring_payment_vnd AS "scoringPaymentVnd",active_overdue_days AS "activeOverdueDays",
      late_installments AS "lateInstallments",observed_at
    FROM fintrust.lending_obligation_sources WHERE borrower_id=$1`,[borrower]);
  const local = rows.map(({ observed_at, ...item })=>({
    ...item,...Object.fromEntries(fields.map(field=>[field,Number(item[field])])),observedAt:observed_at.toISOString()
  }));
  return mergeObligations([await externalObligation(db,snapshot,input),...local]);
}

// Call while holding the borrower row lock. FinTrust settlement and repayment
// can reuse this entry point after updating the provider's confirmed facts.
export async function pinLendingFinancialState(db, borrower, snapshot, assessment) {
  const input = normalizeScoreInput(snapshot.synthetic_inputs);
  if (input.monthlyIncomeVnd===null || input.monthlyIncomeVnd==='0' || input.monthlyEssentialExpenseVnd===null
    || input.outstandingDebtVnd===null || input.remainingDebtMonths===null || input.hasDebt===null
    || (input.hasDebt && input.remainingDebtMonths===0)) unavailable();
  const merged = await snapshotObligations(db,borrower,snapshot,input);
  const model = assessment.model_version;
  const ftsInputs = model === currentScoreModel ? {
    ...normalizeFourFactorInput({ ...snapshot.synthetic_inputs, monthlyDebtPaymentVnd:merged.monthlyObligationVnd }),
    windowEndMonth:snapshot.synthetic_inputs.windowEndMonth
  } : null;
  const score = ftsInputs ? calculateFourFactor(ftsInputs)
    : scoreWithMonthlyPayment(BigInt(input.monthlyIncomeVnd),BigInt(input.monthlyEssentialExpenseVnd),BigInt(merged.scoringPaymentVnd));
  if (score.status !== 'READY') unavailable();
  const state = await first(db,`SELECT revision,bank_snapshot_id,assessment_id,lookup_request_id,source_items=$2::jsonb AS same_sources
    FROM fintrust.lending_financial_states WHERE borrower_id=$1 ORDER BY revision DESC LIMIT 1`,
  [borrower,JSON.stringify(merged.provenance)]);
  if (state?.bank_snapshot_id===snapshot.id && state.assessment_id===assessment.id
    && state.lookup_request_id===null && state.same_sources) {
    return latestFinancialState(db,borrower,snapshot.id);
  }
  const revision = (BigInt(state?.revision ?? 0)+1n).toString();
  return first(db,`INSERT INTO fintrust.lending_financial_states
    (borrower_id,revision,bank_snapshot_id,assessment_id,model_version,source_items,outstanding_vnd,monthly_obligation_vnd,
     active_overdue_days,late_installments,cash_flow_score,repayment_capacity_score,fts_total,
     savings_score,reserve_score,income_stability_score,fts_inputs,fts_metrics)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
  [borrower,revision,snapshot.id,assessment.id,model,JSON.stringify(merged.provenance),merged.outstandingVnd,
    merged.monthlyObligationVnd,merged.activeOverdueDays,merged.lateInstallments,score.components.cashFlow,
    score.components.repaymentCapacity,score.score,score.components.savings??null,score.components.reserve??null,
    score.components.incomeStability??null,ftsInputs,score.metrics??null]);
}
