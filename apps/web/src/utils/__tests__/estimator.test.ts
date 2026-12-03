import { describe, expect, it } from 'vitest';
import { calculateEstimate } from '../estimator';
import { formatAnnualRate, formatVnd, normalizeVietnamese } from '../format';
import { validatePackageInput } from '../validation';
import type { PackageTerms } from '../../types/contracts';

const baseTerms: PackageTerms = {
  minAmountVnd: 5_000_000,
  maxAmountVnd: 100_000_000,
  annualRateBps: 1200,
  minTermMonths: 6,
  maxTermMonths: 36,
  minFhs: 600,
  repaymentMethod: 'AMORTIZED_FIXED',
  conditions: [],
};

describe('calculateEstimate (T09)', () => {
  it('computes zero-interest loan correctly', () => {
    const res = calculateEstimate(
      { ...baseTerms, annualRateBps: 0 },
      12_000_000,
      12,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.monthlyVnd).toBe(1_000_000);
      expect(res.data.totalInterestVnd).toBe(0);
      expect(res.data.totalPaidVnd).toBe(12_000_000);
    }
  });

  it('computes 12%/year amortized loan matching T09 benchmark', () => {
    const res = calculateEstimate(baseTerms, 10_000_000, 12);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.monthlyVnd).toBe(888_488);
      expect(res.data.totalInterestVnd).toBe(661_855);
      expect(res.data.totalPaidVnd).toBe(10_661_855);
    }
  });

  it('rejects out-of-range amount and term with fieldErrors', () => {
    const res = calculateEstimate(baseTerms, 1_000_000, 3);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('VALIDATION');
      expect(res.error.fieldErrors?.amountVnd).toBeDefined();
      expect(res.error.fieldErrors?.termMonths).toBeDefined();
    }
  });
});

describe('Vietnamese formatting and normalization', () => {
  it('normalizes Vietnamese diacritics including đ/Đ', () => {
    expect(normalizeVietnamese('Hải Đăng Demo')).toBe('hai dang demo');
    expect(normalizeVietnamese('Vay Tiêu Dùng An Tâm')).toBe(
      'vay tieu dung an tam',
    );
  });

  it('formats VND and annual rate cleanly', () => {
    expect(formatVnd(12_000_000)).toContain('12.000.000');
    expect(formatAnnualRate(1250)).toBe('12,5%/năm');
    expect(formatAnnualRate(0)).toBe('0%/năm');
  });
});

describe('validatePackageInput', () => {
  it('validates min <= max and future expiry', () => {
    const now = new Date('2026-12-03T10:00:00.000Z');
    const errors = validatePackageInput(
      {
        name: '   ',
        description: 'Mô tả hợp lệ',
        terms: {
          ...baseTerms,
          minAmountVnd: 50_000_000,
          maxAmountVnd: 10_000_000,
        },
        expiresAt: '2026-12-01T00:00:00.000Z',
      },
      now,
    );
    expect(errors.name).toBeDefined();
    expect(errors.maxAmountVnd).toBeDefined();
    expect(errors.expiresAt).toBeDefined();
  });
});
