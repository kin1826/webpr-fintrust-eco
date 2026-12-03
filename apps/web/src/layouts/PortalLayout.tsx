import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  ClipboardList,
  ExternalLink,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { useToast } from '../context/ToastContext';
import { DemoDataBadge, RoleBadge } from '../components/StatusBadge';
import { Button } from '../components/Button';
import { DATA_SOURCE_MODE } from '../services/apiClient';

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
  icon: ReactNode;
  badge?: string;
}

export function PortalLayout({
  portalKind,
  breadcrumbs,
  children,
}: {
  portalKind: 'lender' | 'admin';
  breadcrumbs: { label: string; to?: string }[];
  children: ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { session, signOut } = useSession();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const lenderItems: NavItem[] = [
    {
      to: '/lender',
      label: 'Tổng quan',
      end: true,
      icon: <LayoutDashboard size={18} aria-hidden="true" />,
    },
    {
      to: '/lender/organization',
      label: 'Tổ chức & Xác minh',
      icon: <Building2 size={18} aria-hidden="true" />,
    },
    {
      to: '/lender/packages',
      label: 'Gói vay',
      icon: <Package size={18} aria-hidden="true" />,
    },
    {
      to: '/lender/applications',
      label: 'Hồ sơ vay',
      icon: <FileText size={18} aria-hidden="true" />,
    },
    {
      to: '/lender/staff',
      label: 'Nhân sự',
      badge: 'P1',
      icon: <Users size={18} aria-hidden="true" />,
    },
    {
      to: '/lender/activity',
      label: 'Khoản vay & Thông báo',
      badge: 'P1',
      icon: <Activity size={18} aria-hidden="true" />,
    },
  ];

  const adminItems: NavItem[] = [
    {
      to: '/admin',
      label: 'Tổng quan Admin',
      end: true,
      icon: <LayoutDashboard size={18} aria-hidden="true" />,
    },
    {
      to: '/admin/organizations',
      label: 'Quản lý tổ chức',
      icon: <ShieldCheck size={18} aria-hidden="true" />,
    },
    {
      to: '/admin/monitoring',
      label: 'Giám sát & Nhật ký',
      badge: 'P1',
      icon: <ClipboardList size={18} aria-hidden="true" />,
    },
  ];

  const navItems = portalKind === 'admin' ? adminItems : lenderItems;

  const handleSignOut = async () => {
    await signOut();
    pushToast('Đã đăng xuất phiên demo.', 'info');
    navigate('/demo');
  };

  const renderNavLinks = () => (
    <nav
      className="ft-stack-sm"
      aria-label={
        portalKind === 'admin' ? 'Menu Quản trị nền tảng' : 'Menu Cổng Lender'
      }
    >
      {navItems.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            `ft-sidebar-link ${isActive ? 'active' : ''}`
          }
        >
          {item.icon}
          <span style={{ flex: 1 }}>{item.label}</span>
          {item.badge && (
            <span
              style={{
                fontSize: '0.7rem',
                padding: '1px 6px',
                borderRadius: 999,
                backgroundColor: 'rgba(255,255,255,0.16)',
                color: '#e2e8f0',
              }}
            >
              {item.badge}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );

  const renderSidebarFooter = () => (
    <div
      className="ft-stack-sm"
      style={{
        marginTop: 'auto',
        paddingTop: 16,
        borderTop: '1px solid rgba(255,255,255,0.12)',
      }}
    >
      <Link to="/demo" className="ft-sidebar-link">
        <RefreshCw size={17} aria-hidden="true" />
        Đổi phiên demo
      </Link>
      <Link to="/" className="ft-sidebar-link">
        <ExternalLink size={17} aria-hidden="true" />
        Về trang Public
      </Link>
      <button
        type="button"
        onClick={handleSignOut}
        className="ft-sidebar-link"
        style={{
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
          width: '100%',
        }}
      >
        <LogOut size={17} aria-hidden="true" />
        Đăng xuất
      </button>
    </div>
  );

  return (
    <div className="ft-portal-shell">
      <a className="skip-link" href="#portal-main">
        Chuyển đến nội dung chính
      </a>

      <aside className="ft-portal-sidebar">
        <div className="ft-stack-sm">
          <Link to="/" className="ft-brand" style={{ color: '#ffffff' }}>
            <span className="ft-brand-mark" aria-hidden="true">
              F
            </span>
            <span>FinTrust Portal</span>
          </Link>
          <span style={{ fontSize: '0.8125rem', color: '#94a3b8' }}>
            {portalKind === 'admin'
              ? 'Không gian Quản trị nền tảng'
              : 'Không gian Tổ chức cho vay'}
          </span>
        </div>

        {renderNavLinks()}
        {renderSidebarFooter()}
      </aside>

      {drawerOpen && (
        <div
          className="ft-drawer-backdrop"
          onClick={() => setDrawerOpen(false)}
          role="presentation"
        >
          <div
            className="ft-drawer-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Menu điều hướng Portal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ft-row-between">
              <strong style={{ fontSize: '1.0625rem' }}>FinTrust Portal</strong>
              <button
                type="button"
                className="ft-btn ft-btn-ghost ft-btn-sm"
                style={{ color: '#ffffff' }}
                aria-label="Đóng menu"
                onClick={() => setDrawerOpen(false)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {renderNavLinks()}
            {renderSidebarFooter()}
          </div>
        </div>
      )}

      <div className="ft-portal-main">
        <header className="ft-portal-topbar">
          <div className="ft-row" style={{ gap: 12 }}>
            <button
              type="button"
              className="ft-btn ft-btn-outline ft-btn-sm ft-portal-menu-btn"
              aria-label="Mở menu Portal"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={18} aria-hidden="true" />
              <span>Menu</span>
            </button>

            <nav aria-label="Breadcrumb">
              <ol
                className="ft-row"
                style={{
                  listStyle: 'none',
                  margin: 0,
                  padding: 0,
                  fontSize: '0.875rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                {breadcrumbs.map((crumb, index) => (
                  <li key={`${crumb.label}-${index}`} className="ft-row">
                    {index > 0 && <span aria-hidden="true">/</span>}
                    {crumb.to ? (
                      <Link to={crumb.to}>{crumb.label}</Link>
                    ) : (
                      <span
                        style={{
                          fontWeight: 600,
                          color: 'var(--ft-text)',
                        }}
                      >
                        {crumb.label}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </nav>
          </div>

          <div className="ft-row">
            <DemoDataBadge />
            {session && (
              <>
                <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                  {session.displayName}
                </span>
                <RoleBadge role={session.role} />
              </>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/demo')}
            >
              Đổi phiên
            </Button>
          </div>
        </header>

        <div className="ft-portal-content">
          {DATA_SOURCE_MODE === 'PREVIEW_FIXTURE' && (
            <div
              className="ft-alert ft-alert-info"
              style={{ marginBottom: 20 }}
            >
              <span style={{ fontSize: '0.875rem' }}>
                <strong>Chế độ Preview Fixture cục bộ:</strong> Giao diện đang
                hiển thị trên dữ liệu mẫu trong trình duyệt (lưu tạm theo tab)
                trong lúc chờ checkpoint API P0 từ Codex.
              </span>
            </div>
          )}

          <main id="portal-main">{children}</main>
        </div>
      </div>
    </div>
  );
}
