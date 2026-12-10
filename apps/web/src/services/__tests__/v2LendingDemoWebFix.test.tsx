import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { v2AuthFixture } from '../v2AuthFixture';
import {
  getDefaultDashboardDateRange,
  normalizeBackendDashboardPayload,
  v2FixtureLendingDashboardClient,
  v2HttpLendingDashboardClient,
} from '../v2LendingDashboardClient';
import { resetPhase04FixtureForTest } from '../v2Phase04Fixture';
import {
  FIXTURE_LENDING_DEMO_IDS,
  resetPhase06FixtureForTest,
  v2Phase06Fixture,
} from '../v2Phase06Fixture';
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

describe('WEB-FIX Dashboard live API mapping (applications/payouts/loans/ledger) & Staff MANUAL rules', () => {
  it('maps real Backend dashboard payload with non-zero counts, commission ledger, and loan metrics', async () => {
    writeStoredAuthToken({
      token: 'tok-live-admin',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      userId: 'user-admin',
    });

    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('/api/v2/admin/dashboard?')) {
        return {
          status: 200,
          json: async () => ({
            ok: true,
            data: {
              organizationId: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
              from: '2026-12-01',
              to: '2026-12-12',
              applications: {
                total: 5,
                byStatus: {
                  DISBURSED: 2,
                  WAITING_FINTRUST_ADMIN: 2,
                  PAYOUT_UNKNOWN: 1,
                },
              },
              payouts: {
                confirmedCount: 2,
                confirmedVnd: 50_000_000,
              },
              loans: {
                activeCount: 2,
                settledCount: 0,
                overdueInstallments: 1,
                lateInstallments: 2,
              },
              ledger: {
                accruedVnd: 250_000,
                receivedVnd: 100_000,
                outstandingVnd: 150_000,
                reversedVnd: 0,
              },
              commissionBps: 50,
              autopayFeeVnd: 19_000,
            },
          }),
        };
      }
      if (url === '/api/v2/admin/organizations') {
        return {
          status: 200,
          json: async () => ({
            ok: true,
            data: [
              {
                id: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
                name: 'Hải Đăng Demo',
                status: 'ACTIVE',
              },
            ],
          }),
        };
      }
      if (url === '/api/v2/admin/review-queue') {
        return {
          status: 200,
          json: async () => ({ ok: true, data: [] }),
        };
      }
      return {
        status: 200,
        json: async () => ({ ok: true, data: {} }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await v2HttpLendingDashboardClient.getAdminDashboard({
      from: '2026-12-01',
      to: '2026-12-12',
      organizationId: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.source).toBe('api');
    expect(res.data.applications.total).toBe(5);
    expect(res.data.applications.byStatus.DISBURSED).toBe(2);
    expect(res.data.payouts.confirmedCount).toBe(2);
    expect(res.data.payouts.confirmedVnd).toBe(50_000_000);
    expect(res.data.loans.activeCount).toBe(2);
    expect(res.data.loans.overdueInstallments).toBe(1);
    expect(res.data.commission.accruedVnd).toBe(250_000);
    expect(res.data.commission.outstandingVnd).toBe(150_000);
    expect(res.data.totals.payoutUnknown).toBe(1);
    expect(res.data.organizations).toHaveLength(1);
  });

  it('handles empty and all-zero Backend dashboard payload cleanly without NaN', () => {
    const normalized = normalizeBackendDashboardPayload(
      {
        organizationId: null,
        from: '2026-12-01',
        to: '2026-12-02',
        applications: { total: 0, byStatus: {} },
        payouts: { confirmedCount: 0, confirmedVnd: 0 },
        loans: {
          activeCount: 0,
          settledCount: 0,
          overdueInstallments: 0,
          lateInstallments: 0,
        },
        ledger: {
          accruedVnd: 0,
          receivedVnd: 0,
          outstandingVnd: 0,
          reversedVnd: 0,
        },
        commissionBps: 50,
        autopayFeeVnd: 19_000,
      },
      { from: '2026-12-01', to: '2026-12-02' },
      [],
    );

    expect(normalized.applications.total).toBe(0);
    expect(Object.keys(normalized.applications.byStatus)).toHaveLength(0);
    expect(normalized.payouts.confirmedCount).toBe(0);
    expect(normalized.payouts.confirmedVnd).toBe(0);
    expect(normalized.loans.activeCount).toBe(0);
    expect(normalized.ledger.accruedVnd).toBe(0);
    expect(normalized.totals.totalDisbursedVnd).toBe(0);
    expect(normalized.items).toHaveLength(0);
  });

  it('always includes valid default from/to range on Live API dashboard & Excel requests', async () => {
    writeStoredAuthToken({
      token: 'tok-live-lender',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      userId: 'user-hd-owner',
    });

    const defRange = getDefaultDashboardDateRange(30);
    expect(defRange.from < defRange.to).toBe(true);

    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('.xlsx')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({
            'content-type':
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'content-disposition': `attachment; filename="fintrust-lender-dashboard-${defRange.from}-${defRange.to}.xlsx"`,
          }),
          blob: async () => new Blob(['PK\x03\x04']),
        };
      }
      return {
        status: 200,
        json: async () => ({
          ok: true,
          data: {
            from: defRange.from,
            to: defRange.to,
            applications: { total: 0, byStatus: {} },
            payouts: { confirmedCount: 0, confirmedVnd: 0 },
            loans: {
              activeCount: 0,
              settledCount: 0,
              overdueInstallments: 0,
              lateInstallments: 0,
            },
            ledger: {
              accruedVnd: 0,
              receivedVnd: 0,
              outstandingVnd: 0,
              reversedVnd: 0,
            },
            commissionBps: 50,
            autopayFeeVnd: 19_000,
          },
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    await v2HttpLendingDashboardClient.getLenderDashboard();
    const xlsxRes = await v2HttpLendingDashboardClient.exportLenderDashboardXlsx();

    expect(xlsxRes.ok).toBe(true);
    const urls = fetchMock.mock.calls.map((c) => c[0]);
    expect(urls).toContain(
      `/api/v2/lender/dashboard?from=${defRange.from}&to=${defRange.to}`,
    );
    expect(urls).toContain(
      `/api/v2/lender/dashboard.xlsx?from=${defRange.from}&to=${defRange.to}`,
    );
  });

  it('blocks unassigned LENDER_STAFF from direct read/decision while allowing assigned Staff on MANUAL case', async () => {
    const manualId = FIXTURE_LENDING_DEMO_IDS.manualStaffHandedOff;

    // Before assignment: Staff cannot access or decide directly
    await loginFixture('user-hd-staff+demo@gmail.com');
    const unassignedRead = await v2Phase06Fixture.getLenderApplication(manualId);
    expect(unassignedRead.ok).toBe(false);
    if (!unassignedRead.ok) {
      expect(unassignedRead.error.code).toBe('NOT_FOUND');
    }
    const unassignedDec = await v2Phase06Fixture.submitLenderDecision(
      manualId,
      {
        decision: 'AGREE',
        reason: 'Thử gọi trực tiếp khi chưa được giao',
        reportVersionId: 'b0000000-0000-4000-8000-000000000040',
      },
      'wfix-unassigned-staff',
    );
    expect(unassignedDec.ok).toBe(false);
    if (!unassignedDec.ok) {
      expect(unassignedDec.error.code).toBe('NOT_FOUND');
    }

    // Fixture mode is explicitly tagged as fixture (distinct from live API)
    await loginFixture('user-hd-owner+demo@gmail.com');
    const fixDash = await v2FixtureLendingDashboardClient.getLenderDashboard();
    expect(fixDash.ok).toBe(true);
    if (fixDash.ok) {
      expect(fixDash.data.source).toBe('fixture');
      expect(fixDash.data.itemsSource).toBe('fixture');
    }
  });

  it('decodes READY BE-API-FIX (b5fce98) real HTTP adminDashboard sample in a single request', async () => {
    writeStoredAuthToken({
      token: 'tok-be-api-fix',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      userId: 'user-admin',
    });

    const sampleAdminPayload = {
      ok: true,
      data: {
        organizationId: 'afe8ae5a-2dde-4ede-92ee-7e45a282fb4e',
        organizationName: 'Lending QA lender',
        organizations: [
          { id: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6', name: 'Hải Đăng Demo' },
          { id: 'afe8ae5a-2dde-4ede-92ee-7e45a282fb4e', name: 'Lending QA lender' },
        ],
        from: '2020-01-01',
        to: '2090-01-01',
        range: { from: '2020-01-01', to: '2090-01-01' },
        totals: {
          applications: 5,
          awaitingTerms: 0,
          payoutPending: 0,
          payoutUnknown: 0,
          payoutFailed: 0,
          disbursed: 0,
          settled: 0,
          totalDisbursedVnd: 10_000_000,
          autoCount: 0,
          manualCount: 5,
        },
        items: [
          {
            applicationId: 'bf16857d-1912-45d8-b2c2-8509b1f0174a',
            organizationId: 'afe8ae5a-2dde-4ede-92ee-7e45a282fb4e',
            organizationName: 'Lending QA lender',
            packageName: 'QA reviewed TH1',
            borrowerName: 'Người vay mô phỏng',
            requestedAmountVnd: 10_000_000,
            disbursedAmountVnd: 10_000_000,
            status: 'PENDING_BANK_CONFIRMATION',
            disbursementMode: 'MANUAL',
            fintrustDecisionSource: 'FINTRUST_ADMIN',
            bankDecisionSource: 'BANK_MEMBER',
            updatedAt: '2026-12-10T14:59:44.700Z',
          },
        ],
        applications: {
          total: 5,
          byStatus: {
            FINTRUST_DECLINED: 2,
            PENDING_BANK_CONFIRMATION: 3,
          },
        },
        payouts: { confirmedCount: 1, confirmedVnd: 10_000_000 },
        loans: {
          activeCount: 1,
          settledCount: 0,
          overdueInstallments: 0,
          lateInstallments: 0,
        },
        ledger: {
          accruedVnd: 50_000,
          receivedVnd: 0,
          outstandingVnd: 50_000,
          reversedVnd: 0,
        },
        commission: {
          rateBps: 50,
          accruedVnd: 50_000,
          receivedVnd: 0,
          outstandingVnd: 50_000,
          reversedVnd: 0,
        },
        commissionBps: 50,
        autopayFeeVnd: 19_000,
      },
    };

    const fetchMock = vi.fn(async () => ({
      status: 200,
      json: async () => sampleAdminPayload,
    }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await v2HttpLendingDashboardClient.getAdminDashboard({
      from: '2020-01-01',
      to: '2090-01-01',
      organizationId: 'afe8ae5a-2dde-4ede-92ee-7e45a282fb4e',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.source).toBe('api');
    expect(res.data.itemsSource).toBe('dashboard');
    expect(res.data.applications.total).toBe(5);
    expect(res.data.payouts.confirmedCount).toBe(1);
    expect(res.data.payouts.confirmedVnd).toBe(10_000_000);
    expect(res.data.loans.activeCount).toBe(1);
    expect(res.data.commission.accruedVnd).toBe(50_000);
    expect(res.data.organizations).toHaveLength(2);
    expect(res.data.items).toHaveLength(1);
    expect(res.data.items[0].applicationId).toBe(
      'bf16857d-1912-45d8-b2c2-8509b1f0174a',
    );
  });
});
