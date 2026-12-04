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

describe('P1 public & admin monitoring apiClient methods', () => {
  beforeEach(() => {
    installSessionStorage('admin-token-xyz');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('calls GET /api/v1/public/organizations/:id cleanly', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      json: async () => ({
        ok: true,
        data: {
          id: 'org-hai-dang',
          name: 'Hải Đăng Demo',
          kind: 'BANK',
          summary: 'Ngân hàng minh họa',
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await apiClient.public.getOrganization('org-hai-dang');
    expect(res.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/public/organizations/org-hai-dang');
    expect(init.method).toBe('GET');
  });

  it('calls admin monitoring endpoints (listMembers, listTransactions, listAuditLogs)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      json: async () => ({ ok: true, data: [] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await apiClient.admin.listMembers();
    await apiClient.admin.listTransactions();
    await apiClient.admin.listAuditLogs({
      orgId: 'org-hai-dang',
      action: 'PACKAGE_PUBLISH',
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/admin/listMembers');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/admin/listTransactions');
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v1/admin/listAuditLogs');
    expect(fetchMock.mock.calls[2][1].body).toBe(
      JSON.stringify({ orgId: 'org-hai-dang', action: 'PACKAGE_PUBLISH' }),
    );
  });
});

