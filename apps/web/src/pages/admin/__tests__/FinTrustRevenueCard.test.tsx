import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ADMIN_REVENUE_FIXTURE_COLLECTED,
  ADMIN_REVENUE_FIXTURE_PENDING_COMMISSION,
  buildAdminRevenueFixture,
  normalizeAdminRevenue,
} from '../../../utils/adminRevenue';
import { v2HttpLendingDashboardClient } from '../../../services/v2LendingDashboardClient';
import { FinTrustRevenueCard } from '../control-center/FinTrustRevenueCard';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('FinTrustRevenueCard & Admin Dashboard revenue normalization', () => {
  it('renders 119.000 VND = 100.000 VND hoa hồng đã thu + 19.000 VND AutoPay đã thu', () => {
    expect(ADMIN_REVENUE_FIXTURE_COLLECTED).toEqual({
      totalCollectedVnd: 119_000,
      commissionReceivedVnd: 100_000,
      autopayFeeReceivedVnd: 19_000,
      commissionOutstandingVnd: 0,
    });

    const html = renderToStaticMarkup(
      <FinTrustRevenueCard
        revenue={ADMIN_REVENUE_FIXTURE_COLLECTED}
        loading={false}
        error={null}
        source="fixture"
        rangeKey="30d"
        dateRange={{ from: '2026-11-12', to: '2026-12-12' }}
      />,
    );

    expect(html).toContain('Doanh thu FinTrust');
    expect(html).toContain('Tổng đã thu');
    expect(html).toContain('119.000 VND');
    expect(html).toContain('Hoa hồng đã thu');
    expect(html).toContain('100.000 VND');
    expect(html).toContain('Phí AutoPay đã thu');
    expect(html).toContain('19.000 VND');
    expect(html).toContain('Hoa hồng còn phải thu');
    expect(html).toContain('0 VND');
    expect(html).toContain('30 ngày qua');
  });

  it('keeps Tổng đã thu at 19.000 VND when 100.000 VND commission is still outstanding', () => {
    expect(ADMIN_REVENUE_FIXTURE_PENDING_COMMISSION).toEqual({
      totalCollectedVnd: 19_000,
      commissionReceivedVnd: 0,
      autopayFeeReceivedVnd: 19_000,
      commissionOutstandingVnd: 100_000,
    });

    const built = buildAdminRevenueFixture({
      commissionReceivedVnd: 0,
      autopayFeeReceivedVnd: 19_000,
      commissionOutstandingVnd: 100_000,
    });
    expect(built.totalCollectedVnd).toBe(19_000);

    const html = renderToStaticMarkup(
      <FinTrustRevenueCard
        revenue={ADMIN_REVENUE_FIXTURE_PENDING_COMMISSION}
        loading={false}
        error={null}
        source="fixture"
        rangeKey="7d"
        dateRange={{ from: '2026-12-05', to: '2026-12-12' }}
      />,
    );

    expect(html).toContain('Tổng đã thu');
    expect(html).toContain('19.000 VND');
    expect(html).toContain('0 VND');
    expect(html).toContain('100.000 VND');
    expect(html).not.toContain('119.000 VND');
    expect(html).toContain('7 ngày qua');
  });

  it('shows clear unavailable state when revenue data is missing and never uses unit autopayFeeVnd as revenue', async () => {
    expect(normalizeAdminRevenue(null)).toBeNull();
    expect(normalizeAdminRevenue(undefined)).toBeNull();
    expect(normalizeAdminRevenue({ commissionReceivedVnd: 100_000 })).toBeNull();

    // Backend response has unit price autopayFeeVnd=19000, but NO `revenue` object
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('/api/v2/admin/dashboard')) {
        return {
          status: 200,
          json: async () => ({
            ok: true,
            data: {
              from: '2026-11-12',
              to: '2026-12-12',
              organizations: [],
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
              autopayFeeVnd: 19_000,
              items: [],
            },
          }),
        };
      }
      return {
        status: 200,
        json: async () => ({ ok: true, data: [] }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await v2HttpLendingDashboardClient.getAdminDashboard({
      from: '2026-11-12',
      to: '2026-12-12',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.autopayFeeVnd).toBe(19_000);
    expect(res.data.revenue).toBeNull();

    const unavailableHtml = renderToStaticMarkup(
      <FinTrustRevenueCard
        revenue={res.data.revenue}
        loading={false}
        error="API Tổng quan Admin chưa trả về trường doanh thu (revenue)."
        source="api"
        rangeKey="30d"
        onRetry={() => {}}
      />,
    );

    expect(unavailableHtml).toContain(
      'Chưa tải được số liệu doanh thu FinTrust',
    );
    expect(unavailableHtml).toContain('Chưa có số liệu');
    expect(unavailableHtml).toContain('Thử tải lại');
    expect(unavailableHtml).not.toContain('19.000 VND');
  });

  it('parses `revenue` field from GET /api/v2/admin/dashboard with active filter query', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('/api/v2/admin/dashboard')) {
        return {
          status: 200,
          json: async () => ({
            ok: true,
            data: {
              from: '2026-12-01',
              to: '2026-12-12',
              organizations: [{ id: 'org-1', name: 'Ngân hàng A' }],
              applications: { total: 1, byStatus: { SETTLED: 1 } },
              payouts: { confirmedCount: 1, confirmedVnd: 20_000_000 },
              loans: {
                activeCount: 0,
                settledCount: 1,
                overdueInstallments: 0,
                lateInstallments: 0,
              },
              ledger: {
                accruedVnd: 100_000,
                receivedVnd: 100_000,
                outstandingVnd: 0,
                reversedVnd: 0,
              },
              autopayFeeVnd: 19_000,
              revenue: {
                totalCollectedVnd: 119_000,
                commissionReceivedVnd: 100_000,
                autopayFeeReceivedVnd: 19_000,
                commissionOutstandingVnd: 0,
              },
              items: [],
            },
          }),
        };
      }
      return { status: 200, json: async () => ({ ok: true, data: [] }) };
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await v2HttpLendingDashboardClient.getAdminDashboard({
      from: '2026-12-01',
      to: '2026-12-12',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.revenue).toEqual({
      totalCollectedVnd: 119_000,
      commissionReceivedVnd: 100_000,
      autopayFeeReceivedVnd: 19_000,
      commissionOutstandingVnd: 0,
    });
  });
});
