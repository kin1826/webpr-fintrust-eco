import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bell,
  Building2,
  ChevronRight,
  ExternalLink,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { Button } from '../../../components/Button';
import { Badge, RoleBadge } from '../../../components/StatusBadge';
import { useSession } from '../../../context/SessionContext';
import { useToast } from '../../../context/ToastContext';
import { formatCleanPersonName } from '../../../utils/displayText';
import { formatDateTime, labelRole } from '../../../utils/format';
import '../../../styles/admin-dashboard.css';

interface LenderNavEntry {
  key: string;
  label: string;
  to: string;
  end?: boolean;
  icon: ReactNode;
  badgeCount?: number;
}

export interface LenderControlShellProps {
  breadcrumbLabel: string;
  title: string;
  subtitle: string;
  headerRight?: ReactNode;
  unreadCount?: number;
  children: ReactNode;
}

export function LenderControlShell({
  breadcrumbLabel,
  title,
  subtitle,
  headerRight,
  unreadCount = 0,
  children,
}: LenderControlShellProps) {
  const { session, expiresAt, signOut } = useSession();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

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

  const isStaff = session?.role === 'LENDER_STAFF';
  const roleLabel = session ? labelRole(session.role) : 'Tổ chức cho vay';
  const displayName = session
    ? formatCleanPersonName(session.displayName)
    : 'Thành viên tổ chức';
  const initials = displayName.slice(0, 1).toUpperCase();

  const navGroups: Array<{ title: string; items: LenderNavEntry[] }> = [
    {
      title: 'Tổng quan',
      items: [
        {
          key: 'overview',
          label: 'Bảng điều hành',
          to: '/lender',
          end: true,
          icon: <LayoutDashboard size={17} aria-hidden="true" />,
        },
      ],
    },
    ...(!isStaff
      ? [
          {
            title: 'Quản trị tổ chức',
            items: [
              {
                key: 'organization',
                label: 'Tổ chức & Xác minh',
                to: '/lender/organization',
                icon: <Building2 size={17} aria-hidden="true" />,
              },
              {
                key: 'staff',
                label: 'Nhân sự',
                to: '/lender/staff',
                icon: <Users size={17} aria-hidden="true" />,
              },
              {
                key: 'packages',
                label: 'Gói vay',
                to: '/lender/packages',
                icon: <Package size={17} aria-hidden="true" />,
              },
            ],
          },
        ]
      : []),
    {
      title: 'Nghiệp vụ cho vay',
      items: [
        {
          key: 'applications',
          label: 'Hồ sơ vay',
          to: '/lender/applications',
          icon: <FileText size={17} aria-hidden="true" />,
        },
        {
          key: 'activity',
          label: 'Khoản vay & Thông báo',
          to: '/lender/activity',
          badgeCount: unreadCount,
          icon: <Activity size={17} aria-hidden="true" />,
        },
      ],
    },
  ];

  const renderNavGroups = () => (
    <nav className="ft-acc-nav-scroll" aria-label="Menu Cổng Tổ chức cho vay">
      {navGroups.map((group) => (
        <div key={group.title} className="ft-acc-nav-group">
          <div className="ft-acc-nav-heading">{group.title}</div>
          {group.items.map((item) => (
            <NavLink
              key={item.key}
              to={item.to}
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
          ))}
        </div>
      ))}

      <div className="ft-acc-nav-group" style={{ marginTop: 8 }}>
        <div className="ft-acc-nav-heading">Khác</div>
        <Link to="/" className="ft-acc-nav-item">
          <ExternalLink size={16} aria-hidden="true" />
          <span>Về trang công khai</span>
        </Link>
      </div>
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
            {roleLabel}
          </div>
        </div>
        <ChevronRight size={15} color="#94A3B8" aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <div className="ft-acc-root" aria-label="Không gian Tổ chức cho vay">
      <a className="skip-link" href="#lender-control-main">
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
            aria-label="Menu điều hướng Cổng Tổ chức"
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

      <div className="ft-acc-top-zone">
        <aside className="ft-acc-sidebar" aria-label="Thanh điều hướng Tổ chức">
          <Link to="/" className="ft-acc-brand">
            <span className="ft-acc-brand-mark" aria-hidden="true">
              F
            </span>
            <div>
              <div className="ft-acc-brand-title">FinTrust Portal</div>
              <div className="ft-acc-brand-sub">Tổ chức cho vay</div>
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
                aria-label="Mở menu Tổ chức"
                onClick={() => setDrawerOpen(true)}
              >
                <Menu size={17} aria-hidden="true" />
                <span>Menu</span>
              </button>

              <nav aria-label="Breadcrumb">
                <ol className="ft-acc-breadcrumb">
                  <li>
                    <Link to="/lender">Cổng Tổ chức</Link>
                  </li>
                  <li aria-hidden="true">/</li>
                  <li className="ft-acc-breadcrumb-current">
                    {breadcrumbLabel}
                  </li>
                </ol>
              </nav>
            </div>

            <div className="ft-acc-topbar-actions">
              <Link
                to="/lender/activity"
                className="ft-acc-icon-btn"
                aria-label={
                  unreadCount > 0
                    ? `Thông báo (${unreadCount} chưa đọc)`
                    : 'Thông báo tổ chức'
                }
              >
                <Bell size={16} aria-hidden="true" />
                {unreadCount > 0 && <span className="ft-acc-unread-dot" />}
              </Link>

              <button
                type="button"
                className="ft-acc-user-trigger"
                onClick={() => setProfileOpen(true)}
                aria-label="Mở thông tin phiên và bảo mật tài khoản"
              >
                <span>{displayName}</span>
                <span className="ft-acc-role-chip">{roleLabel}</span>
              </button>

              <Button variant="outline" size="sm" onClick={handleSignOut}>
                <LogOut size={15} aria-hidden="true" />
                Đăng xuất
              </Button>
            </div>
          </header>

          <main id="lender-control-main" className="ft-acc-top-content">
            <div className="ft-acc-page-header ft-acc-enter">
              <div className="ft-acc-title-wrap">
                <span className="ft-acc-title-pill" aria-hidden="true" />
                <div>
                  <h1 className="ft-acc-title">{title}</h1>
                  <p className="ft-acc-subtitle">{subtitle}</p>
                </div>
              </div>

              {headerRight && (
                <div className="ft-acc-header-controls">{headerRight}</div>
              )}
            </div>

            {session && !session.emailVerified && (
              <div className="ft-acc-security-strip" role="status">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={15} aria-hidden="true" />
                  Tài khoản chưa bật xác minh email OTP. Xem chi tiết phiên trong Hồ sơ tài khoản.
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

            {children}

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

              <div>© 2026 FinTrust. All rights reserved. · Cổng Tổ chức cho vay</div>

              <span className="ft-acc-status-pill is-online">
                <span className="ft-acc-dot is-pulse" />
                {roleLabel}
              </span>
            </footer>
          </main>
        </div>
      </div>

      {/* Lender Profile & Security Modal */}
      {profileOpen && session && (
        <div
          className="ft-acc-modal-backdrop"
          role="presentation"
          onClick={() => setProfileOpen(false)}
        >
          <div
            className="ft-acc-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lender-profile-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <ShieldCheck size={20} color="#047857" aria-hidden="true" />
                <h2
                  id="lender-profile-modal-title"
                  style={{ margin: 0, fontSize: '1.0625rem' }}
                >
                  Thông tin phiên &amp; Phân quyền Tổ chức
                </h2>
              </div>
              <button
                type="button"
                className="ft-acc-icon-btn"
                aria-label="Đóng hộp thoại thông tin phiên"
                onClick={() => setProfileOpen(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: '0.875rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <span style={{ color: '#64748B' }}>Tài khoản hiển thị</span>
                <strong>{displayName}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <span style={{ color: '#64748B' }}>Vai trò</span>
                <RoleBadge role={session.role} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <span style={{ color: '#64748B' }}>Mã tổ chức</span>
                <code style={{ fontSize: '0.78rem' }}>
                  {session.organizationId ?? '—'}
                </code>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <span style={{ color: '#64748B' }}>Mã định danh (UUID)</span>
                <code style={{ fontSize: '0.78rem' }}>{session.userId}</code>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <span style={{ color: '#64748B' }}>Xác minh email / OTP</span>
                <Badge tone={session.emailVerified ? 'success' : 'warning'}>
                  {session.emailVerified
                    ? 'Email đã xác minh'
                    : 'Chưa bật OTP xác minh email'}
                </Badge>
              </div>
              {expiresAt && (
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: '#64748B' }}>Thời hạn phiên</span>
                  <strong className="tabular-nums">
                    {formatDateTime(expiresAt)}
                  </strong>
                </div>
              )}
              {!isStaff && (
                <Link
                  className="ft-btn ft-btn-outline ft-btn-sm"
                  to="/lender/organization#org-brand-profile-heading"
                  onClick={() => setProfileOpen(false)}
                >
                  Chỉnh sửa hồ sơ thương hiệu
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
