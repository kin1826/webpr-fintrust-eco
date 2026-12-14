import { AdminDemoPreview } from './AdminDemoPreview';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Blocks,
  Building2,
  ChevronRight,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Shield,
  SearchCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Button } from '../../../components/Button';
import { useSession } from '../../../context/SessionContext';
import { useToast } from '../../../context/ToastContext';
import { formatCleanPersonName } from '../../../utils/displayText';
import { AdminProfileModal } from './AdminOperationalSections';
import '../../../styles/admin-dashboard.css';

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

export interface AdminControlShellProps {
  breadcrumbLabel: string;
  title: string;
  subtitle: string;
  headerRight?: ReactNode;
  unreadCount?: number;
  overallOnline?: boolean;
  children: ReactNode;
}

export function AdminControlShell({
  breadcrumbLabel,
  title,
  subtitle,
  headerRight,
  unreadCount = 0,
  overallOnline,
  children,
}: AdminControlShellProps) {
  const { session, expiresAt, signOut, authMode } = useSession();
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

  const handleAnchorNav = (id: string) => {
    setDrawerOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      navigate(`/admin#${id}`);
    }
  };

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
          to: '/admin/applications',
          icon: <FileText size={17} aria-hidden="true" />,
        },
        {
          key: 'lookups',
          label: 'Tra cứu & Xác minh',
          to: '/admin/lookups',
          icon: <SearchCheck size={17} aria-hidden="true" />,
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
          key: 'fts',
          label: 'Phân tích FTS',
          scrollToId: 'section-fts',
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
                  onClick={() => handleAnchorNav(item.scrollToId!)}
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
                  <li className="ft-acc-breadcrumb-current">
                    {breadcrumbLabel}
                  </li>
                </ol>
              </nav>
            </div>

            <div className="ft-acc-topbar-actions">
              <AdminDemoPreview authMode={authMode} />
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

              <div>© 2026 FinTrust. All rights reserved. · Quản trị nền tảng v0.2</div>

              <span
                className={`ft-acc-status-pill ${overallOnline ? 'is-online' : 'is-neutral'}`}
              >
                <span className={`ft-acc-dot ${overallOnline ? 'is-pulse' : ''}`} />
                {overallOnline
                  ? 'Backend API hoạt động ổn định'
                  : overallOnline === false ? 'Backend API chưa kết nối' : 'Chưa kiểm tra trạng thái hệ thống'}
              </span>
            </footer>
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
