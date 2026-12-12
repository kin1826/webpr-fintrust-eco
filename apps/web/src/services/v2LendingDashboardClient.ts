import type { AuthV2TransportMode, V2ErrorCode, V2Result } from '../types/v2Auth';
import type {
  V2AdminDashboardData,
  V2AdminRevenueSummary,
  V2CommissionSummary,
  V2DashboardApplicationsSummary,
  V2DashboardFilterQuery,
  V2DashboardLoansSummary,
  V2DashboardPayoutsSummary,
  V2DashboardTotals,
  V2DisbursementTrackingRow,
  V2ExcelExportPayload,
  V2LenderDashboardData,
  V2RawBackendDashboardResponse,
} from '../types/v2LendingDashboard';
import { normalizeAdminRevenue } from '../utils/adminRevenue';
import type { V2Application } from '../types/v2Phase06';
import { getAuthV2Mode, httpRequestV2 } from './v2AuthClient';
import { v2AuthFixture } from './v2AuthFixture';
import { v2HttpPhase04Client } from './v2Phase04Client';
import { v2Phase04Fixture } from './v2Phase04Fixture';
import { v2HttpPhase06Client } from './v2Phase06Client';
import { v2Phase06Fixture } from './v2Phase06Fixture';
import { readStoredAuthToken } from './v2SessionCache';

export const COMMISSION_RATE_BPS = 50;
export const DEFAULT_AUTOPAY_FEE_VND = 19_000;

/** 50 bps half-up integer rounding on confirmed disbursed VND: 50,000,000 -> 250,000 */
export function calculateCommissionVnd(
  disbursedVnd: number,
  rateBps = COMMISSION_RATE_BPS,
): number {
  if (!Number.isFinite(disbursedVnd) || disbursedVnd <= 0) return 0;
  return Math.floor((Math.round(disbursedVnd) * rateBps + 5000) / 10000);
}

function formatHcmDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Returns an inclusive `from` and exclusive `to` YYYY-MM-DD range
 * in Asia/Ho_Chi_Minh business days so live Backend parseRange(url) always succeeds.
 */
export function getDefaultDashboardDateRange(
  days = 30,
  now = new Date(),
): { from: string; to: string } {
  const safeDays = Math.max(1, Math.round(days));
  const fromDate = new Date(now.getTime() - (safeDays - 1) * 24 * 60 * 60 * 1000);
  const toDate = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  return {
    from: formatHcmDate(fromDate),
    to: formatHcmDate(toDate),
  };
}

function resolveRange(query?: V2DashboardFilterQuery): {
  from: string;
  to: string;
} {
  const defaults = getDefaultDashboardDateRange(30);
  const from = query?.from?.trim() || defaults.from;
  const to = query?.to?.trim() || defaults.to;
  return { from, to };
}

function tokenOrEmpty(): string | undefined {
  return readStoredAuthToken()?.token;
}

function buildQuerySuffix(
  query?: V2DashboardFilterQuery,
  requireRange = true,
): string {
  const params = new URLSearchParams();
  if (requireRange) {
    const { from, to } = resolveRange(query);
    params.set('from', from);
    params.set('to', to);
  } else {
    if (query?.from?.trim()) params.set('from', query.from.trim());
    if (query?.to?.trim()) params.set('to', query.to.trim());
  }
  if (query?.organizationId?.trim()) {
    params.set('organizationId', query.organizationId.trim());
  }
  return params.size ? `?${params.toString()}` : '';
}

function parseFilenameFromDisposition(
  header: string | null,
  fallback: string,
): string {
  if (!header) return fallback;
  const match = /filename\*?=(?:UTF-8'')?["']?([^"';\n]+)["']?/i.exec(header);
  return match?.[1] ? decodeURIComponent(match[1]) : fallback;
}

function isWithinDateRange(
  isoDate: string | null | undefined,
  from?: string,
  to?: string,
): boolean {
  if (!isoDate) return !from && !to;
  const parsed = new Date(isoDate);
  const datePart = Number.isNaN(parsed.getTime())
    ? isoDate.slice(0, 10)
    : formatHcmDate(parsed);
  if (from?.trim() && datePart < from.trim()) return false;
  // `to` is exclusive per lending-demo-api-v1
  if (to?.trim() && datePart >= to.trim()) return false;
  return true;
}

function toSafeNumber(value: unknown): number {
  const num = Number(value ?? 0);
  return Number.isFinite(num) ? num : 0;
}

export function mapAppToRow(app: V2Application): V2DisbursementTrackingRow {
  const disbursedAmountVnd =
    app.status === 'DISBURSED' || app.status === 'SETTLED'
      ? (app.payout?.disbursedAmountVnd ?? app.amountVnd)
      : (app.payout?.disbursedAmountVnd ?? null);
  return {
    applicationId: app.id,
    organizationId: app.organizationId,
    organizationName: app.organizationName ?? app.organizationId,
    packageName: app.packageName ?? app.packageId,
    borrowerName: app.borrowerName ?? 'Người vay mô phỏng',
    requestedAmountVnd: app.amountVnd,
    disbursedAmountVnd,
    status: app.status,
    disbursementMode: app.disbursementMode ?? 'MANUAL',
    fintrustDecisionSource: app.decisions?.fintrust?.source ?? null,
    bankDecisionSource: app.decisions?.bank?.source ?? null,
    updatedAt: app.updatedAt ?? app.submittedAt ?? new Date().toISOString(),
  };
}

/**
 * Maps live Backend dashboard response (`applications`, `payouts`, `loans`, `ledger`,
 * `commissionBps`, `autopayFeeVnd`) into normalized UI models, handling empty datasets
 * and zero counts cleanly.
 */
export function normalizeBackendDashboardPayload(
  raw: V2RawBackendDashboardResponse,
  fallbackRange: { from: string; to: string },
  detailRows: V2DisbursementTrackingRow[] = [],
): {
  range: { from: string; to: string };
  applications: V2DashboardApplicationsSummary;
  payouts: V2DashboardPayoutsSummary;
  loans: V2DashboardLoansSummary;
  ledger: V2CommissionSummary;
  autopayFeeVnd: number;
  revenue: V2AdminRevenueSummary | null;
  totals: V2DashboardTotals;
  items: V2DisbursementTrackingRow[];
  hasDashboardItems: boolean;
} {
  const byStatus: Record<string, number> = {};
  if (raw.applications?.byStatus && typeof raw.applications.byStatus === 'object') {
    for (const [status, count] of Object.entries(raw.applications.byStatus)) {
      byStatus[status] = toSafeNumber(count);
    }
  }
  const appTotal =
    raw.applications?.total !== undefined
      ? toSafeNumber(raw.applications.total)
      : Object.values(byStatus).reduce((sum, v) => sum + v, 0);

  const applications: V2DashboardApplicationsSummary = {
    total: appTotal,
    byStatus,
  };

  const payouts: V2DashboardPayoutsSummary = {
    confirmedCount: toSafeNumber(raw.payouts?.confirmedCount),
    confirmedVnd: toSafeNumber(raw.payouts?.confirmedVnd),
  };

  const loans: V2DashboardLoansSummary = {
    activeCount: toSafeNumber(raw.loans?.activeCount),
    settledCount: toSafeNumber(raw.loans?.settledCount),
    overdueInstallments: toSafeNumber(raw.loans?.overdueInstallments),
    lateInstallments: toSafeNumber(raw.loans?.lateInstallments),
  };

  const ledger: V2CommissionSummary = {
    rateBps:
      toSafeNumber(
        raw.commission?.rateBps ?? raw.commissionBps ?? COMMISSION_RATE_BPS,
      ) || COMMISSION_RATE_BPS,
    accruedVnd: toSafeNumber(
      raw.ledger?.accruedVnd ?? raw.commission?.accruedVnd,
    ),
    receivedVnd: toSafeNumber(
      raw.ledger?.receivedVnd ?? raw.commission?.receivedVnd,
    ),
    outstandingVnd: toSafeNumber(
      raw.ledger?.outstandingVnd ?? raw.commission?.outstandingVnd,
    ),
    reversedVnd: toSafeNumber(
      raw.ledger?.reversedVnd ?? raw.commission?.reversedVnd,
    ),
  };

  const autopayFeeVnd =
    raw.autopayFeeVnd !== undefined
      ? toSafeNumber(raw.autopayFeeVnd)
      : DEFAULT_AUTOPAY_FEE_VND;

  // Strictly parse `raw.revenue`; never fall back to unit price `autopayFeeVnd`.
  const revenue = normalizeAdminRevenue(raw.revenue);

  const hasDashboardItems = Array.isArray(raw.items);
  const items = hasDashboardItems ? raw.items! : detailRows;

  let autoCount = 0;
  let manualCount = 0;
  for (const r of items) {
    if (r.disbursementMode === 'AUTO') autoCount += 1;
    else manualCount += 1;
  }

  const totals: V2DashboardTotals = {
    applications: applications.total,
    awaitingTerms: toSafeNumber(byStatus.AWAITING_TERMS_ACCEPTANCE),
    payoutPending: toSafeNumber(byStatus.PAYOUT_PENDING),
    payoutUnknown: toSafeNumber(byStatus.PAYOUT_UNKNOWN),
    payoutFailed: toSafeNumber(byStatus.PAYOUT_FAILED),
    disbursed: Math.max(
      toSafeNumber(byStatus.DISBURSED),
      payouts.confirmedCount,
    ),
    settled: Math.max(toSafeNumber(byStatus.SETTLED), loans.settledCount),
    totalDisbursedVnd: payouts.confirmedVnd,
    autoCount,
    manualCount,
  };

  return {
    range: {
      from: raw.from || fallbackRange.from,
      to: raw.to || fallbackRange.to,
    },
    applications,
    payouts,
    loans,
    ledger,
    autopayFeeVnd,
    revenue,
    totals,
    items,
    hasDashboardItems,
  };
}

function buildFixtureRawMetrics(
  rows: V2DisbursementTrackingRow[],
  range: { from: string; to: string },
  organizationId: string | null,
): V2RawBackendDashboardResponse {
  const byStatus: Record<string, number> = {};
  let confirmedCount = 0;
  let confirmedVnd = 0;
  let activeCount = 0;
  let settledCount = 0;
  let accruedVnd = 0;
  let receivedVnd = 0;
  let autopayFeeReceivedVnd = 0;

  for (const r of rows) {
    byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    if (r.status === 'DISBURSED' || r.status === 'SETTLED') {
      const amount = r.disbursedAmountVnd ?? r.requestedAmountVnd;
      confirmedCount += 1;
      confirmedVnd += amount;
      const fee = calculateCommissionVnd(amount);
      accruedVnd += fee;
      if (r.disbursementMode === 'AUTO') {
        autopayFeeReceivedVnd += DEFAULT_AUTOPAY_FEE_VND;
      }
      if (r.status === 'SETTLED') {
        settledCount += 1;
        receivedVnd += fee;
      } else {
        activeCount += 1;
      }
    }
  }

  const outstandingVnd = Math.max(0, accruedVnd - receivedVnd);

  return {
    organizationId,
    from: range.from,
    to: range.to,
    applications: {
      total: rows.length,
      byStatus,
    },
    payouts: {
      confirmedCount,
      confirmedVnd,
    },
    loans: {
      activeCount,
      settledCount,
      overdueInstallments: 0,
      lateInstallments: 0,
    },
    ledger: {
      accruedVnd,
      receivedVnd,
      outstandingVnd,
      reversedVnd: 0,
    },
    commissionBps: COMMISSION_RATE_BPS,
    autopayFeeVnd: DEFAULT_AUTOPAY_FEE_VND,
    revenue: {
      totalCollectedVnd: receivedVnd + autopayFeeReceivedVnd,
      commissionReceivedVnd: receivedVnd,
      autopayFeeReceivedVnd,
      commissionOutstandingVnd: outstandingVnd,
    },
  };
}

function buildFixtureExcelBlob(
  scope: 'lender' | 'admin',
  rows: V2DisbursementTrackingRow[],
  commission?: V2CommissionSummary,
): Blob {
  const headers = [
    'Ma ho so',
    'To chuc',
    'Goi vay',
    'Nguoi vay',
    'So tien de nghi (VND)',
    'So tien giai ngan (VND)',
    'Trang thai',
    'Che do giai ngan',
    'Nguon quyet dinh FinTrust',
    'Nguon quyet dinh To chuc',
    'Cap nhat luc',
  ];
  const lines = [
    headers.join('\t'),
    ...rows.map((r) =>
      [
        r.applicationId,
        r.organizationName,
        r.packageName,
        r.borrowerName,
        String(r.requestedAmountVnd),
        r.disbursedAmountVnd != null ? String(r.disbursedAmountVnd) : '',
        r.status,
        r.disbursementMode,
        r.fintrustDecisionSource ?? '',
        r.bankDecisionSource ?? '',
        r.updatedAt,
      ].join('\t'),
    ),
  ];
  if (scope === 'admin' && commission) {
    lines.push(
      '',
      `Hoa hong (${commission.rateBps} bps)\tPhat sinh: ${commission.accruedVnd}\tDa thu: ${commission.receivedVnd}\tCon phai thu: ${commission.outstandingVnd}\tDao nguoc: ${commission.reversedVnd}`,
    );
  }
  return new Blob(['\uFEFF' + lines.join('\n')], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function fetchExcelBinary(
  path: string,
  fallbackFilename: string,
): Promise<V2Result<V2ExcelExportPayload>> {
  const token = tokenOrEmpty();
  const headers = new Headers({
    Accept:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/json',
  });
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  try {
    const response = await fetch(`/api/v2${path}`, {
      method: 'GET',
      headers,
      cache: 'no-store',
    });
    if (!response.ok) {
      let code: V2ErrorCode =
        response.status === 401
          ? 'UNAUTHENTICATED'
          : response.status === 403
            ? 'FORBIDDEN'
            : response.status === 404
              ? 'NOT_FOUND'
              : response.status === 400 || response.status === 422
                ? 'VALIDATION'
                : 'TEMPORARILY_UNAVAILABLE';
      let message = 'Không thể xuất file Excel báo cáo từ máy chủ.';
      try {
        const errJson = (await response.json()) as {
          error?: { code?: V2ErrorCode; message?: string };
        };
        if (errJson?.error?.code) code = errJson.error.code;
        if (errJson?.error?.message) message = errJson.error.message;
      } catch {
        // Ignore non-JSON error body
      }
      return { ok: false, error: { code, message } };
    }
    const contentType =
      response.headers.get('content-type') ??
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const blob = await response.blob();
    const filename = parseFilenameFromDisposition(
      response.headers.get('content-disposition'),
      fallbackFilename,
    );
    return {
      ok: true,
      data: { blob, filename, contentType, source: 'api' },
    };
  } catch {
    return {
      ok: false,
      error: {
        code: 'TEMPORARILY_UNAVAILABLE',
        message: 'Mất kết nối khi tải file Excel báo cáo.',
      },
    };
  }
}

export const v2HttpLendingDashboardClient = {
  async getLenderDashboard(
    query?: V2DashboardFilterQuery,
  ): Promise<V2Result<V2LenderDashboardData>> {
    const range = resolveRange(query);
    const suffix = buildQuerySuffix({ ...query, ...range }, true);

    const dashRes = await httpRequestV2<V2RawBackendDashboardResponse>(
      `/lender/dashboard${suffix}`,
      { method: 'GET', token: tokenOrEmpty() },
    );

    if (!dashRes.result.ok) return dashRes.result;
    const raw = dashRes.result.data;

    let fallbackApps: V2DisbursementTrackingRow[] = [];
    if (!Array.isArray(raw.items)) {
      const appsRes = await v2HttpPhase06Client.lender.listApplications().catch(
        () =>
          ({
            ok: false as const,
            error: { code: 'TEMPORARILY_UNAVAILABLE' as const, message: '' },
          }),
      );
      if (appsRes.ok && Array.isArray(appsRes.data)) {
        fallbackApps = appsRes.data
          .filter((a) =>
            isWithinDateRange(
              a.submittedAt ?? a.updatedAt,
              range.from,
              range.to,
            ),
          )
          .map(mapAppToRow);
      }
    }

    const normalized = normalizeBackendDashboardPayload(
      raw,
      range,
      fallbackApps,
    );

    const orgId = raw.organizationId ?? '';
    let orgName = raw.organizationName ?? '';
    if (!orgName) {
      const orgRes = await v2HttpPhase04Client.lender.getOrganization().catch(
        () =>
          ({
            ok: false as const,
            error: { code: 'TEMPORARILY_UNAVAILABLE' as const, message: '' },
          }),
      );
      orgName = orgRes.ok ? orgRes.data.name : orgId;
    }

    return {
      ok: true,
      data: {
        source: 'api',
        organizationId: orgId,
        organizationName: orgName,
        range: normalized.range,
        applications: normalized.applications,
        payouts: normalized.payouts,
        loans: normalized.loans,
        ledger: normalized.ledger,
        autopayFeeVnd: normalized.autopayFeeVnd,
        totals: normalized.totals,
        items: normalized.items,
        itemsSource: normalized.hasDashboardItems
          ? 'dashboard'
          : 'applications_api',
      },
    };
  },

  async exportLenderDashboardXlsx(
    query?: V2DashboardFilterQuery,
  ): Promise<V2Result<V2ExcelExportPayload>> {
    const range = resolveRange(query);
    return fetchExcelBinary(
      `/lender/dashboard.xlsx${buildQuerySuffix({ ...query, ...range }, true)}`,
      `fintrust-lender-dashboard-${range.from}-${range.to}.xlsx`,
    );
  },

  async getAdminDashboard(
    query?: V2DashboardFilterQuery,
  ): Promise<V2Result<V2AdminDashboardData>> {
    const range = resolveRange(query);
    const suffix = buildQuerySuffix({ ...query, ...range }, true);

    const dashRes = await httpRequestV2<V2RawBackendDashboardResponse>(
      `/admin/dashboard${suffix}`,
      { method: 'GET', token: tokenOrEmpty() },
    );

    if (!dashRes.result.ok) return dashRes.result;
    const raw = dashRes.result.data;

    let organizations = Array.isArray(raw.organizations)
      ? raw.organizations.map((o) => ({ id: o.id, name: o.name }))
      : [];
    if (organizations.length === 0) {
      const orgsRes = await v2HttpPhase04Client.admin.listOrganizations().catch(
        () =>
          ({
            ok: false as const,
            error: { code: 'TEMPORARILY_UNAVAILABLE' as const, message: '' },
          }),
      );
      if (orgsRes.ok && Array.isArray(orgsRes.data)) {
        organizations = orgsRes.data.map((o) => ({ id: o.id, name: o.name }));
      }
    }

    let fallbackQueue: V2DisbursementTrackingRow[] = [];
    if (!Array.isArray(raw.items)) {
      const queueRes = await v2HttpPhase06Client.admin.listReviewQueue().catch(
        () =>
          ({
            ok: false as const,
            error: { code: 'TEMPORARILY_UNAVAILABLE' as const, message: '' },
          }),
      );
      if (queueRes.ok && Array.isArray(queueRes.data)) {
        fallbackQueue = queueRes.data
          .filter((a) => {
            if (
              query?.organizationId?.trim() &&
              a.organizationId !== query.organizationId.trim()
            ) {
              return false;
            }
            return isWithinDateRange(
              a.submittedAt ?? a.updatedAt,
              range.from,
              range.to,
            );
          })
          .map(mapAppToRow);
      }
    }

    const normalized = normalizeBackendDashboardPayload(
      raw,
      range,
      fallbackQueue,
    );

    return {
      ok: true,
      data: {
        source: 'api',
        range: normalized.range,
        organizationId:
          raw.organizationId ?? (query?.organizationId?.trim() || null),
        organizations,
        applications: normalized.applications,
        payouts: normalized.payouts,
        loans: normalized.loans,
        commission: normalized.ledger,
        autopayFeeVnd: normalized.autopayFeeVnd,
        revenue: normalized.revenue,
        totals: normalized.totals,
        items: normalized.items,
        itemsSource: normalized.hasDashboardItems
          ? 'dashboard'
          : 'review_queue_api',
      },
    };
  },

  async exportAdminDashboardXlsx(
    query?: V2DashboardFilterQuery,
  ): Promise<V2Result<V2ExcelExportPayload>> {
    const range = resolveRange(query);
    return fetchExcelBinary(
      `/admin/dashboard.xlsx${buildQuerySuffix({ ...query, ...range }, true)}`,
      `fintrust-admin-dashboard-${range.from}-${range.to}.xlsx`,
    );
  },
};

export const v2FixtureLendingDashboardClient = {
  async getLenderDashboard(
    query?: V2DashboardFilterQuery,
  ): Promise<V2Result<V2LenderDashboardData>> {
    const sess = await v2AuthFixture.getSession();
    if (!sess.ok) return sess;
    if (!sess.data) {
      return {
        ok: false,
        error: { code: 'UNAUTHENTICATED', message: 'Thiếu phiên đăng nhập.' },
      };
    }
    if (
      sess.data.role !== 'LENDER_OWNER' &&
      sess.data.role !== 'LENDER_MANAGER'
    ) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Tài khoản không có quyền trong tổ chức.',
        },
      };
    }
    const appsRes = await v2Phase06Fixture.listLenderApplications();
    if (!appsRes.ok) return appsRes;
    const orgRes = await v2Phase04Fixture.getLenderOrganization();
    const orgName = orgRes.ok ? orgRes.data.name : (sess.data.organizationId ?? '');
    const range = resolveRange(query);
    const rows = appsRes.data
      .filter((a) =>
        isWithinDateRange(a.updatedAt ?? a.submittedAt, query?.from, query?.to),
      )
      .map(mapAppToRow);
    const raw = buildFixtureRawMetrics(
      rows,
      range,
      sess.data.organizationId ?? '',
    );
    const normalized = normalizeBackendDashboardPayload(raw, range, rows);
    return {
      ok: true,
      data: {
        source: 'fixture',
        organizationId: sess.data.organizationId ?? '',
        organizationName: orgName,
        range: normalized.range,
        applications: normalized.applications,
        payouts: normalized.payouts,
        loans: normalized.loans,
        ledger: normalized.ledger,
        autopayFeeVnd: normalized.autopayFeeVnd,
        totals: normalized.totals,
        items: normalized.items,
        itemsSource: 'fixture',
      },
    };
  },

  async exportLenderDashboardXlsx(
    query?: V2DashboardFilterQuery,
  ): Promise<V2Result<V2ExcelExportPayload>> {
    const dash = await this.getLenderDashboard(query);
    if (!dash.ok) return dash;
    const blob = buildFixtureExcelBlob('lender', dash.data.items);
    return {
      ok: true,
      data: {
        blob,
        filename: `fintrust-lender-dashboard-${dash.data.range.from}-${dash.data.range.to}.xlsx`,
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        source: 'fixture',
      },
    };
  },

  async getAdminDashboard(
    query?: V2DashboardFilterQuery,
  ): Promise<V2Result<V2AdminDashboardData>> {
    const sess = await v2AuthFixture.getSession();
    if (!sess.ok) return sess;
    if (!sess.data) {
      return {
        ok: false,
        error: { code: 'UNAUTHENTICATED', message: 'Thiếu phiên đăng nhập.' },
      };
    }
    if (sess.data.role !== 'PLATFORM_ADMIN') {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Quản trị FinTrust được xem thống kê toàn nền tảng.',
        },
      };
    }
    const [appsRes, orgsRes] = await Promise.all([
      v2Phase06Fixture.listAllAdminApplications(),
      v2Phase04Fixture.listAdminOrganizations(),
    ]);
    if (!appsRes.ok) return appsRes;
    const organizations = orgsRes.ok
      ? orgsRes.data.map((o) => ({ id: o.id, name: o.name }))
      : [];
    const range = resolveRange(query);
    const rows = appsRes.data
      .filter((a) => {
        if (
          query?.organizationId?.trim() &&
          a.organizationId !== query.organizationId.trim()
        ) {
          return false;
        }
        return isWithinDateRange(
          a.updatedAt ?? a.submittedAt,
          query?.from,
          query?.to,
        );
      })
      .map(mapAppToRow);
    const raw = buildFixtureRawMetrics(
      rows,
      range,
      query?.organizationId?.trim() || null,
    );
    const normalized = normalizeBackendDashboardPayload(raw, range, rows);
    return {
      ok: true,
      data: {
        source: 'fixture',
        range: normalized.range,
        organizationId: query?.organizationId?.trim() || null,
        organizations,
        applications: normalized.applications,
        payouts: normalized.payouts,
        loans: normalized.loans,
        commission: normalized.ledger,
        autopayFeeVnd: normalized.autopayFeeVnd,
        revenue: normalized.revenue,
        totals: normalized.totals,
        items: normalized.items,
        itemsSource: 'fixture',
      },
    };
  },

  async exportAdminDashboardXlsx(
    query?: V2DashboardFilterQuery,
  ): Promise<V2Result<V2ExcelExportPayload>> {
    const dash = await this.getAdminDashboard(query);
    if (!dash.ok) return dash;
    const blob = buildFixtureExcelBlob(
      'admin',
      dash.data.items,
      dash.data.commission,
    );
    return {
      ok: true,
      data: {
        blob,
        filename: `fintrust-admin-dashboard-${dash.data.range.from}-${dash.data.range.to}.xlsx`,
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        source: 'fixture',
      },
    };
  },
};

export function createV2LendingDashboardClient(
  mode: AuthV2TransportMode = getAuthV2Mode(),
) {
  if (mode === 'api') {
    return { mode, ...v2HttpLendingDashboardClient };
  }
  return { mode, ...v2FixtureLendingDashboardClient };
}

export const v2LendingDashboardClient = createV2LendingDashboardClient();
