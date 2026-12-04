import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../apiClient';

function installSessionStorage(initialToken?: string) {
  const store = new Map<string, string>();
  if (initialToken) {
    store.set('fintrust.demo.api.session', initialToken);
  }
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, val: string) => store.set(key, val),
      removeItem: (key: string) => store.delete(key),
      clear: () => store.clear(),
    },
  });
}

describe('apiClient.lender.getApplication', () => {
  beforeEach(() => {
    installSessionStorage('test-token-123');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('calls POST /api/v1/lender/getApplication with bearer token and id payload', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      json: async () => ({
        ok: true,
        data: {
          application: {
            id: 'app-94135796',
            orgId: 'org-hai-dang',
            packageId: 'pkg-hd-flex',
            borrowerUserId: 'user-borrower-1',
            borrowerLabel: 'Minh Anh Demo',
            requestedAmountVnd: 10_000_000,
            termMonths: 12,
            termsSnapshot: {
              minAmountVnd: 5_000_000,
              maxAmountVnd: 100_000_000,
              annualRateBps: 1200,
              minTermMonths: 6,
              maxTermMonths: 36,
              minFhs: 500,
              repaymentMethod: 'AMORTIZED_FIXED',
              conditions: ['Dữ liệu mô phỏng'],
            },
            assigneeUserId: null,
            status: 'SUBMITTED',
            workProgress: 'NEW',
            submittedAt: '2026-12-03T09:00:00.000Z',
          },
          assessment: null,
          transaction: null,
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await apiClient.lender.getApplication('app-94135796');
    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/lender/getApplication');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ id: 'app-94135796' }));
    const headers = init.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer test-token-123');
    if (res.ok) {
      expect(res.data.assessment).toBeNull();
      expect(res.data.transaction).toBeNull();
    }
  });
});

