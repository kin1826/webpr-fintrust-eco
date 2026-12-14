import { usePageScroll, usePageSnapshot } from '../../../hooks/usePageSnapshot';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  FileText,
  Landmark,
  RefreshCw,
  Users,
} from 'lucide-react';
import { ErrorState } from '../../../components/StateBlocks';
import { useSession } from '../../../context/SessionContext';
import {
  fetchAdminDashboardData,
  type AdminDashboardData,
  type AdminDateRangeKey,
} from '../../../services/adminDashboardAdapter';
import {
  createV2LendingDashboardClient,
  getDefaultDashboardDateRange,
} from '../../../services/v2LendingDashboardClient';
import type { V2AdminRevenueSummary } from '../../../types/v2LendingDashboard';
import { daysForAdminRangeKey } from '../../../utils/adminRevenue';
import {
  ApplicationStatusChart,
  CapitalOverviewCard,
  FTSDistributionChart,
  LoanActivityChart,
} from './AdminCharts';
import { AdminControlShell } from './AdminControlShell';
import { FinTrustRevenueCard } from './FinTrustRevenueCard';
import {
  BlockchainMonitorCard,
  PendingApplicationsTable,
  RecentActivityTimeline,
  SystemHealthMonitorCard,
} from './AdminOperationalSections';

function useCountUp(target: number | null, durationMs = 450): number | null {
  const [value, setValue] = useState<number | null>(target);

  useEffect(() => {
    if (target === null) {
      setValue(null);
      return;
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || target === 0) {
      setValue(target);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(target * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return value;
}

export function AdminControlCenter() {
  const { session, authMode } = useSession();
  const [range, setRange] = usePageSnapshot<AdminDateRangeKey>('admin-range', '30d');
  const [data, setData] = usePageSnapshot<AdminDashboardData | null>('admin-dashboard', null);

  const [error, setError] = useState<string | null>(null);
  usePageScroll('admin-dashboard', Boolean(data));

  const [revenue, setRevenue] = usePageSnapshot<V2AdminRevenueSummary | null>('admin-revenue:'+range, null);
  const [revenueSource, setRevenueSource] = usePageSnapshot<'api' | 'fixture' | null>('admin-revenue-source:'+range,
    null,
  );
  const [revenueRange, setRevenueRange] = useState<{
    from: string;
    to: string;
  } | null>(null);
  const [revenueLoading, setRevenueLoading] = useState(true);
  const [revenueError, setRevenueError] = useState<string | null>(null);

  const loadRevenue = useCallback(async () => {
    setRevenueLoading(true);
    setRevenueError(null);
    const queryRange = getDefaultDashboardDateRange(daysForAdminRangeKey(range));
    setRevenueRange(queryRange);
    try {
      const client = createV2LendingDashboardClient(authMode);
      const res = await client.getAdminDashboard(queryRange);
      if (!res.ok) {
        if (['UNAUTHENTICATED', 'FORBIDDEN'].includes(res.error.code)) {
          setRevenue(null);
          setRevenueSource(null);
        }
        setRevenueError(res.error.message);
        return;
      }
      setRevenueSource(res.data.source);
      setRevenueRange(res.data.range);
      if (!res.data.revenue) {
        setRevenue(null);
        setRevenueError(
          'API Tổng quan Admin chưa trả về trường doanh thu (revenue) cho kỳ lọc hiện tại.',
        );
        return;
      }
      setRevenue(res.data.revenue);
    } catch {
      setRevenueError('Không thể kết nối máy chủ để tải doanh thu FinTrust.');
    } finally {
      setRevenueLoading(false);
    }
  }, [authMode, range, setRevenue, setRevenueSource]);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const result = await fetchAdminDashboardData(authMode, session);
      setData(result);
    } catch {
      setError('Không thể tải dữ liệu tổng quan Quản trị FinTrust.');
    }
  }, [authMode, session, setData]);

  useEffect(() => {
    void loadDashboard();
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadDashboard();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [loadDashboard]);

  useEffect(() => {
    void loadRevenue();
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadRevenue();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [loadRevenue]);

  const animatedUsers = useCountUp(data?.kpis.totalUsers ?? null);
  const animatedApps = useCountUp(data?.kpis.totalApplications ?? null);
  const animatedPending = useCountUp(data?.kpis.pendingAdminReviewCount ?? null);
  const animatedOrgs = useCountUp(data?.kpis.totalOrganizations ?? null);

  const apiService = data?.services.find((s) => s.id === 'backend-api');
  const overallOnline = apiService?.status === 'ONLINE';

  const headerControls = (
    <>
      {authMode === 'fixture' && (
        <span className="ft-acc-mode-pill">Dữ liệu mẫu cục bộ (Fixture)</span>
      )}

      <div
        className="ft-acc-date-filter"
        role="group"
        aria-label="Bộ lọc khoảng thời gian"
      >
        {(
          [
            ['7d', '7 ngày qua'],
            ['30d', '30 ngày qua'],
            ['90d', '90 ngày qua'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`ft-acc-date-btn ${range === key ? 'is-active' : ''}`}
            aria-pressed={range === key}
            onClick={() => setRange(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <button
        type="button"
        className="ft-acc-icon-btn"
        onClick={() => {
          void loadDashboard();
          void loadRevenue();
        }}
        aria-label="Làm mới dữ liệu tổng quan"
        title="Làm mới dữ liệu"
      >
        <RefreshCw size={15} aria-hidden="true" />
      </button>
    </>
  );

  return (
    <AdminControlShell
      breadcrumbLabel="Tổng quan"
      title="Tổng quan nền tảng"
      subtitle="Giám sát hoạt động, hồ sơ vay và vận hành toàn bộ hệ thống FinTrust."
      headerRight={headerControls}
      unreadCount={data?.unreadInboxCount ?? 0}
      overallOnline={Boolean(overallOnline)}
    >
      {error && data && <ErrorState description={error} onRetry={() => void loadDashboard()} />}
      {error && !data ? (
        <ErrorState description={error} onRetry={() => void loadDashboard()} />
      ) : !data ? (
        <>
          <FinTrustRevenueCard
            revenue={revenue}
            loading={revenueLoading && !revenue}
            error={revenueError}
            source={revenueSource}
            rangeKey={range}
            dateRange={revenueRange}
            onRetry={() => void loadRevenue()}
          />
          <div className="ft-acc-kpi-grid" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="ft-acc-skeleton" style={{ height: 112 }} />
            ))}
          </div>
          <div className="ft-acc-analytics-row-1" aria-busy="true">
            <div className="ft-acc-skeleton" style={{ height: 280 }} />
            <div className="ft-acc-skeleton" style={{ height: 280 }} />
          </div>
          <div className="ft-acc-analytics-row-2" aria-busy="true">
            <div className="ft-acc-skeleton" style={{ height: 240 }} />
            <div className="ft-acc-skeleton" style={{ height: 240 }} />
          </div>
          <div className="ft-acc-skeleton" style={{ height: 150 }} />
          <div className="ft-acc-skeleton" style={{ height: 220 }} />
        </>
      ) : (
        <>
          {/* FinTrust Revenue Card — Top of Admin Overview */}
          <FinTrustRevenueCard
            revenue={revenue}
            loading={revenueLoading && !revenue}
            error={revenueError}
            source={revenueSource}
            rangeKey={range}
            dateRange={revenueRange}
            onRetry={() => void loadRevenue()}
          />

          {/* 4 KPI Overview Cards */}
          <div className="ft-acc-kpi-grid ft-acc-enter">
            <article className="ft-acc-kpi-card">
              <div className="ft-acc-kpi-top">
                <div className="ft-acc-kpi-icon tone-emerald">
                  <Users size={20} aria-hidden="true" />
                </div>
                <div>
                  <div className="ft-acc-kpi-label">Tổng người dùng</div>
                  <div className="ft-acc-kpi-value">
                    {animatedUsers !== null
                      ? animatedUsers.toLocaleString('vi-VN')
                      : '—'}
                  </div>
                </div>
              </div>
              <div className="ft-acc-kpi-foot">{data.kpis.totalUsersNote}</div>
            </article>

            <article className="ft-acc-kpi-card">
              <div className="ft-acc-kpi-top">
                <div className="ft-acc-kpi-icon tone-emerald">
                  <FileText size={20} aria-hidden="true" />
                </div>
                <div>
                  <div className="ft-acc-kpi-label">Tổng hồ sơ vay</div>
                  <div className="ft-acc-kpi-value">
                    {(animatedApps ?? 0).toLocaleString('vi-VN')}
                  </div>
                </div>
              </div>
              <div className="ft-acc-kpi-foot tone-emerald">
                Tất cả trạng thái trong phạm vi quản trị
              </div>
            </article>

            <article
              className={`ft-acc-kpi-card ${data.kpis.pendingAdminReviewCount > 0 ? 'is-warning' : ''}`}
            >
              <div className="ft-acc-kpi-top">
                <div className="ft-acc-kpi-icon tone-amber">
                  <Clock size={20} aria-hidden="true" />
                </div>
                <div>
                  <div className="ft-acc-kpi-label">Hồ sơ chờ xử lý</div>
                  <div className="ft-acc-kpi-value">
                    {(animatedPending ?? 0).toLocaleString('vi-VN')}
                  </div>
                </div>
              </div>
              <div className="ft-acc-kpi-foot tone-amber">
                <Link to="/admin/review-queue">
                  <ArrowRight size={14} aria-hidden="true" />
                  <span>
                    {data.kpis.pendingAdminReviewCount > 0
                      ? 'Cần thẩm định ngay'
                      : 'Không có hồ sơ tồn đọng'}
                  </span>
                </Link>
              </div>
            </article>

            <article className="ft-acc-kpi-card">
              <div className="ft-acc-kpi-top">
                <div className="ft-acc-kpi-icon tone-slate">
                  <Landmark size={20} aria-hidden="true" />
                </div>
                <div>
                  <div className="ft-acc-kpi-label">Tổ chức cho vay</div>
                  <div className="ft-acc-kpi-value">
                    {(animatedOrgs ?? 0).toLocaleString('vi-VN')}
                  </div>
                </div>
              </div>
              <div
                className={`ft-acc-kpi-foot ${data.kpis.pendingOrganizations > 0 ? 'tone-amber' : 'tone-emerald'}`}
              >
                <Link to="/admin/organizations">
                  <ArrowRight size={14} aria-hidden="true" />
                  <span>
                    {data.kpis.pendingOrganizations > 0
                      ? `${data.kpis.pendingOrganizations} tổ chức chờ duyệt`
                      : `${data.kpis.activeOrganizations} tổ chức đang hoạt động`}
                  </span>
                </Link>
              </div>
            </article>
          </div>

          <div className="ft-acc-analytics-row-1">
            <LoanActivityChart
              points={data.activitySeriesByRange[range]}
              range={range}
            />
            <ApplicationStatusChart
              slices={data.statusSlices}
              total={data.totalApplicationsForStatus}
            />
          </div>

          <div className="ft-acc-analytics-row-2">
            <FTSDistributionChart fts={data.fts} />
            <CapitalOverviewCard capital={data.capital} />
          </div>

          <div className="ft-acc-lower-zone">
            <BlockchainMonitorCard blockchain={data.blockchain} />
            <PendingApplicationsTable rows={data.pendingApplications} />

            <div className="ft-acc-bottom-row">
              <RecentActivityTimeline activities={data.recentActivities} />
              <SystemHealthMonitorCard services={data.services} />
            </div>
          </div>
        </>
      )}
    </AdminControlShell>
  );
}
