import type { V2PublicPackage, V2RepaymentMethod } from '../types/v2Phase04';

export interface V2PaymentEstimate {
  repaymentMethod: V2RepaymentMethod;
  amountVnd: number;
  termMonths: number;
  annualInterestPct: number;
  firstMonthVnd: number;
  lastMonthVnd: number;
  totalInterestVnd: number;
  totalPaidVnd: number;
}

export function estimateV2Payment(
  pkg: Pick<
    V2PublicPackage,
    | 'minAmountVnd'
    | 'maxAmountVnd'
    | 'minTermMonths'
    | 'maxTermMonths'
    | 'annualInterestPct'
    | 'repaymentMethod'
  >,
  amountVnd: number,
  termMonths: number,
):
  | { ok: true; data: V2PaymentEstimate }
  | { ok: false; message: string; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};

  if (
    !Number.isFinite(amountVnd) ||
    amountVnd < pkg.minAmountVnd ||
    amountVnd > pkg.maxAmountVnd
  ) {
    fieldErrors.amountVnd = `Số tiền vay cần nằm trong khoảng ${pkg.minAmountVnd.toLocaleString('vi-VN')} – ${pkg.maxAmountVnd.toLocaleString('vi-VN')} ₫.`;
  }

  if (
    !Number.isFinite(termMonths) ||
    !Number.isInteger(termMonths) ||
    termMonths < pkg.minTermMonths ||
    termMonths > pkg.maxTermMonths
  ) {
    fieldErrors.termMonths = `Kỳ hạn vay cần là số nguyên từ ${pkg.minTermMonths} đến ${pkg.maxTermMonths} tháng.`;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      message: 'Vui lòng kiểm tra lại số tiền và kỳ hạn dự kiến.',
      fieldErrors,
    };
  }

  const r = pkg.annualInterestPct / 100 / 12;

  if (pkg.repaymentMethod === 'EQUAL_PRINCIPAL') {
    const monthlyPrincipal = amountVnd / termMonths;
    const firstMonthVnd = Math.round(monthlyPrincipal + amountVnd * r);
    const lastMonthVnd = Math.round(monthlyPrincipal + monthlyPrincipal * r);
    const totalInterestVnd = Math.round((amountVnd * r * (termMonths + 1)) / 2);
    const totalPaidVnd = Math.round(amountVnd + totalInterestVnd);
    return {
      ok: true,
      data: {
        repaymentMethod: 'EQUAL_PRINCIPAL',
        amountVnd,
        termMonths,
        annualInterestPct: pkg.annualInterestPct,
        firstMonthVnd,
        lastMonthVnd,
        totalInterestVnd,
        totalPaidVnd,
      },
    };
  }

  // AMORTIZED_FIXED
  const monthlyVnd =
    r === 0
      ? Math.round(amountVnd / termMonths)
      : Math.round(
          (amountVnd * r * Math.pow(1 + r, termMonths)) /
            (Math.pow(1 + r, termMonths) - 1),
        );
  const totalPaidVnd = monthlyVnd * termMonths;
  const totalInterestVnd = Math.max(0, totalPaidVnd - amountVnd);

  return {
    ok: true,
    data: {
      repaymentMethod: 'AMORTIZED_FIXED',
      amountVnd,
      termMonths,
      annualInterestPct: pkg.annualInterestPct,
      firstMonthVnd: monthlyVnd,
      lastMonthVnd: monthlyVnd,
      totalInterestVnd,
      totalPaidVnd,
    },
  };
}
