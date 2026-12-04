import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../../services/apiClient';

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
  return store;
}

describe('full-loan-demo-v1 apiClient wiring', () => {
  beforeEach(() => {
    installSessionStorage('tok-demo');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('wires auth.register and auth.login and stores returned bearer token', async () => {
    const store = installSessionStorage();
    const fetchMock = vi.fn().mockResolvedValue({
      status: 201,
      json: async () => ({
        ok: true,
        data: {
          token: 'new-lender-tok',
          session: {
            userId: 'user-1',
            displayName: 'Owner Mới',
            role: 'LENDER_OWNER',
            orgId: 'org-1',
          },
          organization: {
            id: 'org-1',
            name: 'Ngân hàng Mới',
            kind: 'BANK',
            summary: 'Chờ duyệt',
            verificationRef: 'ORG-SIM-1',
            status: 'DRAFT',
          },
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const reg = await apiClient.auth.register({
      kind: 'LENDER',
      email: 'owner.new@example.invalid',
      password: 'demo-password-123',
      displayName: 'Owner Mới',
      organizationName: 'Ngân hàng Mới',
      organizationKind: 'BANK',
    });

    expect(reg.ok).toBe(true);
    expect(store.get('fintrust.demo.api.session')).toBe('new-lender-tok');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/auth/register');

    await apiClient.auth.login({
      email: 'owner.new@example.invalid',
      password: 'demo-password-123',
    });
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/auth/login');
  });

  it('wires Lender staff & activity API operations', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      json: async () => ({ ok: true, data: [] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await apiClient.lender.listStaff();
    await apiClient.lender.invite('linh@example.invalid', 'LENDER_STAFF');
    await apiClient.lender.acceptDemoInvitation('invite-1');
    await apiClient.lender.setMemberRole('user-2', 'LENDER_MANAGER');
    await apiClient.lender.revokeMember('user-2');
    await apiClient.lender.listLoans();
    await apiClient.lender.listNotifications();

    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      '/api/v1/lender/listStaff',
      '/api/v1/lender/invite',
      '/api/v1/lender/acceptDemoInvitation',
      '/api/v1/lender/setMemberRole',
      '/api/v1/lender/revokeMember',
      '/api/v1/lender/listLoans',
      '/api/v1/lender/listNotifications',
    ]);
  });

  it('wires Admin review/decision, Bank report/disbursement, notifications, and total-only borrower.getScore', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      json: async () => ({
        ok: true,
        data: {
          fhs: 720,
          readinessStatus: 'READY',
          recordedAt: '2026-12-04T08:00:00.000Z',
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await apiClient.admin.listReviewQueue();
    await apiClient.admin.getAssessmentReport('app-1');
    await apiClient.admin.recordFinTrustAdminDecision({
      applicationId: 'app-1',
      decision: 'APPROVE',
      reason: 'Đạt chuẩn demo',
      requestId: 'req-admin-1',
    });
    await apiClient.lender.getAssessmentReport('app-1');
    await apiClient.lender.confirmDemoDisbursement('app-1', 'req-disb-1');
    await apiClient.lender.declineDemoDisbursement(
      'app-1',
      'req-dec-1',
      'Hết hạn mức tuần',
    );
    await apiClient.notifications.list();
    const score = await apiClient.borrower.getScore();

    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      '/api/v1/admin/listReviewQueue',
      '/api/v1/admin/getAssessmentReport',
      '/api/v1/admin/recordFinTrustAdminDecision',
      '/api/v1/lender/getAssessmentReport',
      '/api/v1/lender/confirmDemoDisbursement',
      '/api/v1/lender/declineDemoDisbursement',
      '/api/v1/notifications',
      '/api/v1/borrower/score',
    ]);

    if (score.ok && score.data) {
      expect(Object.keys(score.data).sort()).toEqual([
        'fhs',
        'readinessStatus',
        'recordedAt',
      ]);
      expect('components' in score.data).toBe(false);
    }
  });
});

