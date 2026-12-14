export const currentScoreModel = 'FTS-DEMO-0.2';
const maxVnd = BigInt(Number.MAX_SAFE_INTEGER);
const points = [100, 85, 65, 40, 0];
const insufficient = { status:'INSUFFICIENT_DATA', score:null };

function money(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  if (typeof value === 'string' && /^(0|[1-9][0-9]{0,15})$/.test(value) && BigInt(value) <= maxVnd) return BigInt(value);
  return null;
}

export function normalizeFourFactorInput(input) {
  const history = input?.monthlyIncomeHistoryVnd;
  return {
    monthlyIncomeHistoryVnd: Array.isArray(history) && history.length === 6
      ? history.map(value => money(value)?.toString() ?? null) : null,
    monthlyExpenseExcludingDebtVnd: money(input?.monthlyExpenseExcludingDebtVnd)?.toString() ?? null,
    monthlyEssentialExpenseVnd: money(input?.monthlyEssentialExpenseVnd)?.toString() ?? null,
    reserveBalanceVnd: money(input?.reserveBalanceVnd)?.toString() ?? null,
    monthlyDebtPaymentVnd: money(input?.monthlyDebtPaymentVnd)?.toString() ?? null
  };
}

function grade(thresholds, meets) {
  const index = thresholds.findIndex(meets);
  return points[index < 0 ? 4 : index];
}

export function calculateFourFactor(input) {
  const normalized = normalizeFourFactorInput(input);
  const { monthlyIncomeHistoryVnd: history, ...facts } = normalized;
  if (!history || history.includes(null) || Object.values(facts).includes(null)) return insufficient;
  const values = history.map(BigInt);
  const incomeSum = values.reduce((sum, value) => sum + value, 0n);
  const essentials = BigInt(facts.monthlyEssentialExpenseVnd);
  const spend = BigInt(facts.monthlyExpenseExcludingDebtVnd);
  const reserve = BigInt(facts.reserveBalanceVnd);
  const payment = BigInt(facts.monthlyDebtPaymentVnd);
  if (incomeSum === 0n || essentials === 0n || spend < essentials) return insufficient;

  const months = 6n;
  const variance = months * values.reduce((sum,value) => sum + value * value, 0n) - incomeSum * incomeSum;
  const debt = payment * months;
  const surplus = incomeSum - (spend + payment) * months;
  const repaymentCapacity = grade([15n,25n,35n,50n], limit => 100n * debt <= limit * incomeSum);
  const savings = grade([25n,15n,5n,0n], limit => 100n * surplus >= limit * incomeSum);
  const reserveScore = grade([12n,6n,2n,1n], limit => 2n * reserve >= limit * essentials);
  const incomeStability = grade([5n,15n,30n,50n], limit => 10000n * variance <= limit * limit * incomeSum * incomeSum);
  // Retain the legacy cash-flow rule as a separate package condition.
  const cashSurplus = incomeSum - essentials * months - debt;
  const rawCash = cashSurplus > 0n ? cashSurplus * 200n / incomeSum : 0n;
  const cashFlow = Number(rawCash > 100n ? 100n : rawCash);
  const score = Math.floor((30 * repaymentCapacity + 25 * savings + 25 * reserveScore + 20 * incomeStability + 50) / 100);
  return {
    status:'READY', score, components:{ cashFlow, repaymentCapacity, savings, reserve:reserveScore, incomeStability },
    metrics:{
      dtiPct:100 * Number(debt) / Number(incomeSum),
      srPct:100 * Number(surplus) / Number(incomeSum),
      efMonths:Number(reserve) / Number(essentials),
      cvPct:100 * Math.sqrt(Number(variance)) / Number(incomeSum)
    }
  };
}

export function financialComponents(row) {
  return {
    cashFlow:row.cash_flow_score, repaymentCapacity:row.repayment_capacity_score,
    savings:row.savings_score ?? row.lookup_components?.savings ?? null,
    reserve:row.reserve_score ?? row.lookup_components?.reserve ?? null,
    incomeStability:row.income_stability_score ?? null
  };
}
