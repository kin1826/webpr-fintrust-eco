import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Bell,
  Building2,
  ClipboardCheck,
  ExternalLink,
  FileText,
  Home,
  LogOut,
  Package,
  RotateCcw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Button } from '../components/Button';
import { DemoDataBadge, RoleBadge } from '../components/StatusBadge';
import { useLegacySession as useSession } from '../services/LegacySessionContext';
import { useToast } from '../context/ToastContext';
import { apiClient } from '../services/apiClient';
import type { DemoAccount } from '../types/contracts';

export function FullDemoShell({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const { session, selectAccount, signOut, resetDemo } = useSession();
  const { pushToast } = useToast();

  const [accounts, setAccounts] = useState<DemoAccount[]>([]);
  const [notificationCount, setNotificationCount] = useState(0);
  const [busy, setBusy] = useState(false);

  const loadShellMeta = useCallback(async () => {
    const accRes = await apiClient.auth.listAccounts();
    if (accRes.ok) {
      setAccounts(accRes.data);
    }
    if (session) {
      const notifRes = await apiClient.notifications.list();
      if (notifRes.ok) {
        setNotificationCount(notifRes.data.length);
      } else {
        setNotificationCount(0);
      }
    } else {
      setNotificationCount(0);
    }
  }, [session]);

  useEffect(() => {
    void loadShellMeta();
  }, [loadShellMeta]);

  const navItems = [
    {
      to: '/full-demo',
      end: true,
      label: 'Phiên & Đăng ký',
      icon: <Home size={17} aria-hidden="true" />,
    },
    {
      to: '/full-demo/lender/organization',
      label: 'Tổ chức (Phase 03)',
      icon: <Building2 size={17} aria-hidden="true" />,
    },
    {
      to: '/full-demo/lender/staff',
      label: 'Nhân sự (Phase 04)',
      icon: <Users size={17} aria-hidden="true" />,
    },
    {
      to: '/full-demo/lender/packages',
      label: 'Gói vay (Phase 05)',
      icon: <Package size={17} aria-hidden="true" />,
    },
    {
      to: '/full-demo/lender/applications',
      label: 'Hồ sơ & Giải ngân (P06–13)',
      icon: <FileText size={17} aria-hidden="true" />,
    },
    {
      to: '/full-demo/admin/organizations',
      label: 'Admin: Tổ chức (P03)',
      icon: <ShieldCheck size={17} aria-hidden="true" />,
    },
    {
      to: '/full-demo/admin/queue',
      label: 'Admin: Hàng đợi duyệt (P10–12)',
      icon: <ClipboardCheck size={17} aria-hidden="true" />,
    },
    {
      to: '/full-demo/notifications',
      label: `Thông báo (${notificationCount})`,
      icon: <Bell size={17} aria-hidden="true" />,
    },
  ];

  const handleQuickSwitch = async (userId: string) => {
    if (!userId) {
      await signOut();
      pushToast('Đã đăng xuất phiên hiện tại.', 'info');
      return;
    }
    const found = accounts.find((a) => a.userId === userId);
    setBusy(true);
    const res = await selectAccount(userId, found?.orgId ?? null);
    setBusy(false);
    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }
    pushToast(`Đã chuyển sang phiên API: ${res.data.displayName}`, 'success');
  };

  const handleReset = async () => {
    setBusy(true);
    const res = await resetDemo();
    setBusy(false);
    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }
    pushToast('Đã reset snapshot API về trạng thái ban đầu.', 'info');
    await loadShellMeta();
  };

  return (
    <div className="ft-portal-shell">
      <aside className="ft-portal-sidebar">
        <div className="ft-stack-sm">
          <Link to="/full-demo" className="ft-brand" style={{ color: '#fff' }}>
            <span className="ft-brand-mark" aria-hidden="true">
              F
            </span>
            <span>Full Demo 01</span>
          </Link>
          <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
            API: <code>full-loan-demo-v1</code>
          </span>
        </div>

        <nav className="ft-stack-sm" aria-label="Điều hướng Full Demo">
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
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div
          className="ft-stack-sm"
          style={{
            marginTop: 'auto',
            paddingTop: 16,
            borderTop: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          <Link to="/" className="ft-sidebar-link">
            <ExternalLink size={16} aria-hidden="true" />
            Về Web Public / Portal
          </Link>
          {session && (
            <button
              type="button"
              onClick={() => void handleQuickSwitch('')}
              className="ft-sidebar-link"
              style={{
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
                width: '100%',
              }}
            >
              <LogOut size={16} aria-hidden="true" />
              Đăng xuất
            </button>
          )}
        </div>
      </aside>

      <div className="ft-portal-main">
        <header className="ft-portal-topbar">
          <div className="ft-row">
            <strong style={{ fontSize: '1.0625rem' }}>{title}</strong>
            <DemoDataBadge label="Nối API thật • full-loan-demo-v1" />
          </div>

          <div className="ft-row">
            {session ? (
              <>
                <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                  {session.displayName}
                </span>
                <RoleBadge role={session.role} />
              </>
            ) : (
              <span style={{ color: 'var(--ft-danger-text)' }}>
                Chưa chọn phiên / Đã đăng xuất
              </span>
            )}
            <select
              aria-label="Chuyển nhanh vai trò qua API"
              className="ft-select"
              style={{ width: 'auto', minHeight: 36, paddingBlock: 4 }}
              value={session?.userId ?? ''}
              disabled={busy}
              onChange={(e) => void handleQuickSwitch(e.target.value)}
            >
              <option value="">-- Khách (Chưa đăng nhập) --</option>
              {accounts.map((u) => (
                <option key={u.userId} value={u.userId}>
                  {u.displayName} ({u.role})
                </option>
              ))}
            </select>
            {session?.role === 'PLATFORM_ADMIN' && (
              <Button
                variant="outline"
                size="sm"
                loading={busy}
                onClick={() => void handleReset()}
              >
                <RotateCcw size={15} aria-hidden="true" />
                Reset API Demo
              </Button>
            )}
          </div>
        </header>

        <div className="ft-portal-content">
          <main>{children}</main>
        </div>
      </div>
    </div>
  );
}
