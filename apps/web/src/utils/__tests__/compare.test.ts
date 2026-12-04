import { describe, expect, it } from 'vitest';
import type { PublicPackage } from '../../types/contracts';
import { filterComparePackages } from '../compare';

const makePkg = (id: string, orgId: string): PublicPackage => ({
  id,
  name: `Gói ${id}`,
  description: 'Mô tả mẫu',
  terms: {
    minAmountVnd: 5_000_000,
    maxAmountVnd: 50_000_000,
    annualRateBps: 1200,
    minTermMonths: 6,
    maxTermMonths: 24,
    minFhs: 500,
    repaymentMethod: 'AMORTIZED_FIXED',
    conditions: [],
  },
  publishedAt: '2026-12-01T00:00:00.000Z',
  expiresAt: null,
  organization: {
    id: orgId,
    name: `Tổ chức ${orgId}`,
    kind: 'BANK',
    summary: 'Tổ chức mẫu',
  },
});

describe('compare hidden package pruning', () => {
  it('removes hidden/paused/suspended packages and leaves remaining count under 2 flagged', () => {
    const selected = ['pkg-1', 'pkg-paused', 'pkg-suspended-org'];
    const livePublic = [makePkg('pkg-1', 'org-1'), makePkg('pkg-2', 'org-2')];

    const { valid, removedIds } = filterComparePackages(selected, livePublic);
    expect(removedIds).toEqual(['pkg-paused', 'pkg-suspended-org']);
    expect(valid.map((p) => p.id)).toEqual(['pkg-1']);
    expect(valid.length < 2).toBe(true);
  });

  it('keeps up to 3 public packages in selection order', () => {
    const selected = ['pkg-2', 'pkg-1', 'pkg-3'];
    const livePublic = [
      makePkg('pkg-1', 'org-1'),
      makePkg('pkg-2', 'org-1'),
      makePkg('pkg-3', 'org-2'),
    ];

    const { valid, removedIds } = filterComparePackages(selected, livePublic);
    expect(removedIds).toEqual([]);
    expect(valid.map((p) => p.id)).toEqual(['pkg-2', 'pkg-1', 'pkg-3']);
  });
});
