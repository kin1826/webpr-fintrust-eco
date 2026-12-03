import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Lock,
  Unlock,
  XCircle,
} from 'lucide-react';
import { PortalGuard } from '../../components/PortalGuard';
import { useToast } from '../../context/ToastContext';
import { apiClient } from '../../services/apiClient';
import type {
  Organization,
  OrganizationAction,
  PackageView,
} from '../../types/contracts';
import { labelOrgKind } from '../../utils/format';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  OrgStatusBadge,
  PackageStatusBadge,
} from '../../components/StatusBadge';
import { ErrorState, LoadingState } from '../../components/StateBlocks';

const ADMIN_ACTION_META: Record<
  OrganizationAction,
  {
    title: string;
    desc: string;
    confirmLabel: string;
    variant: 'primary' | 'danger';
  }
> = {
  APPROVE: {
    title: 'Phê duyệt tổ chức hoạt động?',
    desc: 'Tổ chức sẽ chuyển sang trạng thái Đang hoạt động và có thể công bố gói vay lên Marketplace.',
    confirmLabel: 'Phê duyệt',
    variant: 'primary',
  },
  REJECT: {
    title: 'Từ chối hồ sơ xác minh?',
    desc: 'Tổ chức sẽ nhận trạng thái Bị từ chối và có thể chỉnh sửa lại tóm tắt để nộp lại.',
    confirmLabel: 'Từ chối hồ sơ',
    variant: 'danger',
  },
  SUSPEND: {
    title: 'Tạm khóa tổ chức này?',
    desc: 'Toàn bộ gói vay đang công khai của tổ chức sẽ lập tức bị ẩn khỏi Marketplace và ứng dụng iOS.',
    confirmLabel: 'Tạm khóa tổ chức',
    variant: 'danger',
  },
  REACTIVATE: {
    title: 'Mở lại hoạt động tổ chức?',
    desc: 'Các gói vay ở trạng thái Đang mở và còn hạn của tổ chức sẽ tự động xuất hiện trở lại trên Marketplace.',
    confirmLabel: 'Mở lại tổ chức',
    variant: 'primary',
  },
};

export function AdminOrganizationDetailPage() {
  const { orgId } = useParams<{ orgId: string }>();
  const { pushToast } = useToast();
  const [org, setOrg] = useState<Organization | null>(null);
  const [orgPackages, setOrgPackages] = useState<PackageView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] =
    useState<OrganizationAction | null>(null);
  const [acting, setActing] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    setError(null);

    const [orgRes, pkgsRes] = await Promise.all([
      apiClient.admin.getOrganization(orgId),
      apiClient.admin.listPackagesSummary(),
    ]);

    if (!orgRes.ok) {
      setError(orgRes.error.message);
      setLoading(false);
      return;
    }

    setOrg(orgRes.data);
    if (pkgsRes.ok) {
      setOrgPackages(pkgsRes.data.filter((p) => p.orgId === orgId));
    }
    setLoading(false);
  }, [orgId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleConfirm = async () => {
    if (!org || !pendingAction) return;
    setActing(true);
    const res = await apiClient.admin.changeOrganizationStatus(
      org.id,
      pendingAction,
    );
    setActing(false);
    setPendingAction(null);

    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }

    setOrg(res.data);
    pushToast(
      `Đã cập nhật trạng thái tổ chức "${res.data.name}".`,
      'success',
    );
  };

  return (
    <PortalGuard
      requiredPortal="admin"
      breadcrumbs={[
        { label: 'Admin Portal', to: '/admin' },
        { label: 'Tổ chức', to: '/admin/organizations' },
        { label: org?.name ?? orgId ?? 'Chi tiết' },
      ]}
    >
      <div className="ft-stack-lg" style={{ maxWidth: 860 }}>
        <div>
          <Link
            to="/admin/organizations"
            className="ft-btn ft-btn-ghost ft-btn-sm"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Quay lại danh sách tổ chức
          </Link>
        </div>

        {loading ? (
          <LoadingState label="Đang tải chi tiết tổ chức..." />
        ) : error || !org ? (
          <ErrorState
            description={error ?? 'Không tìm thấy tổ chức.'}
            onRetry={loadDetail}
          />
        ) : (
          <>
            <section className="ft-card ft-card-pad ft-stack-md">
              <div className="ft-row-between">
                <div className="ft-row">
                  <Building2
                    size={22}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                  <h1 style={{ margin: 0, fontSize: '1.5rem' }}>{org.name}</h1>
                </div>
                <OrgStatusBadge status={org.status} />
              </div>

              <dl
                style={{
                  margin: 0,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: 16,
                }}
              >
                <div>
                  <dt
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Mã tổ chức
                  </dt>
                  <dd style={{ margin: 0, fontWeight: 600 }}>
                    <code>{org.id}</code>
                  </dd>
                </div>
                <div>
                  <dt
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Loại hình
                  </dt>
                  <dd style={{ margin: 0, fontWeight: 600 }}>
                    {labelOrgKind(org.kind)}
                  </dd>
                </div>
                <div>
                  <dt
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Mã tham chiếu xác minh
                  </dt>
                  <dd style={{ margin: 0, fontWeight: 600 }}>
                    <code>{org.verificationRef}</code>
                  </dd>
                </div>
              </dl>

              <div className="ft-stack-sm">
                <strong style={{ fontSize: '0.875rem' }}>
                  Tóm tắt hồ sơ mẫu
                </strong>
                <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                  {org.summary}
                </p>
              </div>

              <div
                style={{
                  paddingTop: 16,
                  borderTop: '1px solid var(--ft-border)',
                }}
                className="ft-stack-sm"
              >
                <strong>Hành động quản trị</strong>
                {org.status === 'PENDING_VERIFICATION' && (
                  <div className="ft-row">
                    <Button
                      variant="primary"
                      onClick={() => setPendingAction('APPROVE')}
                    >
                      <CheckCircle2 size={16} aria-hidden="true" />
                      Phê duyệt tổ chức
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => setPendingAction('REJECT')}
                    >
                      <XCircle size={16} aria-hidden="true" />
                      Từ chối hồ sơ
                    </Button>
                  </div>
                )}

                {org.status === 'ACTIVE' && (
                  <div className="ft-row">
                    <Button
                      variant="danger"
                      onClick={() => setPendingAction('SUSPEND')}
                    >
                      <Lock size={16} aria-hidden="true" />
                      Tạm khóa tổ chức
                    </Button>
                  </div>
                )}

                {org.status === 'SUSPENDED' && (
                  <div className="ft-row">
                    <Button
                      variant="primary"
                      onClick={() => setPendingAction('REACTIVATE')}
                    >
                      <Unlock size={16} aria-hidden="true" />
                      Mở lại tổ chức
                    </Button>
                  </div>
                )}

                {(org.status === 'DRAFT' || org.status === 'REJECTED') && (
                  <div className="ft-alert ft-alert-info">
                    <span>
                      Tổ chức đang ở trạng thái <strong>{org.status}</strong> —
                      cần Owner của tổ chức gửi hồ sơ xác minh trước khi Admin
                      có thể phê duyệt hoặc từ chối.
                    </span>
                  </div>
                )}
              </div>
            </section>

            {/* Packages owned by this org (monitoring preview) */}
            <section className="ft-card ft-card-pad ft-stack-md">
              <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                Gói vay thuộc tổ chức ({orgPackages.length})
              </h2>
              {orgPackages.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                  Tổ chức này chưa tạo gói vay nào.
                </p>
              ) : (
                <ul
                  style={{
                    listStyle: 'none',
                    margin: 0,
                    padding: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  {orgPackages.map((pkg) => (
                    <li
                      key={pkg.id}
                      className="ft-row-between"
                      style={{
                        padding: '10px 12px',
                        borderRadius: 'var(--ft-radius-sm)',
                        backgroundColor: 'var(--ft-bg)',
                        border: '1px solid var(--ft-border)',
                      }}
                    >
                      <div>
                        <strong>{pkg.name}</strong>{' '}
                        <code style={{ fontSize: '0.75rem' }}>{pkg.id}</code>
                      </div>
                      <PackageStatusBadge status={pkg.effectiveStatus} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>

      {pendingAction && (
        <ConfirmDialog
          open={Boolean(pendingAction)}
          title={ADMIN_ACTION_META[pendingAction].title}
          description={ADMIN_ACTION_META[pendingAction].desc}
          confirmLabel={ADMIN_ACTION_META[pendingAction].confirmLabel}
          confirmVariant={ADMIN_ACTION_META[pendingAction].variant}
          loading={acting}
          onConfirm={handleConfirm}
          onCancel={() => setPendingAction(null)}
        />
      )}
    </PortalGuard>
  );
}
