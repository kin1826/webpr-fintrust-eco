const monthDenominator = 120_000n;
const maxMoney = BigInt(Number.MAX_SAFE_INTEGER);
export const maxLendingTermMonths = 120;

export function annualRateBps(rate) {
  const match = /^(0|[1-9][0-9]{0,2})(?:\.([0-9]{1,2})0*)?$/.exec(String(rate));
  if (!match) return null;
  const bps = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2,'0'));
  return bps <= 10_000 ? bps : null;
}

const roundHalfUp = (numerator, denominator) => (2n * numerator + denominator) / (2n * denominator);

export function commissionVnd(amountVnd) {
  if (!Number.isSafeInteger(amountVnd) || amountVnd<1) throw new RangeError('Invalid confirmed payout amount.');
  return Number(roundHalfUp(BigInt(amountVnd)*50n,10_000n));
}

export function scheduledPayments({ amountVnd, termMonths, annualInterestPct, repaymentMethod }) {
  const rate = annualRateBps(annualInterestPct);
  if (!Number.isSafeInteger(amountVnd) || !Number.isInteger(termMonths) || termMonths < 1
    || termMonths > maxLendingTermMonths || amountVnd < termMonths || rate === null
    || !['AMORTIZED_FIXED','EQUAL_PRINCIPAL'].includes(repaymentMethod)) {
    throw new RangeError('Unsupported lending demo terms.');
  }
  const amount = BigInt(amountVnd);
  const term = BigInt(termMonths);
  const monthlyRate = BigInt(rate);
  const basePrincipal = amount / term;
  const extraPrincipalPayments = amount % term;
  let fixedPayment = 0n;
  if (repaymentMethod === 'AMORTIZED_FIXED' && monthlyRate > 0n) {
    const growth = (monthDenominator+monthlyRate)**term;
    fixedPayment = roundHalfUp(amount*monthlyRate*growth,monthDenominator*(growth-monthDenominator**term));
  }
  let remaining = amount;
  return Array.from({ length: termMonths }, (_, index) => {
    const periodsLeft = term-BigInt(index)-1n;
    const interest = roundHalfUp(remaining*monthlyRate,monthDenominator);
    let principal = basePrincipal+(BigInt(index)<extraPrincipalPayments ? 1n : 0n);
    if (fixedPayment > 0n) {
      const fixedPrincipal = fixedPayment > interest ? fixedPayment-interest : 1n;
      principal = fixedPrincipal > remaining-periodsLeft ? remaining-periodsLeft : fixedPrincipal;
    }
    if (periodsLeft === 0n) principal = remaining;
    remaining -= principal;
    if (principal+interest > maxMoney) throw new RangeError('Installment exceeds the VND range.');
    return { principalVnd: Number(principal), interestVnd: Number(interest), amountVnd: Number(principal+interest) };
  });
}
