import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { v2HttpPhase04Client } from '../v2Phase04Client';
import {
  resetPhase04FixtureForTest,
  v2Phase04Fixture,
} from '../v2Phase04Fixture';

function installMemoryStorage() {
  const map = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => map.delete(key),
    setItem: (key: string, value: string) => map.set(key, String(value)),
  });
}

describe('FinTrust v0.2 public package comparison', () => {
  beforeEach(() => {
    installMemoryStorage();
    resetPhase04FixtureForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('compares two or three public fixture packages in request order and rejects invalid selections', async () => {
    const catalog = await v2Phase04Fixture.listPublicPackages();
    expect(catalog.ok).toBe(true);
    if (!catalog.ok) return;
    expect(catalog.data.length).toBeGreaterThanOrEqual(2);

    const packageIds = catalog.data.slice(0, 2).map((pkg) => pkg.id);
    const comparison = await v2Phase04Fixture.comparePublicPackages(packageIds);
    expect(comparison.ok).toBe(true);
    if (comparison.ok) {
      expect(comparison.data.packages.map((pkg) => pkg.id)).toEqual(packageIds);
      expect(comparison.data.source).toBe('RULE_BASED');
      expect(comparison.data.explanation).toContain('lãi suất');
      expect(comparison.data.packages[0]).toEqual({
        id: catalog.data[0].id,
        name: catalog.data[0].name,
        annualInterestPct: catalog.data[0].annualInterestPct,
        minAmountVnd: catalog.data[0].minAmountVnd,
        maxAmountVnd: catalog.data[0].maxAmountVnd,
        minTermMonths: catalog.data[0].minTermMonths,
        maxTermMonths: catalog.data[0].maxTermMonths,
      });
    }

    const duplicate = await v2Phase04Fixture.comparePublicPackages([
      packageIds[0],
      packageIds[0],
    ]);
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) expect(duplicate.error.code).toBe('VALIDATION');

    const unavailable = await v2Phase04Fixture.comparePublicPackages([
      packageIds[0],
      'missing-or-hidden-package',
    ]);
    expect(unavailable.ok).toBe(false);
    if (!unavailable.ok) expect(unavailable.error.code).toBe('NOT_FOUND');
  });

  it('posts exactly the selected IDs to the OL-01 endpoint and preserves the response source', async () => {
    const packageIds = ['pkg-a', 'pkg-b'];
    const data = {
      packages: packageIds.map((id, index) => ({
        id,
        name: `Gói ${index + 1}`,
        annualInterestPct: 11 + index,
        minAmountVnd: 10_000_000,
        maxAmountVnd: 100_000_000,
        minTermMonths: 6,
        maxTermMonths: 24,
      })),
      explanation: 'Gói A có lãi suất thấp hơn.',
      source: 'AI_PROVIDER',
    };
    const fetchMock = vi.fn(
      async (_url: string, _init: { method?: string; body?: string }) => ({
        status: 200,
        json: async () => ({ ok: true, data }),
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await v2HttpPhase04Client.public.comparePackages(packageIds);
    expect(result).toEqual({ ok: true, data });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v2/public/packages/compare');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body ?? '{}')).toEqual({
      packageIds,
    });
  });
});
