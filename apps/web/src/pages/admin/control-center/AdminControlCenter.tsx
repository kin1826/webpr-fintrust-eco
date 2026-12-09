import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Blocks,
  Building2,
  ChevronRight,
  ClipboardList,
  Clock,
  FileText,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  Shield,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Button } from '../../../components/Button';
import { ErrorState } from '../../../components/StateBlocks';
import { useSession } from '../../../context/SessionContext';
import { useToast } from '../../../context/ToastContext';
import {
  fetchAdminDashboardData,
  type AdminDashboardData,
  type AdminDateRangeKey,
} from '../../../services/adminDashboardAdapter';
import { formatCleanPersonName } from '../../../utils/displayText';
import {
  ApplicationStatusChart,
  CapitalOverviewCard,
  FHSDistributionChart,
  LoanActivityChart,
} from './AdminCharts';
import {
  AdminProfileModal,
  BlockchainMonitorCard,
  PendingApplicationsTable,
  RecentActivityTimeline,
  SystemHealthMonitorCard,
} from './AdminOperationalSections';
import '../../../styles/admin-dashboard.css';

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

interface SidebarNavEntry {
  key: string;
  label: string;
  icon: ReactNode;
  to?: string;
  scrollToId?: string;
  comingSoon?: boolean;
  badgeCount?: number;
  end?: boolean;
}

export function AdminControlCenter() {
  const { session, expiresAt, authMode, signOut } = useSession();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [range, setRange] = useState<AdminDateRangeKey>('30d');
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAdminDashboardData(authMode, session);
      setData(result);
    } catch {
      setError('Không thể tải dữ liệu tổng quan Quản trị FinTrust.');
    } finally {
      setLoading(false);
    }
  }, [authMode, session]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!drawerOpen && !profileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, profileOpen]);

  const handleSignOut = async () => {
    const res = await signOut();
    pushToast(
      res.ok
        ? 'Đã đăng xuất an toàn.'
        : 'Đã xóa phiên cục bộ; không gọi được máy chủ đăng xuất.',
      'info',
    );
    navigate('/login', {
      replace: true,
      state: { notice: 'Bạn đã đăng xuất khỏi FinTrust.' },
    });
  };

  const scrollToSection = (id: string) => {
    setDrawerOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const unreadCount = data?.unreadInboxCount ?? 0;

  const navGroups: Array<{ title: string; items: SidebarNavEntry[] }> = [
    {
      title: 'Tổng quan',
      items: [
        {
          key: 'overview',
          label: 'Bảng điều hành',
          to: '/admin',
          end: true,
          icon: <LayoutDashboard size={17} aria-hidden="true" />,
        },
      ],
    },
    {
      title: 'Quản trị nền tảng',
      items: [
        {
          key: 'review-queue',
          label: 'Hồ sơ & Thẩm định',
          to: '/admin/review-queue',
          icon: <FileText size={17} aria-hidden="true" />,
        },
        {
          key: 'organizations',
          label: 'Quản lý tổ chức',
          to: '/admin/organizations',
          icon: <Building2 size={17} aria-hidden="true" />,
        },
        {
          key: 'users',
          label: 'Quản lý người dùng',
          comingSoon: true,
          icon: <Users size={17} aria-hidden="true" />,
        },
        {
          key: 'inbox',
          label: 'Thông báo',
          to: '/admin/inbox',
          badgeCount: unreadCount,
          icon: <Bell size={17} aria-hidden="true" />,
        },
      ],
    },
    {
      title: 'Tài chính & Blockchain',
      items: [
        {
          key: 'fhs',
          label: 'Phân tích FHS',
          scrollToId: 'section-fhs',
          icon: <BarChart3 size={17} aria-hidden="true" />,
        },
        {
          key: 'capital',
          label: 'Quản lý hạn mức',
          scrollToId: 'section-capital',
          icon: <Wallet size={17} aria-hidden="true" />,
        },
        {
          key: 'blockchain',
          label: 'Blockchain Explorer',
          scrollToId: 'section-blockchain',
          icon: <Blocks size={17} aria-hidden="true" />,
        },
        {
          key: 'policy',
          label: 'Quản lý Policy',
          comingSoon: true,
          icon: <Shield size={17} aria-hidden="true" />,
        },
      ],
    },
    {
      title: 'Hệ thống',
      items: [
        {
          key: 'monitoring',
          label: 'Giám sát hệ thống',
          to: '/admin/monitoring',
          icon: <Activity size={17} aria-hidden="true" />,
        },
        {
          key: 'audit',
          label: 'Nhật ký kiểm toán',
          to: '/admin/monitoring',
          icon: <ClipboardList size={17} aria-hidden="true" />,
        },
        {
          key: 'settings',
          label: 'Cài đặt',
          comingSoon: true,
          icon: <Settings size={17} aria-hidden="true" />,
        },
      ],
    },
  ];

  const displayName = session
    ? formatCleanPersonName(session.displayName)
    : 'FinTrust Admin';
  const initials = displayName.slice(0, 1).toUpperCase();

  const animatedUsers = useCountUp(data?.kpis.totalUsers ?? null);
  const animatedApps = useCountUp(data?.kpis.totalApplications ?? null);
  const animatedPending = useCountUp(data?.kpis.pendingAdminReviewCount ?? null);
  const animatedOrgs = useCountUp(data?.kpis.totalOrganizations ?? null);

  const renderNavGroups = () => (
    <nav className="ft-acc-nav-scroll" aria-label="Menu Quản trị nền tảng">
      {navGroups.map((group) => (
        <div key={group.title} className="ft-acc-nav-group">
          <div className="ft-acc-nav-heading">{group.title}</div>
          {group.items.map((item) => {
            if (item.comingSoon) {
              return (
                <button
                  key={item.key}
                  type="button"
                  disabled
                  className="ft-acc-nav-item is-disabled"
                  title="Tính năng sẽ mở ở phiên bản tiếp theo"
                >
                  {item.icon}
                  <span>{item.label}</span>
                  <span className="ft-acc-nav-soon">Sắp ra mắt</span>
                </button>
              );
            }
            if (item.scrollToId) {
              return (
                <button
                  key={item.key}
                  type="button"
                  className="ft-acc-nav-item"
                  onClick={() => scrollToSection(item.scrollToId!)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            }
            return (
              <NavLink
                key={item.key}
                to={item.to!}
                end={item.end}
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) =>
                  `ft-acc-nav-item ${isActive ? 'is-active' : ''}`
                }
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badgeCount && item.badgeCount > 0 ? (
                  <span className="ft-acc-nav-badge">{item.badgeCount}</span>
                ) : null}
              </NavLink>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const renderProfileTrigger = () => (
    <div className="ft-acc-sidebar-profile">
      <button
        type="button"
        className="ft-acc-profile-btn"
        onClick={() => {
          setDrawerOpen(false);
          setProfileOpen(true);
        }}
      >
        <span className="ft-acc-avatar" aria-hidden="true">
          {initials}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: '0.84375rem',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {displayName}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94A3B8' }}>
            Quản trị nền tảng
          </div>
        </div>
        <ChevronRight size={15} color="#94A3B8" aria-hidden="true" />
      </button>
    </div>
  );

  const apiService = data?.services.find((s) => s.id === 'backend-api');
  const overallOnline = apiService?.status === 'ONLINE';

  return (
    <div className="ft-acc-root" aria-label="Bảng điều hành Quản trị nền tảng">
      <a className="skip-link" href="#admin-control-main">
        Chuyển đến nội dung chính
      </a>

      {/* Mobile / Tablet Slide-over Drawer */}
      {drawerOpen && (
        <div
          className="ft-drawer-backdrop"
          role="presentation"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="ft-drawer-panel"
            style={{ background: '#142638' }}
            role="dialog"
            aria-modal="true"
            aria-label="Menu điều hướng Quản trị"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingBottom: 12,
                borderBottom: '1px solid rgba(255,255,255,0.1)',
              }}
            >
              <strong style={{ color: '#FFFFFF' }}>FinTrust Portal</strong>
              <button
                type="button"
                className="ft-btn ft-btn-ghost ft-btn-sm"
                style={{ color: '#FFFFFF' }}
                aria-label="Đóng menu"
                onClick={() => setDrawerOpen(false)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {renderNavGroups()}
            {renderProfileTrigger()}
          </div>
        </div>
      )}

      {/* TOP ZONE: 100vh Non-Sticky Sidebar + Primary Analytics */}
      <div className="ft-acc-top-zone">
        <aside className="ft-acc-sidebar" aria-label="Thanh điều hướng Quản trị">
          <Link to="/" className="ft-acc-brand">
            <span className="ft-acc-brand-mark" aria-hidden="true">
              F
            </span>
            <div>
              <div className="ft-acc-brand-title">FinTrust Portal</div>
              <div className="ft-acc-brand-sub">Quản trị nền tảng</div>
            </div>
          </Link>

          {renderNavGroups()}
          {renderProfileTrigger()}
        </aside>

        <div className="ft-acc-top-main">
          <header className="ft-acc-topbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button
                type="button"
                className="ft-btn ft-btn-outline ft-btn-sm ft-acc-menu-btn"
                aria-label="Mở menu Quản trị"
                onClick={() => setDrawerOpen(true)}
              >
                <Menu size={17} aria-hidden="true" />
                <span>Menu</span>
              </button>

              <nav aria-label="Breadcrumb">
                <ol className="ft-acc-breadcrumb">
                  <li>
                    <Link to="/admin">Quản trị FinTrust</Link>
                  </li>
                  <li aria-hidden="true">/</li>
                  <li className="ft-acc-breadcrumb-current">Tổng quan</li>
                </ol>
              </nav>
            </div>

            <div className="ft-acc-topbar-actions">
              <Link
                to="/admin/inbox"
                className="ft-acc-icon-btn"
                aria-label={
                  unreadCount > 0
                    ? `Hộp thư thông báo (${unreadCount} chưa đọc)`
                    : 'Hộp thư thông báo'
                }
              >
                <Bell size={16} aria-hidden="true" />
                {unreadCount > 0 && <span className="ft-acc-unread-dot" />}
              </Link>

              <button
                type="button"
                className="ft-acc-user-trigger"
                onClick={() => setProfileOpen(true)}
                aria-label="Mở thông tin tài khoản và bảo mật Quản trị"
              >
                <span>{displayName}</span>
                <span className="ft-acc-role-chip">Quản trị FinTrust</span>
              </button>

              <Button variant="outline" size="sm" onClick={handleSignOut}>
                <LogOut size={15} aria-hidden="true" />
                Đăng xuất
              </Button>
            </div>
          </header>

          <main id="admin-control-main" className="ft-acc-top-content">
            {/* Page Title + Date Range Filter */}
            <div className="ft-acc-page-header ft-acc-enter">
              <div className="ft-acc-title-wrap">
                <span className="ft-acc-title-pill" aria-hidden="true" />
                <div>
                  <h1 className="ft-acc-title">Tổng quan nền tảng</h1>
                  <p className="ft-acc-subtitle">
                    Giám sát hoạt động, hồ sơ vay và vận hành toàn bộ hệ thống FinTrust.
                  </p>
                </div>
              </div>

              <div className="ft-acc-header-controls">
                {authMode === 'fixture' && (
                  <span className="ft-acc-mode-pill">
                    Dữ liệu mẫu cục bộ (Fixture)
                  </span>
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
                  onClick={() => void loadDashboard()}
                  aria-label="Làm mới dữ liệu tổng quan"
                  title="Làm mới dữ liệu"
                >
                  <RefreshCw size={15} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Compact Security Notice if Admin email OTP is unverified */}
            {session && !session.emailVerified && (
              <div className="ft-acc-security-strip" role="status">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={15} aria-hidden="true" />
                  Tài khoản Quản trị chưa bật xác minh email OTP. Xem chi tiết phiên trong Hồ sơ tài khoản.
                </span>
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#92400E',
                    fontWeight: 700,
                    cursor: 'pointer',
                    textDecoration: 'underline',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Xem phiên
                </button>
              </div>
            )}

            {error ? (
              <ErrorState description={error} onRetry={() => void loadDashboard()} />
            ) : loading || !data ? (
              <>
                <div className="ft-acc-kpi-grid" aria-busy="true">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="ft-acc-skeleton"
                      style={{ height: 112 }}
                    />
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
              </>
            ) : (
              <>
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
                    <div className="ft-acc-kpi-foot">
                      {data.kpis.totalUsersNote}
                    </div>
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
                      Hàng đợi thẩm định hiện hành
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

                {/* Row 2: Loan Activity + Application Status Donut */}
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

                {/* Row 3: FHS Distribution (0–100 scale) + Capital Overview */}
                <div className="ft-acc-analytics-row-2">
                  <FHSDistributionChart fhs={data.fhs} />
                  <CapitalOverviewCard capital={data.capital} />
                </div>
              </>
            )}

            {/* LOWER SECTIONS: Same Right-Column Width as Upper Analytics */}
            <div className="ft-acc-lower-zone">
              {loading || !data ? (
                <>
                  <div className="ft-acc-skeleton" style={{ height: 150 }} />
                  <div className="ft-acc-skeleton" style={{ height: 220 }} />
                  <div className="ft-acc-bottom-row">
                    <div className="ft-acc-skeleton" style={{ height: 240 }} />
                    <div className="ft-acc-skeleton" style={{ height: 240 }} />
                  </div>
                </>
              ) : (
                <>
                  <BlockchainMonitorCard blockchain={data.blockchain} />
                  <PendingApplicationsTable rows={data.pendingApplications} />

                  <div className="ft-acc-bottom-row">
                    <RecentActivityTimeline activities={data.recentActivities} />
                    <SystemHealthMonitorCard services={data.services} />
                  </div>
                </>
              )}

              <footer className="ft-acc-footer">
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <span
                    className="ft-acc-brand-mark"
                    style={{ width: 24, height: 24, fontSize: '0.75rem', borderRadius: 6 }}
                    aria-hidden="true"
                  >
                    F
                  </span>
                  <strong style={{ color: '#0F172A' }}>FinTrust Portal</strong>
                </div>

                <div>© 2026 FinTrust. All rights reserved. · Quản trị nền tảng v0.2</div>

                <span
                  className={`ft-acc-status-pill ${overallOnline ? 'is-online' : 'is-neutral'}`}
                >
                  <span className={`ft-acc-dot ${overallOnline ? 'is-pulse' : ''}`} />
                  {overallOnline
                    ? 'Backend API hoạt động ổn định'
                    : 'Đang kiểm tra trạng thái hệ thống'}
                </span>
              </footer>
            </div>
          </main>
        </div>
      </div>

      <AdminProfileModal
        open={profileOpen}
        session={session}
        expiresAt={expiresAt}
        onClose={() => setProfileOpen(false)}
      />
    </div>
  );
}
