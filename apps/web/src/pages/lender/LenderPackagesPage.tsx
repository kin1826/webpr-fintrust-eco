import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit, Pause, Play, Plus, Rocket, XCircle } from 'lucide-react';
import { PortalGuard } from '../../components/PortalGuard';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { apiClient } from '../../services/apiClient';
import type {
  Organization,
  PackageAction,
  PackageView,
} from '../../types/contracts';
import {
  formatAnnualRate,
  formatCompactVnd,
  formatDate,
} from '../../utils/format';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DataTable, type ColumnDef } from '../../components/DataTable';
import { PackageStatusBadge } from '../../components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from '../../components/StateBlocks';

const ACTION_COPY: Record<
  PackageAction,
  { title: string; desc: string; label: string; variant: 'primary' | 'danger' }
> = {
  PUBLISH: {
    title: 'Công bố gói vay lên Marketplace?',
    desc: 'Sau khi công bố, khách hàng trên Web và ứng dụng iOS đều có thể tìm thấy gói vay này.',
    label: 'Công bố ngay',
    variant: 'primary',
  },
  PAUSE: {
    title: 'Tạm dừng gói vay này?',
    desc: 'Gói vay sẽ tạm ẩn khỏi Marketplace và người vay không thể gửi hồ sơ mới cho đến khi bạn mở lại.',
    label: 'Tạm dừng',
    variant: 'primary',
  },
  RESUME: {
    title: 'Mở lại gói vay?',
    desc: 'Nếu còn hạn và tổ chức đang hoạt động, gói vay sẽ xuất hiện trở lại trên Marketplace.',
    label: 'Mở lại gói',
    variant: 'primary',
  },
  CLOSE: {
    title: 'Đóng vĩnh viễn gói vay?',
    desc: 'Sau khi đóng, gói vay chuyển sang chỉ đọc và không thể mở lại trong bản demo.',
    label: 'Đóng gói',
    variant: 'danger',
  },
};

export function LenderPackagesPage() {
  const { session } = useSession();
  const { pushToast } = useToast();
  const [org, setOrg] = useState<Organization | null>(null);
  const [packages, setPackages] = useState<PackageView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<{
    pkg: PackageView;
    action: PackageAction;
  } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const isStaff = session?.role === 'LENDER_STAFF';

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [orgRes, pkgRes] = await Promise.all([
      apiClient.lender.getOrganization(),
      apiClient.lender.listPackages(),
    ]);

    if (orgRes.ok) {
      setOrg(orgRes.data);
    }
    if (!pkgRes.ok) {
      setError(pkgRes.error.message);
      setLoading(false);
      return;
    }
    setPackages(pkgRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!isStaff) {
      void loadData();
    } else {
      setLoading(false);
    }
  }, [isStaff, loadData]);

  const handleConfirmAction = async () => {
    if (!pendingAction) return;
    setActionLoading(true);
    const res = await apiClient.lender.changePackageStatus(
      pendingAction.pkg.id,
      pendingAction.action,
    );
    setActionLoading(false);
    setPendingAction(null);

    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }

    pushToast(`Đã cập nhật trạng thái gói "${res.data.name}".`, 'success');
    await loadData();
  };

  const orgIsActive = org?.status === 'ACTIVE';
  const orgIsSuspended = org?.status === 'SUSPENDED';

  const columns: ColumnDef<PackageView>[] = [
    {
      key: 'name',
      header: 'Tên gói vay',
      render: (row) => (
        <div className="ft-stack-sm" style={{ gap: 2 }}>
          <strong>{row.name}</strong>
          <span style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
            <code>{row.id}</code>
          </span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => <PackageStatusBadge status={row.effectiveStatus} />,
    },
    {
      key: 'rate',
      header: 'Lãi suất năm',
      render: (row) => (
        <span className="tabular-nums" style={{ fontWeight: 600 }}>
          {formatAnnualRate(row.terms.annualRateBps)}
        </span>
      ),
    },
    {
      key: 'limits',
      header: 'Hạn mức & Kỳ hạn',
      render: (row) => (
        <div className="tabular-nums" style={{ fontSize: '0.875rem' }}>
          <div>
            {formatCompactVnd(row.terms.minAmountVnd)} –{' '}
            {formatCompactVnd(row.terms.maxAmountVnd)}
          </div>
          <div style={{ color: 'var(--ft-text-muted)' }}>
            {row.terms.minTermMonths}–{row.terms.maxTermMonths} tháng
          </div>
        </div>
      ),
    },
    {
      key: 'expires',
      header: 'Hết hạn',
      render: (row) => <span>{formatDate(row.expiresAt)}</span>,
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (row) => {
        const readOnly =
          row.effectiveStatus === 'CLOSED' ||
          row.effectiveStatus === 'EXPIRED' ||
          orgIsSuspended;

        return (
          <div
            className="ft-row"
            style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}
          >
            <Link
              to={`/lender/packages/${row.id}/edit`}
              className="ft-btn ft-btn-outline ft-btn-sm"
            >
              <Edit size={14} aria-hidden="true" />
              {readOnly ? 'Xem' : 'Sửa'}
            </Link>

            {row.effectiveStatus === 'DRAFT' && !orgIsSuspended && (
              <Button
                size="sm"
                variant="primary"
                disabled={!orgIsActive}
                title={
                  orgIsActive
                    ? 'Công bố gói lên Marketplace'
                    : 'Tổ chức chưa được duyệt nên chưa thể công bố'
                }
                onClick={() =>
                  setPendingAction({ pkg: row, action: 'PUBLISH' })
                }
              >
                <Rocket size={14} aria-hidden="true" />
                Công bố
              </Button>
            )}

            {row.effectiveStatus === 'OPEN' && !orgIsSuspended && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPendingAction({ pkg: row, action: 'PAUSE' })}
              >
                <Pause size={14} aria-hidden="true" />
                Tạm dừng
              </Button>
            )}

            {row.effectiveStatus === 'PAUSED' && !orgIsSuspended && (
              <Button
                size="sm"
                variant="primary"
                disabled={!orgIsActive}
                onClick={() => setPendingAction({ pkg: row, action: 'RESUME' })}
              >
                <Play size={14} aria-hidden="true" />
                Mở lại
              </Button>
            )}

            {(row.effectiveStatus === 'OPEN' ||
              row.effectiveStatus === 'PAUSED') &&
              !orgIsSuspended && (
                <Button
                  size="sm"
                  variant="ghost"
                  style={{ color: 'var(--ft-danger-text)' }}
                  onClick={() =>
                    setPendingAction({ pkg: row, action: 'CLOSE' })
                  }
                >
                  <XCircle size={14} aria-hidden="true" />
                  Đóng
                </Button>
              )}
          </div>
        );
      },
    },
  ];

  return (
    <PortalGuard
      requiredPortal="lender"
      breadcrumbs={[
        { label: 'Lender Portal', to: '/lender' },
        { label: 'Quản lý gói vay' },
      ]}
    >
      {isStaff ? (
        <ForbiddenState
          title="Nhân viên (Staff) không có quyền quản lý gói vay"
          description="Danh mục tạo, sửa và công bố gói vay chỉ mở cho vai trò Owner và Manager của tổ chức."
          action={
            <Link
              to="/lender/applications"
              className="ft-btn ft-btn-primary ft-btn-sm"
            >
              Về danh sách hồ sơ được giao
            </Link>
          }
        />
      ) : loading ? (
        <LoadingState label="Đang tải danh sách gói vay..." />
      ) : error ? (
        <ErrorState description={error} onRetry={loadData} />
      ) : (
        <div className="ft-stack-lg">
          <div className="ft-row-between">
            <div className="ft-stack-sm" style={{ gap: 4 }}>
              <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
                Gói vay của tổ chức
              </h1>
              <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                Quản lý bản nháp, công bố lên Marketplace, tạm dừng hoặc đóng
                gói theo quyền tổ chức.
              </p>
            </div>
            <Link
              to="/lender/packages/new"
              className={`ft-btn ft-btn-primary ${
                orgIsSuspended ? 'disabled' : ''
              }`}
              aria-disabled={orgIsSuspended}
              onClick={(e) => {
                if (orgIsSuspended) {
                  e.preventDefault();
                  pushToast(
                    'Tổ chức đang tạm khóa, không thể tạo gói mới.',
                    'error',
                  );
                }
              }}
            >
              <Plus size={17} aria-hidden="true" />
              Tạo gói mới
            </Link>
          </div>

          {!orgIsActive && org && (
            <div className="ft-alert ft-alert-warning" role="status">
              <span>
                Tổ chức hiện ở trạng thái{' '}
                <strong>{org.status}</strong> — nút <strong>Công bố</strong>{' '}
                và <strong>Mở lại</strong> bị khóa cho tới khi tổ chức được
                Admin phê duyệt hoạt động.
              </span>
            </div>
          )}

          {packages.length === 0 ? (
            <EmptyState
              title="Chưa có gói vay nào"
              description="Tạo bản nháp gói vay đầu tiên để chuẩn bị công bố lên FinTrust Marketplace."
              action={
                !orgIsSuspended ? (
                  <Link
                    to="/lender/packages/new"
                    className="ft-btn ft-btn-primary ft-btn-sm"
                  >
                    Tạo gói vay mới
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <DataTable
              caption="Danh sách gói vay thuộc tổ chức"
              rows={packages}
              columns={columns}
              getRowKey={(r) => r.id}
            />
          )}
        </div>
      )}

      {pendingAction && (
        <ConfirmDialog
          open={Boolean(pendingAction)}
          title={ACTION_COPY[pendingAction.action].title}
          description={`${ACTION_COPY[pendingAction.action].desc} (Gói: ${pendingAction.pkg.name})`}
          confirmLabel={ACTION_COPY[pendingAction.action].label}
          confirmVariant={ACTION_COPY[pendingAction.action].variant}
          loading={actionLoading}
          onConfirm={handleConfirmAction}
          onCancel={() => setPendingAction(null)}
        />
      )}
    </PortalGuard>
  );
}
