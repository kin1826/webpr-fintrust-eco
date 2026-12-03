import type { Estimate, PackageTerms, Result } from '../types/contracts';
import { formatVnd } from './format';

/**
 * Công thức ước tính khoản trả theo dư nợ giảm dần, trả góp đều hàng tháng:
 * A = P * r / (1 - (1 + r)^(-n)), r = annualRateBps / 10000 / 12.
 * Nếu r = 0 thì dùng P / n.
 * Tính tổng từ giá trị chưa làm tròn, sau đó làm tròn VND ở đầu ra.
 */
export function calculateEstimate(
  terms: PackageTerms,
  amountVnd: number,
  termMonths: number,
): Result<Estimate> {
  const fieldErrors: Record<string, string> = {};

  if (!Number.isInteger(amountVnd) || amountVnd <= 0) {
    fieldErrors.amountVnd = 'Số tiền vay phải là số nguyên dương (VND).';
  } else if (amountVnd < terms.minAmountVnd || amountVnd > terms.maxAmountVnd) {
    fieldErrors.amountVnd = `Số tiền phải nằm trong khoảng ${formatVnd(terms.minAmountVnd)} – ${formatVnd(terms.maxAmountVnd)}.`;
  }

  if (!Number.isInteger(termMonths) || termMonths <= 0) {
    fieldErrors.termMonths = 'Kỳ hạn vay phải là số tháng nguyên dương.';
  } else if (
    termMonths < terms.minTermMonths ||
    termMonths > terms.maxTermMonths
  ) {
    fieldErrors.termMonths = `Kỳ hạn phải từ ${terms.minTermMonths} đến ${terms.maxTermMonths} tháng.`;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION',
        message: 'Thông số ước tính nằm ngoài điều kiện của gói vay.',
        fieldErrors,
      },
    };
  }

  const r = terms.annualRateBps / 10000 / 12;
  const monthlyRaw =
    r === 0
      ? amountVnd / termMonths
      : (amountVnd * r) / (1 - Math.pow(1 + r, -termMonths));

  const totalPaidRaw = monthlyRaw * termMonths;
  const totalInterestRaw = totalPaidRaw - amountVnd;

  return {
    ok: true,
    data: {
      monthlyVnd: Math.round(monthlyRaw),
      totalInterestVnd: Math.round(totalInterestRaw),
      totalPaidVnd: Math.round(totalPaidRaw),
    },
  };
}
