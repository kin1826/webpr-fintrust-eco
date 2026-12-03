import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useSession } from '../context/SessionContext';
import { PortalLayout } from '../layouts/PortalLayout';
import { ForbiddenState, LoadingState } from './StateBlocks';

export function PortalGuard({
  requiredPortal,
  breadcrumbs,
  children,
}: {
  requiredPortal: 'lender' | 'admin';
  breadcrumbs: { label: string; to?: string }[];
  children: ReactNode;
}) {
  const { session, loading } = useSession();
  const location = useLocation();

  if (loading) {
    return (
      <div className="ft-container" style={{ paddingTop: 48 }}>
        <LoadingState label="Đang kiểm tra phiên làm việc..." />
      </div>
    );
  }

  if (!session) {
    return (
      <Navigate
        to="/demo"
        replace
        state={{
          from: location.pathname,
          notice: 'Bạn cần chọn một phiên nhân sự demo để truy cập Portal.',
        }}
      />
    );
  }

  const isLenderRole =
    session.role === 'LENDER_OWNER' ||
    session.role === 'LENDER_MANAGER' ||
    session.role === 'LENDER_STAFF';

  if (requiredPortal === 'lender' && !isLenderRole) {
    return (
      <PortalLayout portalKind="lender" breadcrumbs={breadcrumbs}>
        <ForbiddenState
          title="Khu vực dành cho Tổ chức cho vay (Lender)"
          description="Phiên hiện tại không có vai trò Lender. Vui lòng chuyển sang tài khoản Lender tại trang Chọn phiên demo hoặc về khu vực Admin."
          action={
            <div className="ft-row">
              <Link to="/demo" className="ft-btn ft-btn-primary ft-btn-sm">
                Đổi phiên demo
              </Link>
              {session.role === 'PLATFORM_ADMIN' && (
                <Link to="/admin" className="ft-btn ft-btn-outline ft-btn-sm">
                  Về trang Admin
                </Link>
              )}
            </div>
          }
        />
      </PortalLayout>
    );
  }

  if (requiredPortal === 'admin' && session.role !== 'PLATFORM_ADMIN') {
    return (
      <PortalLayout portalKind="admin" breadcrumbs={breadcrumbs}>
        <ForbiddenState
          title="Khu vực chỉ dành cho Quản trị nền tảng (Admin)"
          description="Tài khoản hiện tại không có quyền truy cập cổng Quản trị nền tảng."
          action={
            <div className="ft-row">
              <Link to="/lender" className="ft-btn ft-btn-primary ft-btn-sm">
                Về Lender Portal
              </Link>
              <Link to="/demo" className="ft-btn ft-btn-outline ft-btn-sm">
                Chọn tài khoản Admin
              </Link>
            </div>
          }
        />
      </PortalLayout>
    );
  }

  return (
    <PortalLayout portalKind={requiredPortal} breadcrumbs={breadcrumbs}>
      {children}
    </PortalLayout>
  );
}
