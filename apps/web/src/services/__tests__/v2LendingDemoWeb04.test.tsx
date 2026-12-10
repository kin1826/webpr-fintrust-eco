import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { v2AuthFixture } from '../v2AuthFixture';
import {
  v2FixtureLendingDashboardClient,
  v2HttpLendingDashboardClient,
} from '../v2LendingDashboardClient';
import { v2HttpPhase04Client } from '../v2Phase04Client';
import {
  resetPhase04FixtureForTest,
  v2Phase04Fixture,
} from '../v2Phase04Fixture';
import { resetPhase06FixtureForTest } from '../v2Phase06Fixture';
import {
  clearUserScopedCaches,
  writeStoredAuthToken,
} from '../v2SessionCache';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
}

async function loginFixture(email: string) {
  const res = await v2AuthFixture.login({
    email,
    password: 'fixture-password-123',
  });
  expect(res.ok).toBe(true);
  if (!res.ok) throw new Error('Fixture login failed');
  writeStoredAuthToken({
    token: res.data.token,
    expiresAt: res.data.expiresAt,
    userId: res.data.session.userId,
  });
}

beforeEach(() => {
  vi.stubGlobal('sessionStorage', new MemoryStorage());
  vi.stubGlobal('localStorage', new MemoryStorage());
  resetPhase04FixtureForTest();
  resetPhase06FixtureForTest();
  clearUserScopedCaches({ broadcast: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WEB-04 Excel (.xlsx) export and Admin organization pause/stop intake', () => {
  it('exports .xlsx for Lender Owner and Admin, and blocks LENDER_STAFF with 403 FORBIDDEN', async () => {
    await loginFixture('user-hd-owner+demo@gmail.com');
    const lenderXlsx = await v2FixtureLendingDashboardClient.exportLenderDashboardXlsx({
      from: '2026-12-01',
      to: '2026-12-11',
    });
    expect(lenderXlsx.ok).toBe(true);
    if (lenderXlsx.ok) {
      expect(lenderXlsx.data.filename).toContain('.xlsx');
      expect(lenderXlsx.data.contentType).toContain('spreadsheetml.sheet');
      expect(lenderXlsx.data.blob.size).toBeGreaterThan(0);
    }

    await loginFixture('user-hd-staff+demo@gmail.com');
    const staffXlsx = await v2FixtureLendingDashboardClient.exportLenderDashboardXlsx();
    expect(staffXlsx.ok).toBe(false);
    if (!staffXlsx.ok) {
      expect(staffXlsx.error.code).toBe('FORBIDDEN');
    }

    await loginFixture('user-admin+demo@gmail.com');
    const adminXlsx = await v2FixtureLendingDashboardClient.exportAdminDashboardXlsx({
      organizationId: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
    });
    expect(adminXlsx.ok).toBe(true);
    if (adminXlsx.ok) {
      expect(adminXlsx.data.filename).toContain('fintrust-admin-dashboard');
      expect(adminXlsx.data.blob.size).toBeGreaterThan(0);
    }
  });

  it('handles Admin PAUSE, STOP blocked by 409 ORGANIZATION_OBLIGATIONS_OPEN, and STOP allowed without open obligations', async () => {
    await loginFixture('user-admin+demo@gmail.com');
    const hdOrgId = '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6';
    const maOrgId = '9c0c6aeb-23ce-5189-8530-f87d1ea6485f';

    // Hải Đăng Demo has open obligations -> STOP returns ORGANIZATION_OBLIGATIONS_OPEN
    const blockedStop = await v2Phase04Fixture.updateOrganizationLendingStatus(
      hdOrgId,
      'STOPPED',
      'Yêu cầu ngừng hoạt động thử nghiệm',
      'w04-stop-hd',
    );
    expect(blockedStop.ok).toBe(false);
    if (!blockedStop.ok) {
      expect(blockedStop.error.code).toBe('ORGANIZATION_OBLIGATIONS_OPEN');
    }

    // PAUSE succeeds while identity status remains ACTIVE
    const paused = await v2Phase04Fixture.updateOrganizationLendingStatus(
      hdOrgId,
      'PAUSED',
      'Tạm dừng nhận hồ sơ mới để rà soát hạn mức',
      'w04-pause-hd',
    );
    expect(paused.ok).toBe(true);
    if (paused.ok) {
      expect(paused.data.status).toBe('ACTIVE');
      expect(paused.data.lendingStatus).toBe('PAUSED');
    }

    // Mộc Ánh Demo without open obligations can transition to STOPPED
    const stoppedMa = await v2Phase04Fixture.updateOrganizationLendingStatus(
      maOrgId,
      'STOPPED',
      'Ngừng nhận hồ sơ vay mới theo yêu cầu đối tác',
      'w04-stop-ma',
    );
    expect(stoppedMa.ok).toBe(true);
    if (stoppedMa.ok) {
      expect(stoppedMa.data.lendingStatus).toBe('STOPPED');
    }
  });

  it('wires HTTP endpoints for dashboard.xlsx and POST /admin/organizations/:id/lending-status', async () => {
    writeStoredAuthToken({
      token: 'tok-w04',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      userId: 'user-admin-1',
    });

    const fetchMock = vi.fn(
      async (url: string, _init: { method: string; body?: string }) => {
        if (url.includes('.xlsx')) {
          return {
            ok: true,
            status: 200,
            headers: new Headers({
              'content-type':
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'content-disposition': 'attachment; filename="report.xlsx"',
            }),
            blob: async () => new Blob(['PK\x03\x04']),
          };
        }
        return {
          status: 200,
          json: async () => ({
            ok: true,
            data: {
              id: 'org-1',
              name: 'Demo',
              status: 'ACTIVE',
              lendingStatus: 'PAUSED',
            },
          }),
        };
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    const xlsxRes = await v2HttpLendingDashboardClient.exportAdminDashboardXlsx({
      from: '2026-12-01',
      to: '2026-12-11',
    });
    expect(xlsxRes.ok).toBe(true);
    if (xlsxRes.ok) {
      expect(xlsxRes.data.filename).toBe('report.xlsx');
      expect(xlsxRes.data.source).toBe('api');
    }

    await v2HttpPhase04Client.admin.updateOrganizationLendingStatus(
      'org-1',
      'PAUSED',
      'Tạm dừng',
      'idem-lend-1',
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/v2/admin/dashboard.xlsx?from=2026-12-01&to=2026-12-11',
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      '/api/v2/admin/organizations/org-1/lending-status',
    );
  });
});
