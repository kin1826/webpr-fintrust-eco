import type { AuthV2TransportMode, V2ErrorCode, V2Result } from '../types/v2Auth';
import type {
  V2AdminDashboardData,
  V2CommissionSummary,
  V2DashboardFilterQuery,
  V2DashboardTotals,
  V2DisbursementTrackingRow,
  V2ExcelExportPayload,
  V2LenderDashboardData,
} from '../types/v2LendingDashboard';
import type { V2Application } from '../types/v2Phase06';
import { getAuthV2Mode, httpRequestV2 } from './v2AuthClient';
import { v2AuthFixture } from './v2AuthFixture';
import { v2Phase04Fixture } from './v2Phase04Fixture';
import { v2Phase06Fixture } from './v2Phase06Fixture';
import { readStoredAuthToken } from './v2SessionCache';

export const COMMISSION_RATE_BPS = 50;

/** 50 bps half-up integer rounding on confirmed disbursed VND: 50,000,000 -> 250,000 */
export function calculateCommissionVnd(
  disbursedVnd: number,
  rateBps = COMMISSION_RATE_BPS,
): number {
  if (!Number.isFinite(disbursedVnd) || disbursedVnd <= 0) return 0;
  return Math.floor((Math.round(disbursedVnd) * rateBps + 5000) / 10000);
}

function tokenOrEmpty(): string | undefined {
  return readStoredAuthToken()?.token;
}

function buildQuerySuffix(query?: V2DashboardFilterQuery): string {
  const params = new URLSearchParams();
  if (query?.from?.trim()) params.set('from', query.from.trim());
  if (query?.to?.trim()) params.set('to', query.to.trim());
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
  const datePart = isoDate.slice(0, 10);
  if (from?.trim() && datePart < from.trim()) return false;
  // `to` is exclusive per lending-demo-api-v1
  if (to?.trim() && datePart >= to.trim()) return false;
  return true;
}

function mapAppToRow(app: V2Application): V2DisbursementTrackingRow {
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

function computeTotals(rows: V2DisbursementTrackingRow[]): V2DashboardTotals {
  const totals: V2DashboardTotals = {
    applications: rows.length,
    awaitingTerms: 0,
    payoutPending: 0,
    payoutUnknown: 0,
    payoutFailed: 0,
    disbursed: 0,
    settled: 0,
    totalDisbursedVnd: 0,
    autoCount: 0,
    manualCount: 0,
  };
  for (const r of rows) {
    if (r.disbursementMode === 'AUTO') totals.autoCount += 1;
    else totals.manualCount += 1;
    if (r.status === 'AWAITING_TERMS_ACCEPTANCE') totals.awaitingTerms += 1;
    else if (r.status === 'PAYOUT_PENDING') totals.payoutPending += 1;
    else if (r.status === 'PAYOUT_UNKNOWN') totals.payoutUnknown += 1;
    else if (r.status === 'PAYOUT_FAILED') totals.payoutFailed += 1;
    else if (r.status === 'DISBURSED') {
      totals.disbursed += 1;
      totals.totalDisbursedVnd += r.disbursedAmountVnd ?? 0;
    } else if (r.status === 'SETTLED') {
      totals.settled += 1;
      totals.totalDisbursedVnd += r.disbursedAmountVnd ?? 0;
    }
  }
  return totals;
}

function computeCommission(
  rows: V2DisbursementTrackingRow[],
): V2CommissionSummary {
  let accruedVnd = 0;
  let receivedVnd = 0;
  const reversedVnd = 0;
  for (const r of rows) {
    if (
      (r.status === 'DISBURSED' || r.status === 'SETTLED') &&
      r.disbursedAmountVnd != null
    ) {
      const fee = calculateCommissionVnd(r.disbursedAmountVnd);
      accruedVnd += fee;
      if (r.status === 'SETTLED') {
        receivedVnd += fee;
      }
    }
  }
  return {
    rateBps: COMMISSION_RATE_BPS,
    accruedVnd,
    receivedVnd,
    outstandingVnd: Math.max(0, accruedVnd - receivedVnd - reversedVnd),
    reversedVnd,
  };
}

function buildFixtureExcelBlob(
  scope: 'lender' | 'admin',
  rows: V2DisbursementTrackingRow[],
  commission?: V2CommissionSummary,
): Blob {
  // UTF-8 BOM + tab-separated worksheet XML (SpreadsheetML) downloadable as .xlsx in fixture mode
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

async function fetchExcelBinary(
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
    const { result } = await httpRequestV2<V2LenderDashboardData>(
      `/lender/dashboard${buildQuerySuffix(query)}`,
      { method: 'GET', token: tokenOrEmpty() },
    );
    if (!result.ok) return result;
    return { ok: true, data: { ...result.data, source: 'api' } };
  },
  async exportLenderDashboardXlsx(
    query?: V2DashboardFilterQuery,
  ): Promise<V2Result<V2ExcelExportPayload>> {
    return fetchExcelBinary(
      `/lender/dashboard.xlsx${buildQuerySuffix(query)}`,
      'fintrust-lender-dashboard.xlsx',
    );
  },
  async getAdminDashboard(
    query?: V2DashboardFilterQuery,
  ): Promise<V2Result<V2AdminDashboardData>> {
    const { result } = await httpRequestV2<V2AdminDashboardData>(
      `/admin/dashboard${buildQuerySuffix(query)}`,
      { method: 'GET', token: tokenOrEmpty() },
    );
    if (!result.ok) return result;
    return { ok: true, data: { ...result.data, source: 'api' } };
  },
  async exportAdminDashboardXlsx(
    query?: V2DashboardFilterQuery,
  ): Promise<V2Result<V2ExcelExportPayload>> {
    return fetchExcelBinary(
      `/admin/dashboard.xlsx${buildQuerySuffix(query)}`,
      'fintrust-admin-dashboard.xlsx',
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
    const rows = appsRes.data
      .filter((a) =>
        isWithinDateRange(a.updatedAt ?? a.submittedAt, query?.from, query?.to),
      )
      .map(mapAppToRow);
    return {
      ok: true,
      data: {
        source: 'fixture',
        organizationId: sess.data.organizationId ?? '',
        organizationName: orgName,
        range: { from: query?.from?.trim() || null, to: query?.to?.trim() || null },
        totals: computeTotals(rows),
        items: rows,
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
        filename: `fintrust-lender-dashboard-${dash.data.range.from ?? 'all'}-${dash.data.range.to ?? 'now'}.xlsx`,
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
    return {
      ok: true,
      data: {
        source: 'fixture',
        range: { from: query?.from?.trim() || null, to: query?.to?.trim() || null },
        organizationId: query?.organizationId?.trim() || null,
        organizations,
        totals: computeTotals(rows),
        commission: computeCommission(rows),
        items: rows,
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
        filename: `fintrust-admin-dashboard-${dash.data.range.from ?? 'all'}-${dash.data.range.to ?? 'now'}.xlsx`,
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
