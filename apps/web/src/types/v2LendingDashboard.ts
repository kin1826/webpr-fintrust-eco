import type {
  V2ApplicationStatus,
  V2DecisionSource,
} from './v2Phase06';

export interface V2DashboardFilterQuery {
  /** Inclusive ISO date (YYYY-MM-DD) */
  from?: string;
  /** Exclusive ISO date (YYYY-MM-DD) */
  to?: string;
  /** Optional organization filter (Admin only) */
  organizationId?: string;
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
  range: { from: string | null; to: string | null };
  totals: V2DashboardTotals;
  items: V2DisbursementTrackingRow[];
}

export interface V2AdminDashboardData {
  source: 'api' | 'fixture';
  range: { from: string | null; to: string | null };
  organizationId: string | null;
  organizations: Array<{ id: string; name: string }>;
  totals: V2DashboardTotals;
  commission: V2CommissionSummary;
  items: V2DisbursementTrackingRow[];
}

export interface V2ExcelExportPayload {
  blob: Blob;
  filename: string;
  contentType: string;
  source: 'api' | 'fixture';
}
