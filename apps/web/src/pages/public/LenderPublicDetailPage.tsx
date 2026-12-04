import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Building2 } from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { apiClient } from '../../services/apiClient';
import type { PublicOrganization, PublicPackage } from '../../types/contracts';
import { labelOrgKind } from '../../utils/format';
import { PackageCard } from '../../components/PackageCard';
import { Badge, DemoDataBadge } from '../../components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/StateBlocks';

export function LenderPublicDetailPage() {
  const { orgId } = useParams<{ orgId: string }>();
  const [org, setOrg] = useState<PublicOrganization | null>(null);
  const [packages, setPackages] = useState<PublicPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrganization = useCallback(async () => {
    if (!orgId) {
      setError('Thiếu mã tổ chức.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const [orgRes, pkgsRes] = await Promise.all([
      apiClient.public.getOrganization(orgId),
      apiClient.public.listPackages({ orgId, sort: 'NEWEST' }),
    ]);

    if (!orgRes.ok) {
      setOrg(null);
      setPackages([]);
      setError(orgRes.error.message);
      setLoading(false);
      return;
    }

    setOrg(orgRes.data);
    setPackages(pkgsRes.ok ? pkgsRes.data : []);
    setLoading(false);
  }, [orgId]);

  useEffect(() => {
    void loadOrganization();
  }, [loadOrganization]);

  return (
    <PublicLayout>
      <div className="ft-container" style={{ paddingTop: 28 }}>
        <div className="ft-stack-lg">
          <div>
            <Link to="/lenders" className="ft-btn ft-btn-ghost ft-btn-sm">
              <ArrowLeft size={16} aria-hidden="true" />
              Quay lại danh bạ tổ chức
            </Link>
          </div>

          {loading ? (
            <LoadingState label="Đang tải hồ sơ công khai của tổ chức..." />
          ) : error || !org ? (
            <ErrorState
              title="Tổ chức không khả dụng công khai"
              description={
                error ??
                'Không tìm thấy tổ chức đang hoạt động (có thể chưa được duyệt hoặc đang tạm khóa).'
              }
              onRetry={loadOrganization}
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
                    <h1 style={{ margin: 0, fontSize: '1.625rem' }}>
                      {org.name}
                    </h1>
                  </div>
                  <div className="ft-row">
                    <Badge tone="neutral">{labelOrgKind(org.kind)}</Badge>
                    <DemoDataBadge />
                  </div>
                </div>

                <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                  {org.summary}
                </p>

                <div
                  style={{
                    fontSize: '0.875rem',
                    color: 'var(--ft-text-muted)',
                  }}
                >
                  Mã tổ chức công khai: <code>{org.id}</code>
                </div>
              </section>

              <section className="ft-stack-md">
                <div className="ft-row-between">
                  <h2 style={{ margin: 0, fontSize: '1.375rem' }}>
                    Gói vay đang mở ({packages.length})
                  </h2>
                  <Link
                    to={`/loans?orgId=${encodeURIComponent(org.id)}`}
                    className="ft-btn ft-btn-outline ft-btn-sm"
                  >
                    Lọc trên Marketplace
                  </Link>
                </div>

                {packages.length === 0 ? (
                  <EmptyState
                    title="Tổ chức hiện chưa có gói vay nào đang mở"
                    description="Tổ chức đang hoạt động nhưng chưa công bố gói vay công khai còn hiệu lực."
                    action={
                      <Link to="/loans" className="ft-btn ft-btn-primary ft-btn-sm">
                        Xem gói từ tổ chức khác
                      </Link>
                    }
                  />
                ) : (
                  <div className="ft-grid ft-grid-3">
                    {packages.map((pkg) => (
                      <PackageCard key={pkg.id} pkg={pkg} />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
