import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, FileText, Package, Plus } from 'lucide-react';
import { PortalGuard } from '../../components/PortalGuard';
import { useSession } from '../../context/SessionContext';
import { apiClient } from '../../services/apiClient';
import type {
  LoanApplication,
  Organization,
  PackageView,
} from '../../types/contracts';
import { OrgStatusBadge } from '../../components/StatusBadge';
import { ErrorState, LoadingState } from '../../components/StateBlocks';

export function LenderDashboardPage() {
  const { session } = useSession();
  const [org, setOrg] = useState<Organization | null>(null);
  const [packages, setPackages] = useState<PackageView[]>([]);
  const [applications, setApplications] = useState<LoanApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isStaff = session?.role === 'LENDER_STAFF';

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);

    const orgRes = await apiClient.lender.getOrganization();
    if (!orgRes.ok) {
      setError(orgRes.error.message);
      setLoading(false);
      return;
    }
    setOrg(orgRes.data);

    const appsRes = await apiClient.lender.listApplications();
    if (appsRes.ok) {
      setApplications(appsRes.data);
    }

    if (!isStaff) {
      const pkgRes = await apiClient.lender.listPackages();
      if (pkgRes.ok) {
        setPackages(pkgRes.data);
      }
    }

    setLoading(false);
  }, [isStaff]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openPackagesCount = packages.filter(
    (p) => p.effectiveStatus === 'OPEN',
  ).length;
  const draftOrPausedCount = packages.filter(
    (p) => p.effectiveStatus === 'DRAFT' || p.effectiveStatus === 'PAUSED',
  ).length;
  const pendingAppsCount = applications.filter(
    (a) =>
      a.status === 'SUBMITTED' ||
      a.status === 'ASSESSING' ||
      a.status === 'DECISION_PENDING',
  ).length;

  return (
    <PortalGuard
      requiredPortal="lender"
      breadcrumbs={[{ label: 'Lender Portal' }, { label: 'Tổng quan' }]}
    >
      {loading ? (
        <LoadingState label="Đang tải tổng quan tổ chức..." />
      ) : error || !org ? (
        <ErrorState
          description={error ?? 'Không thể tải dữ liệu tổ chức.'}
          onRetry={loadData}
        />
      ) : (
        <div className="ft-stack-lg">
          <div className="ft-row-between">
            <div className="ft-stack-sm" style={{ gap: 4 }}>
              <div className="ft-row">
                <h1 style={{ margin: 0, fontSize: '1.5rem' }}>{org.name}</h1>
                <OrgStatusBadge status={org.status} />
              </div>
              <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                {org.summary}
              </p>
            </div>
            {!isStaff && org.status !== 'SUSPENDED' && (
              <Link
                to="/lender/packages/new"
                className="ft-btn ft-btn-primary"
              >
                <Plus size={17} aria-hidden="true" />
                Tạo gói vay mới
              </Link>
            )}
          </div>

          {org.status === 'DRAFT' && (
            <div className="ft-alert ft-alert-warning" role="status">
              <span>
                Tổ chức đang ở trạng thái <strong>Bản nháp</strong>. Owner cần{' '}
                <Link to="/lender/organization" style={{ fontWeight: 600 }}>
                  gửi hồ sơ xác minh mẫu
                </Link>{' '}
                để Admin duyệt trước khi có thể công bố gói vay lên Marketplace.
              </span>
            </div>
          )}

          {org.status === 'PENDING_VERIFICATION' && (
            <div className="ft-alert ft-alert-info" role="status">
              <span>
                Hồ sơ tổ chức đang <strong>Chờ xác minh</strong> từ Quản trị
                nền tảng. Bạn có thể tạo trước gói nháp, nhưng nút công bố sẽ bị
                chặn cho đến khi được duyệt.
              </span>
            </div>
          )}

          {org.status === 'REJECTED' && (
            <div className="ft-alert ft-alert-danger" role="status">
              <span>
                Hồ sơ xác minh đã bị <strong>Từ chối</strong>. Owner có thể cập
                nhật thông tin tại trang{' '}
                <Link to="/lender/organization" style={{ fontWeight: 600 }}>
                  Tổ chức &amp; Xác minh
                </Link>{' '}
                và nộp lại.
              </span>
            </div>
          )}

          {org.status === 'SUSPENDED' && (
            <div className="ft-alert ft-alert-danger" role="status">
              <span>
                Tổ chức đang bị <strong>Tạm khóa</strong>. Toàn bộ gói vay công
                khai đã bị ẩn khỏi Marketplace và các thao tác tạo/sửa/công bố
                gói hiện bị khóa.
              </span>
            </div>
          )}

          {isStaff ? (
            <div className="ft-grid ft-grid-2">
              <div className="ft-card ft-card-pad ft-stack-sm">
                <div className="ft-row">
                  <FileText
                    size={18}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                  <strong>Hồ sơ được phân công cho bạn</strong>
                </div>
                <div
                  className="tabular-nums"
                  style={{ fontSize: '2rem', fontWeight: 700 }}
                >
                  {applications.length}
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.875rem',
                    color: 'var(--ft-text-secondary)',
                  }}
                >
                  Nhân viên (Staff) chỉ xem các hồ sơ được giao trong tổ chức.
                  Quản lý gói vay và xác minh tổ chức chỉ dành cho Owner /
                  Manager.
                </p>
                <div style={{ marginTop: 8 }}>
                  <Link
                    to="/lender/applications"
                    className="ft-btn ft-btn-primary ft-btn-sm"
                  >
                    Xem hồ sơ được giao
                  </Link>
                </div>
              </div>

              <div className="ft-card ft-card-pad ft-stack-sm">
                <div className="ft-row">
                  <Building2
                    size={18}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                  <strong>Trạng thái tổ chức</strong>
                </div>
                <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                  Mã tham chiếu xác minh: <code>{org.verificationRef}</code>
                </p>
                <div>
                  <Link
                    to="/lender/organization"
                    className="ft-btn ft-btn-outline ft-btn-sm"
                  >
                    Xem thông tin tổ chức
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="ft-grid ft-grid-3">
                <div className="ft-card ft-card-pad ft-stack-sm">
                  <div className="ft-row">
                    <Package
                      size={18}
                      color="var(--ft-primary)"
                      aria-hidden="true"
                    />
                    <span style={{ color: 'var(--ft-text-secondary)' }}>
                      Gói đang mở công khai
                    </span>
                  </div>
                  <div
                    className="tabular-nums"
                    style={{ fontSize: '2rem', fontWeight: 700 }}
                  >
                    {openPackagesCount}
                  </div>
                  <span
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    {draftOrPausedCount} gói nháp / tạm dừng trong tổng{' '}
                    {packages.length} gói
                  </span>
                </div>

                <div className="ft-card ft-card-pad ft-stack-sm">
                  <div className="ft-row">
                    <FileText
                      size={18}
                      color="var(--ft-primary)"
                      aria-hidden="true"
                    />
                    <span style={{ color: 'var(--ft-text-secondary)' }}>
                      Hồ sơ đang xử lý
                    </span>
                  </div>
                  <div
                    className="tabular-nums"
                    style={{ fontSize: '2rem', fontWeight: 700 }}
                  >
                    {pendingAppsCount}
                  </div>
                  <span
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Trên tổng {applications.length} hồ sơ của tổ chức
                  </span>
                </div>

                <div className="ft-card ft-card-pad ft-stack-sm">
                  <div className="ft-row">
                    <Building2
                      size={18}
                      color="var(--ft-primary)"
                      aria-hidden="true"
                    />
                    <span style={{ color: 'var(--ft-text-secondary)' }}>
                      Mã xác minh tổ chức
                    </span>
                  </div>
                  <div style={{ fontSize: '1.125rem', fontWeight: 700 }}>
                    <code>{org.verificationRef}</code>
                  </div>
                  <Link
                    to="/lender/organization"
                    style={{ fontSize: '0.875rem', fontWeight: 600 }}
                  >
                    Xem tiến độ xác minh →
                  </Link>
                </div>
              </div>

              <div className="ft-card ft-card-pad ft-stack-sm">
                <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                  Lối tắt vận hành P0
                </h2>
                <div className="ft-row">
                  <Link
                    to="/lender/packages"
                    className="ft-btn ft-btn-outline ft-btn-sm"
                  >
                    Quản lý gói vay
                  </Link>
                  <Link
                    to="/lender/applications"
                    className="ft-btn ft-btn-outline ft-btn-sm"
                  >
                    Danh sách hồ sơ vay
                  </Link>
                  <Link
                    to="/lender/organization"
                    className="ft-btn ft-btn-outline ft-btn-sm"
                  >
                    Thông tin &amp; xác minh tổ chức
                  </Link>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </PortalGuard>
  );
}
