import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Building2, CheckCircle2, Package } from 'lucide-react';
import { PortalGuard } from '../../components/PortalGuard';
import { apiClient } from '../../services/apiClient';
import type { Organization, PackageView } from '../../types/contracts';
import { labelOrgKind } from '../../utils/format';
import { DataTable, type ColumnDef } from '../../components/DataTable';
import { OrgStatusBadge } from '../../components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/StateBlocks';

export function AdminDashboardPage() {
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [packages, setPackages] = useState<PackageView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [orgRes, pkgRes] = await Promise.all([
      apiClient.admin.listOrganizations(),
      apiClient.admin.listPackagesSummary(),
    ]);

    if (!orgRes.ok) {
      setError(orgRes.error.message);
      setLoading(false);
      return;
    }
    setOrgs(orgRes.data);
    if (pkgRes.ok) {
      setPackages(pkgRes.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const pendingOrgs = orgs.filter((o) => o.status === 'PENDING_VERIFICATION');
  const activeOrgsCount = orgs.filter((o) => o.status === 'ACTIVE').length;
  const suspendedOrgsCount = orgs.filter(
    (o) => o.status === 'SUSPENDED',
  ).length;
  const openPkgsCount = packages.filter(
    (p) => p.effectiveStatus === 'OPEN',
  ).length;

  const pendingColumns: ColumnDef<Organization>[] = [
    {
      key: 'name',
      header: 'Tên tổ chức',
      render: (row) => (
        <div className="ft-stack-sm" style={{ gap: 2 }}>
          <strong>{row.name}</strong>
          <span style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
            <code>{row.verificationRef}</code>
          </span>
        </div>
      ),
    },
    {
      key: 'kind',
      header: 'Loại hình',
      render: (row) => <span>{labelOrgKind(row.kind)}</span>,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => <OrgStatusBadge status={row.status} />,
    },
    {
      key: 'action',
      header: 'Xử lý',
      align: 'right',
      render: (row) => (
        <Link
          to={`/admin/organizations/${row.id}`}
          className="ft-btn ft-btn-primary ft-btn-sm"
        >
          Xem &amp; Duyệt
        </Link>
      ),
    },
  ];

  return (
    <PortalGuard
      requiredPortal="admin"
      breadcrumbs={[{ label: 'Admin Portal' }, { label: 'Tổng quan' }]}
    >
      {loading ? (
        <LoadingState label="Đang tải tổng quan nền tảng..." />
      ) : error ? (
        <ErrorState description={error} onRetry={loadData} />
      ) : (
        <div className="ft-stack-lg">
          <div className="ft-row-between">
            <div className="ft-stack-sm" style={{ gap: 4 }}>
              <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
                Tổng quan Quản trị nền tảng
              </h1>
              <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                Giám sát xác minh tổ chức, trạng thái hoạt động và điều phối
                Marketplace.
              </p>
            </div>
            <Link
              to="/admin/organizations"
              className="ft-btn ft-btn-outline ft-btn-sm"
            >
              Tất cả tổ chức ({orgs.length})
            </Link>
          </div>

          <div className="ft-grid ft-grid-4">
            <div className="ft-card ft-card-pad ft-stack-sm">
              <div className="ft-row">
                <AlertTriangle
                  size={18}
                  color="var(--ft-warning-text)"
                  aria-hidden="true"
                />
                <span style={{ color: 'var(--ft-text-secondary)' }}>
                  Chờ xác minh
                </span>
              </div>
              <div
                className="tabular-nums"
                style={{ fontSize: '2rem', fontWeight: 700 }}
              >
                {pendingOrgs.length}
              </div>
            </div>

            <div className="ft-card ft-card-pad ft-stack-sm">
              <div className="ft-row">
                <CheckCircle2
                  size={18}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <span style={{ color: 'var(--ft-text-secondary)' }}>
                  Đang hoạt động
                </span>
              </div>
              <div
                className="tabular-nums"
                style={{ fontSize: '2rem', fontWeight: 700 }}
              >
                {activeOrgsCount}
              </div>
            </div>

            <div className="ft-card ft-card-pad ft-stack-sm">
              <div className="ft-row">
                <Building2
                  size={18}
                  color="var(--ft-danger-text)"
                  aria-hidden="true"
                />
                <span style={{ color: 'var(--ft-text-secondary)' }}>
                  Đang tạm khóa
                </span>
              </div>
              <div
                className="tabular-nums"
                style={{ fontSize: '2rem', fontWeight: 700 }}
              >
                {suspendedOrgsCount}
              </div>
            </div>

            <div className="ft-card ft-card-pad ft-stack-sm">
              <div className="ft-row">
                <Package
                  size={18}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <span style={{ color: 'var(--ft-text-secondary)' }}>
                  Gói trạng thái OPEN
                </span>
              </div>
              <div
                className="tabular-nums"
                style={{ fontSize: '2rem', fontWeight: 700 }}
              >
                {openPkgsCount}
              </div>
            </div>
          </div>

          <section className="ft-stack-md">
            <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
              Hàng đợi chờ xác minh
            </h2>
            {pendingOrgs.length === 0 ? (
              <EmptyState
                title="Không còn hồ sơ tổ chức đang chờ duyệt"
                description="Tất cả yêu cầu xác minh hiện tại đã được xử lý."
                action={
                  <Link
                    to="/admin/organizations"
                    className="ft-btn ft-btn-outline ft-btn-sm"
                  >
                    Xem danh sách toàn bộ tổ chức
                  </Link>
                }
              />
            ) : (
              <DataTable
                caption="Danh sách tổ chức chờ xác minh"
                rows={pendingOrgs}
                columns={pendingColumns}
                getRowKey={(r) => r.id}
              />
            )}
          </section>
        </div>
      )}
    </PortalGuard>
  );
}
