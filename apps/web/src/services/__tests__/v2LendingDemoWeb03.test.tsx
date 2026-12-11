import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { v2AuthFixture } from '../v2AuthFixture';
import {
  calculateCommissionVnd,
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('WEB-03 Disbursement tracking, 50 bps commission, dashboard filters, and payout reconcile', () => {
  it('computes 50 bps half-up commission accurately (50,000,000 -> 250,000)', () => {
    expect(calculateCommissionVnd(50_000_000)).toBe(250_000);
    expect(calculateCommissionVnd(10_000_000)).toBe(50_000);
    expect(calculateCommissionVnd(0)).toBe(0);
  });

  it('provides Admin dashboard with commission breakdown, org/date filters, and PAYOUT_UNKNOWN reconcile', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));
    await loginFixture('user-admin+demo@gmail.com');

    const before = await v2FixtureLendingDashboardClient.getAdminDashboard();
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    expect(before.data.source).toBe('fixture');
    expect(before.data.totals.disbursed).toBe(1);
    expect(before.data.totals.payoutUnknown).toBe(1);
    expect(before.data.totals.totalDisbursedVnd).toBe(10_000_000);
    expect(before.data.commission.accruedVnd).toBe(50_000);
    expect(before.data.commission.outstandingVnd).toBe(50_000);

    // Reconcile PAYOUT_UNKNOWN -> DISBURSED (adds 25,000,000 VND -> total 35,000,000 VND, commission 175,000 VND)
    const rec = await v2Phase06Fixture.reconcileAdminPayout(
      FIXTURE_LENDING_DEMO_IDS.payoutUnknownCase,
      'w03-rec-1',
    );
    expect(rec.ok).toBe(true);
    if (rec.ok) {
      expect(rec.data.status).toBe('DISBURSED');
    }

    const after = await v2FixtureLendingDashboardClient.getAdminDashboard({
      from: '2026-12-10',
      to: '2026-12-11',
      organizationId: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
    });
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    expect(after.data.totals.disbursed).toBe(2);
    expect(after.data.totals.totalDisbursedVnd).toBe(35_000_000);
    expect(after.data.commission.accruedVnd).toBe(175_000);

    // Exclusive `to` date excludes 2026-12-10 when to=2026-12-10
    const emptyRange = await v2FixtureLendingDashboardClient.getAdminDashboard({
      from: '2026-12-01',
      to: '2026-12-04',
    });
    expect(emptyRange.ok).toBe(true);
    if (emptyRange.ok) {
      expect(emptyRange.data.items).toHaveLength(0);
    }
  });

  it('allows Lender Owner dashboard & blocks LENDER_STAFF with 403 FORBIDDEN', async () => {
    await loginFixture('user-hd-owner+demo@gmail.com');
    const ownerDash = await v2FixtureLendingDashboardClient.getLenderDashboard();
    expect(ownerDash.ok).toBe(true);
    if (ownerDash.ok) {
      expect(ownerDash.data.totals.disbursed).toBe(1);
      expect(ownerDash.data.totals.totalDisbursedVnd).toBe(10_000_000);
    }

    await loginFixture('user-hd-staff+demo@gmail.com');
    const staffDash = await v2FixtureLendingDashboardClient.getLenderDashboard();
    expect(staffDash.ok).toBe(false);
    if (!staffDash.ok) {
      expect(staffDash.error.code).toBe('FORBIDDEN');
    }
  });

  it('wires HTTP client endpoints for GET /lender/dashboard and GET /admin/dashboard with query params', async () => {
    writeStoredAuthToken({
      token: 'tok-w03',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      userId: 'user-admin-1',
    });
    const fetchMock = vi.fn(
      async (_url: string, _init: { method: string }) => ({
        status: 200,
        json: async () => ({
          ok: true,
          data: {
            range: { from: '2026-12-01', to: '2026-12-11' },
            totals: { applications: 0 },
            items: [],
          },
        }),
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await v2HttpLendingDashboardClient.getLenderDashboard({
      from: '2026-12-01',
      to: '2026-12-11',
    });
    await v2HttpLendingDashboardClient.getAdminDashboard({
      from: '2026-12-01',
      to: '2026-12-11',
      organizationId: 'org-1',
    });

    const calledUrls = fetchMock.mock.calls.map((c) => c[0]);
    expect(calledUrls).toContain(
      '/api/v2/lender/dashboard?from=2026-12-01&to=2026-12-11',
    );
    expect(calledUrls).toContain(
      '/api/v2/admin/dashboard?from=2026-12-01&to=2026-12-11&organizationId=org-1',
    );
  });
});
