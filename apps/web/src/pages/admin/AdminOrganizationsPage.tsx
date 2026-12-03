import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PortalGuard } from '../../components/PortalGuard';
import { apiClient } from '../../services/apiClient';
import type { Organization, OrganizationStatus } from '../../types/contracts';
import { labelOrgKind } from '../../utils/format';
import { Button } from '../../components/Button';
import { DataTable, type ColumnDef } from '../../components/DataTable';
import { OrgStatusBadge } from '../../components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/StateBlocks';

const STATUS_TABS: { key: 'ALL' | OrganizationStatus; label: string }[] = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'PENDING_VERIFICATION', label: 'Chờ xác minh' },
  { key: 'ACTIVE', label: 'Đang hoạt động' },
  { key: 'SUSPENDED', label: 'Đang tạm khóa' },
  { key: 'DRAFT', label: 'Bản nháp' },
  { key: 'REJECTED', label: 'Bị từ chối' },
];

export function AdminOrganizationsPage() {
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [filter, setFilter] = useState<'ALL' | OrganizationStatus>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrgs = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiClient.admin.listOrganizations();
    if (!res.ok) {
      setError(res.error.message);
    } else {
      setOrgs(res.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadOrgs();
  }, [loadOrgs]);

  const filtered =
    filter === 'ALL' ? orgs : orgs.filter((o) => o.status === filter);

  const columns: ColumnDef<Organization>[] = [
    {
      key: 'name',
      header: 'Tổ chức',
      render: (row) => (
        <div className="ft-stack-sm" style={{ gap: 2 }}>
          <strong>{row.name}</strong>
          <span style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
            <code>{row.id}</code> • <code>{row.verificationRef}</code>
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
      key: 'summary',
      header: 'Tóm tắt hồ sơ',
      render: (row) => (
        <span
          style={{
            display: 'block',
            maxWidth: 320,
            color: 'var(--ft-text-secondary)',
            fontSize: '0.875rem',
          }}
        >
          {row.summary}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'Quản trị',
      align: 'right',
      render: (row) => (
        <Link
          to={`/admin/organizations/${row.id}`}
          className="ft-btn ft-btn-outline ft-btn-sm"
        >
          Chi tiết &amp; Thao tác
        </Link>
      ),
    },
  ];

  return (
    <PortalGuard
      requiredPortal="admin"
      breadcrumbs={[
        { label: 'Admin Portal', to: '/admin' },
        { label: 'Quản lý tổ chức' },
      ]}
    >
      <div className="ft-stack-lg">
        <div className="ft-stack-sm" style={{ gap: 4 }}>
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
            Danh sách tổ chức cho vay
          </h1>
          <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Phê duyệt hoặc từ chối hồ sơ chờ xác minh; tạm khóa hoặc mở lại tổ
            chức đang vận hành.
          </p>
        </div>

        <div className="ft-row" role="tablist" aria-label="Lọc theo trạng thái">
          {STATUS_TABS.map((tab) => (
            <Button
              key={tab.key}
              size="sm"
              variant={filter === tab.key ? 'secondary' : 'outline'}
              onClick={() => setFilter(tab.key)}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        {loading ? (
          <LoadingState label="Đang tải danh sách tổ chức..." />
        ) : error ? (
          <ErrorState description={error} onRetry={loadOrgs} />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="Không có tổ chức ở trạng thái này"
            description="Chọn tab Tất cả để xem toàn bộ tổ chức mẫu trong hệ thống."
            action={
              <Button variant="outline" size="sm" onClick={() => setFilter('ALL')}>
                Xem tất cả
              </Button>
            }
          />
        ) : (
          <DataTable
            caption="Danh sách tổ chức cho vay trên nền tảng"
            rows={filtered}
            columns={columns}
            getRowKey={(r) => r.id}
          />
        )}
      </div>
    </PortalGuard>
  );
}
