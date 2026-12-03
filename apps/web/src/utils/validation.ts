import type { PackageInput } from '../types/contracts';

export const MAX_AMOUNT_VND = 10_000_000_000;

export function validatePackageInput(
  input: PackageInput,
  now: Date = new Date(),
): Record<string, string> {
  const errors: Record<string, string> = {};
  const trimmedName = input.name.trim();
  const trimmedDesc = input.description.trim();

  if (!trimmedName) {
    errors.name = 'Vui lòng nhập tên gói vay.';
  } else if (trimmedName.length > 120) {
    errors.name = 'Tên gói vay tối đa 120 ký tự.';
  }

  if (!trimmedDesc) {
    errors.description = 'Vui lòng nhập mô tả gói vay.';
  } else if (trimmedDesc.length > 500) {
    errors.description = 'Mô tả gói vay tối đa 500 ký tự.';
  }

  const {
    minAmountVnd,
    maxAmountVnd,
    annualRateBps,
    minTermMonths,
    maxTermMonths,
    minFhs,
  } = input.terms;

  if (
    !Number.isInteger(minAmountVnd) ||
    minAmountVnd <= 0 ||
    minAmountVnd > MAX_AMOUNT_VND
  ) {
    errors.minAmountVnd = 'Hạn mức tối thiểu phải từ 1 đến 10 tỷ VND.';
  }

  if (
    !Number.isInteger(maxAmountVnd) ||
    maxAmountVnd <= 0 ||
    maxAmountVnd > MAX_AMOUNT_VND
  ) {
    errors.maxAmountVnd = 'Hạn mức tối đa phải từ 1 đến 10 tỷ VND.';
  }

  if (
    !errors.minAmountVnd &&
    !errors.maxAmountVnd &&
    minAmountVnd > maxAmountVnd
  ) {
    errors.maxAmountVnd = 'Hạn mức tối đa phải lớn hơn hoặc bằng tối thiểu.';
  }

  if (
    !Number.isInteger(annualRateBps) ||
    annualRateBps < 0 ||
    annualRateBps > 10_000
  ) {
    errors.annualRateBps =
      'Lãi suất năm phải từ 0 đến 10.000 bps (tương đương 0% – 100%/năm).';
  }

  if (
    !Number.isInteger(minTermMonths) ||
    minTermMonths < 1 ||
    minTermMonths > 120
  ) {
    errors.minTermMonths = 'Kỳ hạn tối thiểu phải từ 1 đến 120 tháng.';
  }

  if (
    !Number.isInteger(maxTermMonths) ||
    maxTermMonths < 1 ||
    maxTermMonths > 120
  ) {
    errors.maxTermMonths = 'Kỳ hạn tối đa phải từ 1 đến 120 tháng.';
  }

  if (
    !errors.minTermMonths &&
    !errors.maxTermMonths &&
    minTermMonths > maxTermMonths
  ) {
    errors.maxTermMonths = 'Kỳ hạn tối đa phải lớn hơn hoặc bằng tối thiểu.';
  }

  if (
    minFhs !== null &&
    (!Number.isInteger(minFhs) || minFhs < 0 || minFhs > 1000)
  ) {
    errors.minFhs = 'FHS tối thiểu để trống hoặc là số nguyên từ 0 đến 1000.';
  }

  if (input.expiresAt !== null && input.expiresAt.trim() !== '') {
    const expDate = new Date(input.expiresAt);
    if (Number.isNaN(expDate.getTime())) {
      errors.expiresAt = 'Ngày hết hạn không hợp lệ.';
    } else if (expDate.getTime() <= now.getTime()) {
      errors.expiresAt = 'Ngày hết hạn phải ở thời điểm trong tương lai.';
    }
  }

  return errors;
}

export function validateOrgSummary(summary: string): string | null {
  const trimmed = summary.trim();
  if (!trimmed) {
    return 'Vui lòng nhập tóm tắt hồ sơ tổ chức.';
  }
  if (trimmed.length > 500) {
    return 'Tóm tắt hồ sơ tối đa 500 ký tự.';
  }
  return null;
}
