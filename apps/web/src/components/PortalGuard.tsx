import type { ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { useToast } from '../context/ToastContext';
import { PortalLayout } from '../layouts/PortalLayout';
import { homePathForRole } from '../services/v2AuthNavigation';
import type { V2Role } from '../types/v2Auth';
import { Button } from './Button';
import { ErrorState, ForbiddenState, LoadingState } from './StateBlocks';

export function PortalGuard({
  requiredPortal,
  allowedRoles,
  breadcrumbs,
  useCustomShell = false,
  children,
}: {
  requiredPortal: 'lender' | 'admin' | 'borrower';
  allowedRoles?: V2Role[];
  breadcrumbs: { label: string; to?: string }[];
  useCustomShell?: boolean;
  children: ReactNode;
}) {
  const {
    session,
    loading,
    sessionEpoch,
    sessionError,
    sessionNotice,
    refreshSession,
    signOut,
  } = useSession();
  const { pushToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const handleSignOutAndRelogin = async () => {
    await signOut();
    pushToast('Đã đăng xuất phiên hiện tại.', 'info');
    navigate('/login', { replace: true });
  };

  if (loading) {
    return (
      <div className="ft-container" style={{ paddingTop: 48 }}>
        <LoadingState label="Đang xác thực phiên làm việc..." />
      </div>
    );
  }

  if (!session && sessionError) {
    return (
      <div className="ft-container" style={{ paddingTop: 48, maxWidth: 640 }}>
        <ErrorState
          title="Không thể xác minh phiên đăng nhập"
          description={sessionError}
          onRetry={() => void refreshSession()}
        />
        <div className="ft-row" style={{ marginTop: 12 }}>
          <Link to="/login" className="ft-btn ft-btn-primary ft-btn-sm">
            Về trang đăng nhập
          </Link>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: `${location.pathname}${location.search}`,
          notice:
            sessionNotice ??
            'Vui lòng đăng nhập bằng email và mật khẩu FinTrust để tiếp tục.',
        }}
      />
    );
  }

  if (requiredPortal === 'lender' && session.lenderOnboardingRequired) return <Navigate to="/register" replace />;

  const isLenderRole =
    session.role === 'LENDER_OWNER' ||
    session.role === 'LENDER_MANAGER' ||
    session.role === 'LENDER_STAFF';

  const portalMatch =
    (requiredPortal === 'lender' && isLenderRole) ||
    (requiredPortal === 'admin' && session.role === 'PLATFORM_ADMIN') ||
    (requiredPortal === 'borrower' && session.role === 'BORROWER');

  const explicitRoleAllowed =
    !allowedRoles || allowedRoles.includes(session.role);

  if (!portalMatch || !explicitRoleAllowed) {
    const targetHome = homePathForRole(session.role);
    const forbiddenTitle =
      requiredPortal === 'admin'
        ? 'Khu vực chỉ dành cho Quản trị nền tảng'
        : requiredPortal === 'borrower'
          ? 'Khu vực dành cho Tài khoản Người vay'
          : 'Không đủ quyền truy cập mục này';

    const forbiddenDesc = !portalMatch
      ? 'Vai trò trong phiên đăng nhập hiện tại không có quyền mở cổng này.'
      : 'Vai trò của bạn trong tổ chức không được phép truy cập chức năng quản trị hoặc nhân sự này.';

    return (
      <PortalLayout
        portalKind={
          session.role === 'PLATFORM_ADMIN'
            ? 'admin'
            : session.role === 'BORROWER'
              ? 'borrower'
              : 'lender'
        }
        breadcrumbs={breadcrumbs}
      >
        <ForbiddenState
          title={forbiddenTitle}
          description={forbiddenDesc}
          action={
            <div className="ft-row">
              <Link to={targetHome} className="ft-btn ft-btn-primary ft-btn-sm">
                Về không gian của bạn
              </Link>
              <Button
                variant="outline"
                size="sm"
                onClick={handleSignOutAndRelogin}
              >
                <LogOut size={15} aria-hidden="true" />
                Đăng xuất để đổi tài khoản
              </Button>
            </div>
          }
        />
      </PortalLayout>
    );
  }

  const sessionKey = `${session.userId}:${session.organizationId ?? 'none'}:${sessionEpoch}`;

  if (useCustomShell) {
    return <div key={sessionKey}>{children}</div>;
  }

  return (
    <PortalLayout
      key={sessionKey}
      portalKind={requiredPortal}
      breadcrumbs={breadcrumbs}
    >
      <div key={sessionKey}>{children}</div>
    </PortalLayout>
  );
}
