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
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { useToast } from '../context/ToastContext';
import { Button } from '../components/Button';
import {
  EditorialBackdrop,
  resetEditorialPointer,
  trackEditorialPointer,
} from '../components/EditorialBackdrop';
import { RoleBadge } from '../components/StatusBadge';
import { formatCleanPersonName } from '../utils/displayText';

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
  icon: ReactNode;
}

export function PortalLayout({
  portalKind,
  breadcrumbs,
  children,
}: {
  portalKind: 'lender' | 'admin' | 'borrower';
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

  const isStaff = session?.role === 'LENDER_STAFF';

  const lenderItems: NavItem[] = [
    {
      to: '/lender',
      label: 'Tổng quan',
      end: true,
      icon: <LayoutDashboard size={18} aria-hidden="true" />,
    },
    ...(!isStaff
      ? [
          {
            to: '/lender/organization',
            label: 'Tổ chức & Xác minh',
            icon: <Building2 size={18} aria-hidden="true" />,
          },
          {
            to: '/lender/staff',
            label: 'Nhân sự',
            icon: <Users size={18} aria-hidden="true" />,
          },
          {
            to: '/lender/packages',
            label: 'Gói vay',
            icon: <Package size={18} aria-hidden="true" />,
          },
        ]
      : []),
    {
      to: '/lender/applications',
      label: 'Hồ sơ vay',
      icon: <FileText size={18} aria-hidden="true" />,
    },
    {
      to: '/lender/activity',
      label: 'Khoản vay & Thông báo',
      icon: <Activity size={18} aria-hidden="true" />,
    },
  ];

  const adminItems: NavItem[] = [
    {
      to: '/admin',
      label: 'Tổng quan Quản trị',
      end: true,
      icon: <LayoutDashboard size={18} aria-hidden="true" />,
    },
    {
      to: '/admin/review-queue',
      label: 'Hàng đợi hồ sơ',
      icon: <FileText size={18} aria-hidden="true" />,
    },
    {
      to: '/admin/inbox',
      label: 'Thông báo',
      icon: <Activity size={18} aria-hidden="true" />,
    },
    {
      to: '/admin/organizations',
      label: 'Quản lý tổ chức',
      icon: <ShieldCheck size={18} aria-hidden="true" />,
    },
    {
      to: '/admin/monitoring',
      label: 'Giám sát & Nhật ký',
      icon: <ClipboardList size={18} aria-hidden="true" />,
    },
  ];

  const borrowerItems: NavItem[] = [
    {
      to: '/account',
      label: 'Tài khoản Người vay',
      end: true,
      icon: <Smartphone size={18} aria-hidden="true" />,
    },
    {
      to: '/account/applications',
      label: 'Hồ sơ vay của tôi',
      icon: <FileText size={18} aria-hidden="true" />,
    },
  ];

  const navItems =
    portalKind === 'admin'
      ? adminItems
      : portalKind === 'borrower'
        ? borrowerItems
        : lenderItems;

  const handleSignOut = async () => {
    const res = await signOut();
    if (res.ok) {
      pushToast('Đã đăng xuất an toàn.', 'info');
    } else {
      pushToast(
        'Đã xóa phiên cục bộ; không gọi được máy chủ đăng xuất.',
        'info',
      );
    }
    navigate('/login', {
      replace: true,
      state: { notice: 'Bạn đã đăng xuất khỏi FinTrust.' },
    });
  };

  const renderNavLinks = () => (
    <nav
      className="ft-stack-sm"
      aria-label={
        portalKind === 'admin'
          ? 'Menu Quản trị nền tảng'
          : portalKind === 'borrower'
            ? 'Menu Tài khoản Người vay'
            : 'Menu Cổng Tổ chức'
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
      <Link to="/" className="ft-sidebar-link">
        <ExternalLink size={17} aria-hidden="true" />
        Về trang công khai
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
    <div
      className="ft-portal-shell ft-portal-shell--editorial"
      onPointerMove={trackEditorialPointer}
      onPointerLeave={resetEditorialPointer}
    >
      <EditorialBackdrop />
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
              : portalKind === 'borrower'
                ? 'Tài khoản Người vay'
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
            {session && (
              <>
                <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                  {formatCleanPersonName(session.displayName)}
                </span>
                <RoleBadge role={session.role} />
              </>
            )}
            <Button variant="outline" size="sm" onClick={handleSignOut}>
              <LogOut size={15} aria-hidden="true" />
              Đăng xuất
            </Button>
          </div>
        </header>

        <div className="ft-portal-content">
          <main id="portal-main">{children}</main>
        </div>
      </div>
    </div>
  );
}
