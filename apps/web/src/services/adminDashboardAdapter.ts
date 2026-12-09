import type { AuthV2TransportMode, V2Session } from '../types/v2Auth';
import type { V2OrganizationDetail } from '../types/v2Phase04';
import type {
  V2Application,
  V2ApplicationStatus,
  V2InboxItem,
  V2Report,
} from '../types/v2Phase06';
import { v2AuthClient } from './v2AuthClient';
import { v2Phase04Client } from './v2Phase04Client';
import { v2Phase06Client } from './v2Phase06Client';
import { cleanDisplayText, formatCleanPersonName } from '../utils/displayText';

export type AdminDateRangeKey = '7d' | '30d' | '90d';

export type ServiceHealthStatus =
  | 'ONLINE'
  | 'DEGRADED'
  | 'OFFLINE'
  | 'UNKNOWN'
  | 'NOT_CONFIGURED';

export interface AdminDashboardKpis {
  totalUsers: number | null;
  totalUsersNote: string;
  totalApplications: number;
  applicationsInRange: number;
  pendingAdminReviewCount: number;
  totalOrganizations: number;
  activeOrganizations: number;
  pendingOrganizations: number;
  draftOrganizations: number;
}

export interface LoanActivityPoint {
  label: string;
  fullDate: string;
  submitted: number;
  approved: number;
  declined: number;
}

export interface ApplicationStatusSlice {
  key: string;
  label: string;
  workflowGroup: 'admin' | 'lender';
  count: number;
  percentage: number;
  color: string;
}

export interface FhsBucket {
  rangeLabel: string;
  tierLabel: string;
  min: number;
  max: number;
  count: number;
  color: string;
}

export interface FhsAnalyticsSummary {
  scaleMax: 100;
  averageScore: number | null;
  evaluatedCount: number;
  buckets: FhsBucket[];
}

export interface CapitalOverviewData {
  apiSupported: boolean;
  totalLimitVnd: number | null;
  reservedVnd: number | null;
  disbursedVnd: number;
  requestedActiveVnd: number;
  availableVnd: number | null;
  utilizationPct: number | null;
  note: string;
}

export interface BlockchainMonitorData {
  network: string;
  status: 'CONNECTED' | 'NOT_CONNECTED' | 'PENDING_INTEGRATION';
  statusLabel: string;
  totalTransactions: number | null;
  successRatePct: number | null;
  activeContracts: number | null;
  attestations: number | null;
  capitalReservations: number | null;
  pendingTransactions: number | null;
  failedTransactions: number | null;
  lastSyncedAt: string | null;
  note: string;
}

export interface PendingApplicationRow {
  id: string;
  shortCode: string;
  borrowerName: string;
  fhsScore: number | null;
  amountVnd: number;
  purposeOrPackage: string;
  organizationName: string;
  submittedAt: string | null;
  status: V2ApplicationStatus;
  termMonths: number;
}

export interface RecentActivityItem {
  id: string;
  kind: 'application' | 'organization' | 'security' | 'system';
  title: string;
  description: string;
  createdAt: string;
  to?: string;
  unread?: boolean;
}

export interface SystemServiceItem {
  id: string;
  name: string;
  description: string;
  status: ServiceHealthStatus;
  statusLabel: string;
  latencyMs: number | null;
  checkedAt: string;
}

export interface AdminDashboardData {
  authMode: AuthV2TransportMode;
  fetchedAt: string;
  unreadInboxCount: number;
  kpis: AdminDashboardKpis;
  activitySeriesByRange: Record<AdminDateRangeKey, LoanActivityPoint[]>;
  statusSlices: ApplicationStatusSlice[];
  totalApplicationsForStatus: number;
  fhs: FhsAnalyticsSummary;
  capital: CapitalOverviewData;
  blockchain: BlockchainMonitorData;
  pendingApplications: PendingApplicationRow[];
  recentActivities: RecentActivityItem[];
  services: SystemServiceItem[];
  missingBackendCapabilities: string[];
}

const ADMIN_REVIEW_STATUSES = new Set<V2ApplicationStatus>([
  'WAITING_FINTRUST_ADMIN',
  'ANALYZING',
  'SUBMITTED',
]);

const ADMIN_APPROVED_FORWARD_STATUSES = new Set<V2ApplicationStatus>([
  'PENDING_BANK_CONFIRMATION',
  'AWAITING_TERMS_ACCEPTANCE',
  'PAYOUT_PENDING',
  'DISBURSED',
]);

const DECLINED_STATUSES = new Set<V2ApplicationStatus>([
  'FINTRUST_DECLINED',
  'BANK_DECLINED',
  'TERMS_EXPIRED',
  'PAYOUT_FAILED',
]);

export function formatShortAppCode(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (clean.startsWith('APP') && clean.length <= 12) {
    return clean;
  }
  return `FT-${clean.slice(-4).padStart(4, '0')}`;
}

export function getApplicationStatusMeta(status: V2ApplicationStatus): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  workflowGroup: 'admin' | 'lender';
  color: string;
} {
  switch (status) {
    case 'WAITING_FINTRUST_ADMIN':
      return {
        label: 'Chờ Admin thẩm định',
        tone: 'warning',
        workflowGroup: 'admin',
        color: '#F59E0B',
      };
    case 'ANALYZING':
      return {
        label: 'Đang chấm điểm FHS',
        tone: 'info',
        workflowGroup: 'admin',
        color: '#2563EB',
      };
    case 'SUBMITTED':
      return {
        label: 'Mới tiếp nhận',
        tone: 'info',
        workflowGroup: 'admin',
        color: '#0284C7',
      };
    case 'FINTRUST_DECLINED':
      return {
        label: 'Admin từ chối',
        tone: 'danger',
        workflowGroup: 'admin',
        color: '#DC2626',
      };
    case 'PENDING_BANK_CONFIRMATION':
      return {
        label: 'Chờ tổ chức duyệt',
        tone: 'info',
        workflowGroup: 'lender',
        color: '#0D9488',
      };
    case 'AWAITING_TERMS_ACCEPTANCE':
      return {
        label: 'Chờ ký điều khoản',
        tone: 'info',
        workflowGroup: 'lender',
        color: '#059669',
      };
    case 'DISBURSED':
      return {
        label: 'Đã giải ngân',
        tone: 'success',
        workflowGroup: 'lender',
        color: '#047857',
      };
    case 'BANK_DECLINED':
      return {
        label: 'Tổ chức từ chối',
        tone: 'danger',
        workflowGroup: 'lender',
        color: '#B91C1C',
      };
    case 'PAYOUT_PENDING':
    case 'PAYOUT_UNKNOWN':
      return {
        label: 'Đang giải ngân',
        tone: 'warning',
        workflowGroup: 'lender',
        color: '#D97706',
      };
    case 'PAYOUT_FAILED':
    case 'TERMS_EXPIRED':
      return {
        label: 'Quá hạn / Lỗi giải ngân',
        tone: 'danger',
        workflowGroup: 'lender',
        color: '#991B1B',
      };
    default:
      return {
        label: 'Bản nháp',
        tone: 'neutral',
        workflowGroup: 'admin',
        color: '#94A3B8',
      };
  }
}

function buildDateBuckets(
  range: AdminDateRangeKey,
  applications: V2Application[],
  now: Date,
): LoanActivityPoint[] {
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const bucketCount = range === '7d' ? 7 : 6;
  const stepDays = Math.max(1, Math.floor(days / bucketCount));

  const points: LoanActivityPoint[] = [];
  for (let i = bucketCount - 1; i >= 0; i -= 1) {
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    end.setDate(end.getDate() - i * stepDays);

    const start = new Date(end);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (stepDays - 1));

    const label = `${String(end.getDate()).padStart(2, '0')}/${String(
      end.getMonth() + 1,
    ).padStart(2, '0')}`;
    const fullDate =
      stepDays === 1
        ? label
        : `${String(start.getDate()).padStart(2, '0')}/${String(
            start.getMonth() + 1,
          ).padStart(2, '0')} – ${label}`;

    let submitted = 0;
    let approved = 0;
    let declined = 0;

    for (const app of applications) {
      if (!app.submittedAt) continue;
      const ts = new Date(app.submittedAt).getTime();
      if (Number.isNaN(ts)) continue;
      if (ts >= start.getTime() && ts <= end.getTime()) {
        submitted += 1;
        if (ADMIN_APPROVED_FORWARD_STATUSES.has(app.status)) {
          approved += 1;
        } else if (DECLINED_STATUSES.has(app.status)) {
          declined += 1;
        }
      }
    }

    points.push({ label, fullDate, submitted, approved, declined });
  }

  return points;
}

export function buildFhsSummary(reports: V2Report[]): FhsAnalyticsSummary {
  const buckets: FhsBucket[] = [
    {
      rangeLabel: '0–39',
      tierLabel: 'Rủi ro cao',
      min: 0,
      max: 39,
      count: 0,
      color: '#DC2626',
    },
    {
      rangeLabel: '40–54',
      tierLabel: 'Dưới TB',
      min: 40,
      max: 54,
      count: 0,
      color: '#F59E0B',
    },
    {
      rangeLabel: '55–69',
      tierLabel: 'Trung bình',
      min: 55,
      max: 69,
      count: 0,
      color: '#94A3B8',
    },
    {
      rangeLabel: '70–84',
      tierLabel: 'Tốt',
      min: 70,
      max: 84,
      count: 0,
      color: '#10B981',
    },
    {
      rangeLabel: '85–100',
      tierLabel: 'Rất tốt',
      min: 85,
      max: 100,
      count: 0,
      color: '#047857',
    },
  ];

  const validScores: number[] = [];
  for (const rep of reports) {
    if (typeof rep.score !== 'number' || Number.isNaN(rep.score)) continue;
    const clamped = Math.max(0, Math.min(100, Math.round(rep.score)));
    validScores.push(clamped);
    const bucket = buckets.find((b) => clamped >= b.min && clamped <= b.max);
    if (bucket) {
      bucket.count += 1;
    }
  }

  const averageScore =
    validScores.length > 0
      ? Math.round(
          validScores.reduce((sum, s) => sum + s, 0) / validScores.length,
        )
      : null;

  return {
    scaleMax: 100,
    averageScore,
    evaluatedCount: validScores.length,
    buckets,
  };
}

function buildStatusSlices(
  applications: V2Application[],
): ApplicationStatusSlice[] {
  const groups = [
    {
      key: 'admin-pending',
      label: 'Chờ Admin thẩm định',
      workflowGroup: 'admin' as const,
      color: '#F59E0B',
      match: (s: V2ApplicationStatus) => ADMIN_REVIEW_STATUSES.has(s),
    },
    {
      key: 'admin-approved-lender',
      label: 'Đã thẩm định · Chờ tổ chức',
      workflowGroup: 'lender' as const,
      color: '#047857',
      match: (s: V2ApplicationStatus) =>
        s === 'PENDING_BANK_CONFIRMATION' ||
        s === 'AWAITING_TERMS_ACCEPTANCE' ||
        s === 'PAYOUT_PENDING',
    },
    {
      key: 'disbursed',
      label: 'Đã giải ngân',
      workflowGroup: 'lender' as const,
      color: '#10B981',
      match: (s: V2ApplicationStatus) => s === 'DISBURSED',
    },
    {
      key: 'declined',
      label: 'Từ chối / Quá hạn',
      workflowGroup: 'admin' as const,
      color: '#DC2626',
      match: (s: V2ApplicationStatus) => DECLINED_STATUSES.has(s),
    },
  ];

  const total = applications.length;
  return groups.map((g) => {
    const count = applications.filter((a) => g.match(a.status)).length;
    return {
      key: g.key,
      label: g.label,
      workflowGroup: g.workflowGroup,
      count,
      percentage: total > 0 ? Math.round((count / total) * 100) : 0,
      color: g.color,
    };
  });
}

function buildRecentActivities(
  inboxItems: V2InboxItem[],
  orgs: V2OrganizationDetail[],
): RecentActivityItem[] {
  const items: RecentActivityItem[] = [];

  for (const item of inboxItems.slice(0, 8)) {
    const cleanTitle =
      cleanDisplayText(item.title) ||
      `Sự kiện hồ sơ ${formatShortAppCode(item.applicationId)}`;
    const cleanDesc =
      cleanDisplayText(item.summary) ||
      `Mã hồ sơ ${formatShortAppCode(item.applicationId)} · ${item.event}`;
    items.push({
      id: `inbox-${item.id}`,
      kind: 'application',
      title: cleanTitle,
      description: cleanDesc,
      createdAt: item.createdAt,
      to: `/admin/applications/${item.applicationId}`,
      unread: !item.readAt,
    });
  }

  for (const org of orgs) {
    if (org.status === 'PENDING_VERIFICATION' || org.status === 'DRAFT') {
      items.push({
        id: `org-${org.id}`,
        kind: 'organization',
        title:
          org.status === 'PENDING_VERIFICATION'
            ? 'Tổ chức chờ xác minh'
            : 'Tổ chức mới đăng ký (Bản nháp)',
        description: cleanDisplayText(org.name) || org.name,
        createdAt: new Date().toISOString(),
        to: `/admin/organizations/${org.id}`,
      });
    }
  }

  return items
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
    .slice(0, 6);
}

export async function fetchAdminDashboardData(
  authMode: AuthV2TransportMode,
  session: V2Session | null,
): Promise<AdminDashboardData> {
  const checkedAt = new Date().toISOString();
  const healthStart = performance.now();

  const [healthRes, orgsRes, queueRes, inboxRes] = await Promise.all([
    v2AuthClient.health(),
    v2Phase04Client.admin.listOrganizations(),
    v2Phase06Client.admin.listReviewQueue(),
    v2Phase06Client.inbox.list(),
  ]);

  const healthLatencyMs = Math.max(
    1,
    Math.round(performance.now() - healthStart),
  );

  const orgs = orgsRes.ok ? orgsRes.data : [];
  const applications = queueRes.ok ? queueRes.data : [];
  const inboxItems = inboxRes.ok ? inboxRes.data : [];

  // Fetch FHS reports for up to 8 applications in parallel (no duplicate requests)
  const appsToInspect = applications.slice(0, 8);
  const reportResults = await Promise.all(
    appsToInspect.map((app) =>
      v2Phase06Client.reports.getReport('admin', app.id),
    ),
  );

  const reportByAppId = new Map<string, V2Report>();
  const validReports: V2Report[] = [];
  let anyReportOk = false;
  reportResults.forEach((res, idx) => {
    if (res.ok) {
      anyReportOk = true;
      reportByAppId.set(appsToInspect[idx].id, res.data);
      validReports.push(res.data);
    }
  });

  const now = new Date();
  const activitySeriesByRange: Record<AdminDateRangeKey, LoanActivityPoint[]> = {
    '7d': buildDateBuckets('7d', applications, now),
    '30d': buildDateBuckets('30d', applications, now),
    '90d': buildDateBuckets('90d', applications, now),
  };

  const pendingAdminApps = applications.filter(
    (a) => a.status === 'WAITING_FINTRUST_ADMIN',
  );
  const pendingOrgsCount = orgs.filter(
    (o) => o.status === 'PENDING_VERIFICATION',
  ).length;
  const draftOrgsCount = orgs.filter((o) => o.status === 'DRAFT').length;
  const activeOrgsCount = orgs.filter((o) => o.status === 'ACTIVE').length;

  const orgNameMap = new Map(
    orgs.map((o) => [o.id, cleanDisplayText(o.name) || o.name]),
  );

  const sortedPendingApps = [...applications]
    .sort((a, b) => {
      const aWaiting = a.status === 'WAITING_FINTRUST_ADMIN' ? 0 : 1;
      const bWaiting = b.status === 'WAITING_FINTRUST_ADMIN' ? 0 : 1;
      if (aWaiting !== bWaiting) return aWaiting - bWaiting;
      const ta = a.submittedAt ? new Date(a.submittedAt).getTime() : 0;
      const tb = b.submittedAt ? new Date(b.submittedAt).getTime() : 0;
      return tb - ta;
    })
    .slice(0, 8);

  const pendingApplications: PendingApplicationRow[] = sortedPendingApps.map(
    (app) => {
      const report = reportByAppId.get(app.id);
      return {
        id: app.id,
        shortCode: formatShortAppCode(app.id),
        borrowerName: app.borrowerName
          ? formatCleanPersonName(app.borrowerName)
          : `Người vay #${app.id.slice(-4).toUpperCase()}`,
        fhsScore: typeof report?.score === 'number' ? report.score : null,
        amountVnd: app.amountVnd,
        purposeOrPackage:
          cleanDisplayText(app.packageName) ||
          `Kỳ hạn ${app.termMonths} tháng`,
        organizationName:
          cleanDisplayText(app.organizationName) ||
          orgNameMap.get(app.organizationId) ||
          'Tổ chức cho vay',
        submittedAt: app.submittedAt,
        status: app.status,
        termMonths: app.termMonths,
      };
    },
  );

  const disbursedVnd = applications
    .filter((a) => a.status === 'DISBURSED')
    .reduce((sum, a) => sum + a.amountVnd, 0);
  const requestedActiveVnd = applications
    .filter((a) => !DECLINED_STATUSES.has(a.status))
    .reduce((sum, a) => sum + a.amountVnd, 0);

  const fhs = buildFhsSummary(validReports);
  const statusSlices = buildStatusSlices(applications);
  const recentActivities = buildRecentActivities(inboxItems, orgs);

  const apiOnline = healthRes.ok && healthRes.data.status === 'ok';
  const dbMode = healthRes.ok ? healthRes.data.mode : null;

  const services: SystemServiceItem[] = [
    {
      id: 'backend-api',
      name: 'Backend API',
      description: 'Xử lý nghiệp vụ và thẩm định v0.2',
      status: apiOnline ? 'ONLINE' : 'OFFLINE',
      statusLabel: apiOnline ? 'Online' : 'Offline',
      latencyMs: apiOnline ? healthLatencyMs : null,
      checkedAt,
    },
    {
      id: 'database',
      name: 'PostgreSQL',
      description: 'Cơ sở dữ liệu chính',
      status: !apiOnline
        ? 'OFFLINE'
        : dbMode === 'postgres'
          ? 'ONLINE'
          : 'UNKNOWN',
      statusLabel: !apiOnline
        ? 'Offline'
        : dbMode === 'postgres'
          ? 'Online'
          : 'Chế độ Fixture',
      latencyMs: apiOnline && dbMode === 'postgres' ? healthLatencyMs : null,
      checkedAt,
    },
    {
      id: 'auth-service',
      name: 'Authentication Service',
      description: 'Xác thực phiên & phân quyền RBAC',
      status: apiOnline && session ? 'ONLINE' : 'DEGRADED',
      statusLabel: apiOnline && session ? 'Online' : 'Degraded',
      latencyMs: apiOnline ? healthLatencyMs : null,
      checkedAt,
    },
    {
      id: 'notification-service',
      name: 'Notification Service',
      description: 'Hộp thư sự kiện & thông báo hệ thống',
      status: inboxRes.ok ? 'ONLINE' : apiOnline ? 'DEGRADED' : 'OFFLINE',
      statusLabel: inboxRes.ok
        ? 'Online'
        : apiOnline
          ? 'Degraded'
          : 'Offline',
      latencyMs: null,
      checkedAt,
    },
    {
      id: 'fhs-service',
      name: 'FHS Scoring Service',
      description: 'Đánh giá sức khỏe tài chính (thang 0–100)',
      status: anyReportOk
        ? 'ONLINE'
        : appsToInspect.length === 0
          ? 'UNKNOWN'
          : 'DEGRADED',
      statusLabel: anyReportOk
        ? 'Online'
        : appsToInspect.length === 0
          ? 'Chưa có mẫu kiểm'
          : 'Degraded',
      latencyMs: null,
      checkedAt,
    },
    {
      id: 'stellar-rpc',
      name: 'Stellar RPC',
      description: 'Kết nối mạng Stellar · Soroban Testnet',
      status: 'NOT_CONFIGURED',
      statusLabel: 'Chưa cấu hình',
      latencyMs: null,
      checkedAt,
    },
  ];

  const missingBackendCapabilities = [
    'GET /api/v2/admin/users hoặc /api/v2/admin/stats (tổng người dùng & tăng trưởng theo kỳ)',
    'GET /api/v2/admin/analytics/applications (chuỗi thời gian toàn bộ hồ sơ mọi trạng thái theo 7/30/90 ngày)',
    'GET /api/v2/admin/capital-overview (tổng hạn mức tổ chức, vốn giữ chỗ Capital Reservation & giải ngân)',
    'GET /api/v2/admin/blockchain/status (trạng thái Stellar/Soroban RPC, Smart Contract, Attestations)',
  ];

  return {
    authMode,
    fetchedAt: checkedAt,
    unreadInboxCount: inboxItems.filter((i) => !i.readAt).length,
    kpis: {
      totalUsers: authMode === 'fixture' ? 10 : null,
      totalUsersNote:
        authMode === 'fixture'
          ? 'Tài khoản mẫu cục bộ (Fixture)'
          : 'Chờ API thống kê người dùng',
      totalApplications: applications.length,
      applicationsInRange: applications.length,
      pendingAdminReviewCount: pendingAdminApps.length,
      totalOrganizations: orgs.length,
      activeOrganizations: activeOrgsCount,
      pendingOrganizations: pendingOrgsCount,
      draftOrganizations: draftOrgsCount,
    },
    activitySeriesByRange,
    statusSlices,
    totalApplicationsForStatus: applications.length,
    fhs,
    capital: {
      apiSupported: false,
      totalLimitVnd: null,
      reservedVnd: null,
      disbursedVnd,
      requestedActiveVnd,
      availableVnd: null,
      utilizationPct: null,
      note: 'Hạn mức tổng & giữ chỗ vốn sẽ tự động đồng bộ khi Backend hoàn tất API Capital Reservation.',
    },
    blockchain: {
      network: 'Stellar · Soroban Testnet',
      status: 'PENDING_INTEGRATION',
      statusLabel: 'Chưa kết nối · Chờ tích hợp',
      totalTransactions: null,
      successRatePct: null,
      activeContracts: null,
      attestations: null,
      capitalReservations: null,
      pendingTransactions: null,
      failedTransactions: null,
      lastSyncedAt: null,
      note: 'Endpoint giám sát Soroban RPC chưa được bật trên v0.2 API. Trạng thái sẽ tự động chuyển sang Online khi xác minh kết nối thực tế.',
    },
    pendingApplications,
    recentActivities,
    services,
    missingBackendCapabilities,
  };
}
