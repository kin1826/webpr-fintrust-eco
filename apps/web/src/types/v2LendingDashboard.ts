import type {
  V2ApplicationStatus,
  V2DecisionSource,
} from './v2Phase06';

export interface V2DashboardFilterQuery {
  /** Inclusive ISO date (YYYY-MM-DD, Asia/Ho_Chi_Minh business day) */
  from?: string;
  /** Exclusive ISO date (YYYY-MM-DD, Asia/Ho_Chi_Minh business day) */
  to?: string;
  /** Optional organization filter (Admin only) */
  organizationId?: string;
}

export interface V2RawBackendRevenue {
  totalCollectedVnd?: number | null;
  totalReceivedVnd?: number | null;
  collectedTotalVnd?: number | null;
  commissionReceivedVnd?: number | null;
  commissionCollectedVnd?: number | null;
  autopayFeeReceivedVnd?: number | null;
  autopayReceivedVnd?: number | null;
  autopayFeeCollectedVnd?: number | null;
  autopayCollectedVnd?: number | null;
  commissionOutstandingVnd?: number | null;
  commissionPendingVnd?: number | null;
}

export interface V2AdminRevenueSummary {
  /** Tổng đã thu = Hoa hồng đã thu + Phí AutoPay đã thu */
  totalCollectedVnd: number;
  /** Hoa hồng đã thu (VND) */
  commissionReceivedVnd: number;
  /** Phí AutoPay đã thu (VND) */
  autopayFeeReceivedVnd: number;
  /** Hoa hồng còn phải thu (VND), không cộng vào Tổng đã thu */
  commissionOutstandingVnd: number;
}

/** Raw JSON payload returned by Backend GET /api/v2/{lender|admin}/dashboard */
export interface V2RawBackendDashboardResponse {
  organizationId?: string | null;
  organizationName?: string | null;
  organizations?: Array<{ id: string; name: string }>;
  from: string;
  to: string;
  range?: { from?: string | null; to?: string | null };
  applications?: {
    total?: number;
    byStatus?: Record<string, number>;
  };
  payouts?: {
    confirmedCount?: number;
    confirmedVnd?: number;
  };
  loans?: {
    activeCount?: number;
    settledCount?: number;
    overdueInstallments?: number;
    lateInstallments?: number;
  };
  ledger?: {
    accruedVnd?: number;
    receivedVnd?: number;
    outstandingVnd?: number;
    reversedVnd?: number;
  };
  commission?: Partial<V2CommissionSummary>;
  commissionBps?: number;
  autopayFeeVnd?: number;
  revenue?: V2RawBackendRevenue | null;
  totals?: Partial<V2DashboardTotals>;
  items?: V2DisbursementTrackingRow[];
}

export interface V2DashboardApplicationsSummary {
  total: number;
  byStatus: Record<string, number>;
}

export interface V2DashboardPayoutsSummary {
  confirmedCount: number;
  confirmedVnd: number;
}

export interface V2DashboardLoansSummary {
  activeCount: number;
  settledCount: number;
  overdueInstallments: number;
  lateInstallments: number;
}

export interface V2CommissionSummary {
  rateBps: number;
  accruedVnd: number;
  receivedVnd: number;
  outstandingVnd: number;
  reversedVnd: number;
}

export interface V2DisbursementTrackingRow {
  applicationId: string;
  organizationId: string;
  organizationName: string;
  packageName: string;
  borrowerName: string;
  requestedAmountVnd: number;
  disbursedAmountVnd: number | null;
  status: V2ApplicationStatus;
  disbursementMode: 'MANUAL' | 'AUTO';
  fintrustDecisionSource: V2DecisionSource | null;
  bankDecisionSource: V2DecisionSource | null;
  updatedAt: string;
}

export interface V2DashboardTotals {
  applications: number;
  awaitingTerms: number;
  payoutPending: number;
  payoutUnknown: number;
  payoutFailed: number;
  disbursed: number;
  settled: number;
  totalDisbursedVnd: number;
  autoCount: number;
  manualCount: number;
}

export interface V2LenderDashboardData {
  source: 'api' | 'fixture';
  organizationId: string;
  organizationName: string;
  range: { from: string; to: string };
  applications: V2DashboardApplicationsSummary;
  payouts: V2DashboardPayoutsSummary;
  loans: V2DashboardLoansSummary;
  ledger: V2CommissionSummary;
  autopayFeeVnd: number;
  totals: V2DashboardTotals;
  items: V2DisbursementTrackingRow[];
  itemsSource: 'dashboard' | 'applications_api' | 'fixture';
}

export interface V2AdminDashboardData {
  source: 'api' | 'fixture';
  range: { from: string; to: string };
  organizationId: string | null;
  organizations: Array<{ id: string; name: string }>;
  applications: V2DashboardApplicationsSummary;
  payouts: V2DashboardPayoutsSummary;
  loans: V2DashboardLoansSummary;
  commission: V2CommissionSummary;
  autopayFeeVnd: number;
  revenue: V2AdminRevenueSummary | null;
  totals: V2DashboardTotals;
  items: V2DisbursementTrackingRow[];
  itemsSource: 'dashboard' | 'review_queue_api' | 'fixture';
}

export interface V2ExcelExportPayload {
  blob: Blob;
  filename: string;
  contentType: string;
  source: 'api' | 'fixture';
}
