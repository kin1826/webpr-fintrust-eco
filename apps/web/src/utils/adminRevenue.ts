import type { AdminDateRangeKey } from '../services/adminDashboardAdapter';
import type {
  V2AdminRevenueSummary,
  V2RawBackendRevenue,
} from '../types/v2LendingDashboard';

function parseStrictNonNegativeVnd(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.round(value);
}

/**
 * Normalizes the `revenue` object from GET /api/v2/admin/dashboard.
 * Returns `null` when `revenue` is missing or incomplete — never falls back
 * to `autopayFeeVnd` (unit price) as revenue.
 */
export function normalizeAdminRevenue(
  rawRevenue?: V2RawBackendRevenue | null,
): V2AdminRevenueSummary | null {
  if (!rawRevenue || typeof rawRevenue !== 'object') {
    return null;
  }

  const commissionReceivedVnd = parseStrictNonNegativeVnd(
    rawRevenue.commissionReceivedVnd ?? rawRevenue.commissionCollectedVnd,
  );
  const autopayFeeReceivedVnd = parseStrictNonNegativeVnd(
    rawRevenue.autopayFeeReceivedVnd ??
      rawRevenue.autopayReceivedVnd ??
      rawRevenue.autopayFeeCollectedVnd ??
      rawRevenue.autopayCollectedVnd,
  );
  const commissionOutstandingVnd = parseStrictNonNegativeVnd(
    rawRevenue.commissionOutstandingVnd ?? rawRevenue.commissionPendingVnd,
  );

  if (
    commissionReceivedVnd === null ||
    autopayFeeReceivedVnd === null ||
    commissionOutstandingVnd === null
  ) {
    return null;
  }

  const explicitTotal = parseStrictNonNegativeVnd(
    rawRevenue.totalCollectedVnd ??
      rawRevenue.totalReceivedVnd ??
      rawRevenue.collectedTotalVnd,
  );
  const totalCollectedVnd =
    explicitTotal !== null
      ? explicitTotal
      : commissionReceivedVnd + autopayFeeReceivedVnd;

  return {
    totalCollectedVnd,
    commissionReceivedVnd,
    autopayFeeReceivedVnd,
    commissionOutstandingVnd,
  };
}

/**
 * Builds a deterministic Admin revenue summary fixture.
 * `totalCollectedVnd` is strictly `commissionReceivedVnd + autopayFeeReceivedVnd`
 * (never includes `commissionOutstandingVnd`).
 */
export function buildAdminRevenueFixture(input: {
  commissionReceivedVnd: number;
  autopayFeeReceivedVnd: number;
  commissionOutstandingVnd: number;
}): V2AdminRevenueSummary {
  const commissionReceivedVnd = Math.max(
    0,
    Math.round(input.commissionReceivedVnd),
  );
  const autopayFeeReceivedVnd = Math.max(
    0,
    Math.round(input.autopayFeeReceivedVnd),
  );
  const commissionOutstandingVnd = Math.max(
    0,
    Math.round(input.commissionOutstandingVnd),
  );
  return {
    totalCollectedVnd: commissionReceivedVnd + autopayFeeReceivedVnd,
    commissionReceivedVnd,
    autopayFeeReceivedVnd,
    commissionOutstandingVnd,
  };
}

/** Fixture scenario: 119.000 VND = 100.000 VND hoa hồng + 19.000 VND AutoPay */
export const ADMIN_REVENUE_FIXTURE_COLLECTED: V2AdminRevenueSummary =
  buildAdminRevenueFixture({
    commissionReceivedVnd: 100_000,
    autopayFeeReceivedVnd: 19_000,
    commissionOutstandingVnd: 0,
  });

/** Fixture scenario: hoa hồng 100.000 VND còn phải thu -> tổng đã thu chỉ 19.000 VND */
export const ADMIN_REVENUE_FIXTURE_PENDING_COMMISSION: V2AdminRevenueSummary =
  buildAdminRevenueFixture({
    commissionReceivedVnd: 0,
    autopayFeeReceivedVnd: 19_000,
    commissionOutstandingVnd: 100_000,
  });

export function daysForAdminRangeKey(range: AdminDateRangeKey): number {
  switch (range) {
    case '7d':
      return 7;
    case '90d':
      return 90;
    case '30d':
    default:
      return 30;
  }
}

export function labelForAdminRangeKey(range: AdminDateRangeKey): string {
  switch (range) {
    case '7d':
      return '7 ngày qua';
    case '90d':
      return '90 ngày qua';
    case '30d':
    default:
      return '30 ngày qua';
  }
}
