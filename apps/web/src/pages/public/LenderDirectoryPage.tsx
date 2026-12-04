import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Package, RotateCcw } from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { apiClient } from '../../services/apiClient';
import type {
  OrganizationKind,
  PublicOrganization,
  PublicPackage,
} from '../../types/contracts';
import { labelOrgKind, normalizeVietnamese } from '../../utils/format';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { Badge, DemoDataBadge } from '../../components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/StateBlocks';

export function LenderDirectoryPage() {
  const [orgs, setOrgs] = useState<PublicOrganization[]>([]);
  const [packages, setPackages] = useState<PublicPackage[]>([]);
  const [qInput, setQInput] = useState('');
  const [kindFilter, setKindFilter] = useState<'ALL' | OrganizationKind>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [orgRes, pkgRes] = await Promise.all([
      apiClient.public.listOrganizations(),
      apiClient.public.listPackages({ sort: 'NEWEST' }),
    ]);

    if (!orgRes.ok) {
      setError(orgRes.error.message);
      setLoading(false);
      return;
    }

    setOrgs(orgRes.data);
    setPackages(pkgRes.ok ? pkgRes.data : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const packageCountByOrg = new Map<string, number>();
  for (const pkg of packages) {
    packageCountByOrg.set(
      pkg.organization.id,
      (packageCountByOrg.get(pkg.organization.id) ?? 0) + 1,
    );
  }

  const normalizedQuery = normalizeVietnamese(qInput);
  const filteredOrgs = orgs.filter((org) => {
    if (kindFilter !== 'ALL' && org.kind !== kindFilter) return false;
    if (!normalizedQuery) return true;
    const haystack = normalizeVietnamese(`${org.name} ${org.summary}`);
    return haystack.includes(normalizedQuery);
  });

  const resetFilters = () => {
    setQInput('');
    setKindFilter('ALL');
  };

  return (
    <PublicLayout>
      <div className="ft-container" style={{ paddingTop: 32 }}>
        <div className="ft-stack-lg">
          <div className="ft-row-between">
            <div className="ft-stack-sm" style={{ gap: 4 }}>
              <div className="ft-row">
                <h1
                  style={{ margin: 0, fontSize: 'clamp(1.5rem, 3vw, 2rem)' }}
                >
                  Danh bạ tổ chức cho vay
                </h1>
                <DemoDataBadge />
              </div>
              <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                Chỉ hiển thị các tổ chức đang hoạt động đã được nền tảng xác
                minh cùng các gói vay đang mở.
              </p>
            </div>

            <Link to="/loans" className="ft-btn ft-btn-outline ft-btn-sm">
              Tìm theo gói vay
            </Link>
          </div>

          <section
            className="ft-card ft-card-pad"
            aria-label="Lọc danh bạ tổ chức"
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 12,
                alignItems: 'flex-end',
              }}
            >
              <div style={{ flex: '1 1 260px' }}>
                <FormField label="Tìm theo tên hoặc mô tả tổ chức">
                  {(props) => (
                    <input
                      {...props}
                      type="search"
                      className="ft-input"
                      placeholder="Vd: Hai Dang, Moc Anh..."
                      value={qInput}
                      onChange={(e) => setQInput(e.target.value)}
                    />
                  )}
                </FormField>
              </div>

              <div style={{ flex: '0 1 220px' }}>
                <FormField label="Loại hình tổ chức">
                  {(props) => (
                    <select
                      {...props}
                      className="ft-select"
                      value={kindFilter}
                      onChange={(e) =>
                        setKindFilter(
                          e.target.value as 'ALL' | OrganizationKind,
                        )
                      }
                    >
                      <option value="ALL">Tất cả loại hình</option>
                      <option value="BANK">Ngân hàng</option>
                      <option value="FINANCE_COMPANY">Công ty tài chính</option>
                    </select>
                  )}
                </FormField>
              </div>

              {(qInput || kindFilter !== 'ALL') && (
                <Button variant="ghost" size="md" onClick={resetFilters}>
                  <RotateCcw size={15} aria-hidden="true" />
                  Xóa lọc
                </Button>
              )}
            </div>
          </section>

          {loading ? (
            <LoadingState label="Đang tải danh bạ tổ chức cho vay..." />
          ) : error ? (
            <ErrorState description={error} onRetry={loadDirectory} />
          ) : filteredOrgs.length === 0 ? (
            <EmptyState
              title="Không tìm thấy tổ chức phù hợp"
              description="Thử xóa bộ lọc tìm kiếm hoặc kiểm tra lại trạng thái hoạt động của tổ chức trong Admin Portal."
              action={
                (qInput || kindFilter !== 'ALL') && (
                  <Button variant="primary" size="sm" onClick={resetFilters}>
                    Xem toàn bộ tổ chức hoạt động
                  </Button>
                )
              }
            />
          ) : (
            <div className="ft-grid ft-grid-2">
              {filteredOrgs.map((org) => {
                const openCount = packageCountByOrg.get(org.id) ?? 0;
                return (
                  <article
                    key={org.id}
                    className="ft-card ft-card-pad ft-stack-md"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div className="ft-stack-sm">
                      <div className="ft-row-between">
                        <span
                          className="ft-row"
                          style={{
                            fontSize: '0.8125rem',
                            color: 'var(--ft-text-muted)',
                          }}
                        >
                          <Building2 size={15} aria-hidden="true" />
                          <code>{org.id}</code>
                        </span>
                        <Badge tone="neutral">{labelOrgKind(org.kind)}</Badge>
                      </div>

                      <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
                        <Link
                          to={`/lenders/${org.id}`}
                          style={{ color: 'var(--ft-navy)' }}
                        >
                          {org.name}
                        </Link>
                      </h2>

                      <p
                        style={{
                          margin: 0,
                          color: 'var(--ft-text-secondary)',
                        }}
                      >
                        {org.summary}
                      </p>
                    </div>

                    <div
                      className="ft-row-between"
                      style={{
                        paddingTop: 12,
                        borderTop: '1px solid var(--ft-border)',
                      }}
                    >
                      <span
                        className="ft-row"
                        style={{
                          fontSize: '0.875rem',
                          fontWeight: 600,
                          color: 'var(--ft-primary)',
                        }}
                      >
                        <Package size={16} aria-hidden="true" />
                        {openCount} gói vay đang mở
                      </span>
                      <Link
                        to={`/lenders/${org.id}`}
                        className="ft-btn ft-btn-primary ft-btn-sm"
                      >
                        Xem hồ sơ &amp; gói vay
                        <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}

