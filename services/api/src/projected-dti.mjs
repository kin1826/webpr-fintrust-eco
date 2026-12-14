export const projectedDtiFormula = '(Nghĩa vụ hiện tại + Tiền trả kỳ đầu của khoản vay mới) ÷ Thu nhập tháng đã xác minh × 100%';

export function verifiedIncomeTotal(ftsInputs) {
  const history = ftsInputs?.monthlyIncomeHistoryVnd;
  if (!Array.isArray(history) || history.length !== 6
    || history.some(value=>typeof value !== 'string' || !/^(0|[1-9][0-9]{0,15})$/.test(value) || BigInt(value) > BigInt(Number.MAX_SAFE_INTEGER))) return null;
  return history.reduce((sum,value)=>sum+BigInt(value),0n).toString();
}

export function dtiPercent(bps) {
  const value = BigInt(bps);
  const fraction = (value % 100n).toString().padStart(2,'0');
  return `${value / 100n},${fraction}%`;
}

export function projectedDti(request, maxBps) {
  if (maxBps == null) return null;
  const income = request?.verified_income_six_month_total_vnd;
  const limit = dtiPercent(maxBps);
  if (income == null || BigInt(income) === 0n) {
    return { formula:projectedDtiFormula, actual:null, limit, comparison:'DATA_REQUIRED' };
  }
  const { current_monthly_obligation_vnd, proposed_monthly_payment_vnd } = request.snapshot;
  const denominator = BigInt(income);
  const numerator = (BigInt(current_monthly_obligation_vnd) + BigInt(proposed_monthly_payment_vnd)) * 60_000n;
  const displayed = (2n * numerator + denominator) / (2n * denominator);
  const comparison = numerator > BigInt(maxBps) * denominator ? 'FAIL' : 'PASS';
  const roundedToLimit = comparison === 'FAIL' && displayed === BigInt(maxBps);
  return {
    formula:projectedDtiFormula, actual:dtiPercent(displayed), limit, comparison, roundedToLimit
  };
}
