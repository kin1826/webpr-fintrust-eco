import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Building2, Scale, X } from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { useCompare } from '../../context/CompareContext';
import { useEditorialReveal } from '../../hooks/useEditorialReveal';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type { V2PublicOrganizationBrand, V2PublicPackage } from '../../types/v2Phase04';
import { formatCompactVnd, labelOrgKind } from '../../utils/format';
import { formatCleanOrgName, formatRateValue } from '../../utils/displayText';
import { V2PackageCard } from '../../components/V2PackageCard';
import { EmptyState, ErrorState, LoadingState } from '../../components/StateBlocks';

export function LenderPublicDetailPage() {
  const { orgId } = useParams<{ orgId: string }>();
  const { selectedIds, clearCompare } = useCompare();
  const [packages, setPackages] = useState<V2PublicPackage[]>([]);
  const [brand, setBrand] = useState<V2PublicOrganizationBrand | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const listReveal = useEditorialReveal(!loading && packages.length);

  const loadOrganization = useCallback(async () => {
    if (!orgId) {
      setError('Không xác định được tổ chức cần xem.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const [res, brandResult] = await Promise.all([
      v2Phase04Client.public.listPackages({ organizationId: orgId, sort: 'RATE_ASC' }),
      v2Phase04Client.public.getOrganizationBrand(orgId),
    ]);

    if (!res.ok) {
      setPackages([]);
      setError(res.error.message);
      setLoading(false);
      return;
    }

    setPackages(res.data);
    setBrand(brandResult.ok ? brandResult.data : null);
    if (!brandResult.ok && brandResult.error.code !== 'NOT_FOUND' && !res.data.length) {
      setError(brandResult.error.message);
    }
    setLoading(false);
  }, [orgId]);

  useEffect(() => {
    void loadOrganization();
  }, [loadOrganization]);

  const orgName = useMemo(() => {
    if (!brand && packages.length === 0) return null;
    return (
      formatCleanOrgName(brand?.name ?? packages[0]?.organizationName) ?? 'Tổ chức cho vay'
    );
  }, [brand, packages]);

  const stats = useMemo(() => {
    if (packages.length === 0) return null;
    return {
      lowestRate: Math.min(...packages.map((p) => p.annualInterestPct)),
      minAmount: Math.min(...packages.map((p) => p.minAmountVnd)),
      maxAmount: Math.max(...packages.map((p) => p.maxAmountVnd)),
      minTerm: Math.min(...packages.map((p) => p.minTermMonths)),
      maxTerm: Math.max(...packages.map((p) => p.maxTermMonths)),
    };
  }, [packages]);

  return (
    <PublicLayout>
      <div className="ft-ed-page">
        <section className="ft-ed-hero" aria-label="Thông tin tổ chức cho vay">
          <div className="ft-container">
            <Link to="/lenders" className="ft-ed-back-link">
              <ArrowLeft size={16} aria-hidden="true" />
              Quay lại danh sách tổ chức cho vay
            </Link>

            {loading ? (
              <LoadingState label="Đang tải thông tin tổ chức và các gói vay..." />
            ) : error ? (
              <ErrorState
                title="Chưa thể tải thông tin tổ chức"
                description={error}
                onRetry={loadOrganization}
              />
            ) : !orgName ? (
              <EmptyState
                title="Tổ chức hiện chưa có gói vay đang mở"
                description="Tổ chức này hiện chưa công bố gói vay công khai hoặc đang tạm dừng tiếp nhận hồ sơ mới."
                action={
                  <Link to="/loans" className="ft-ed-btn ft-ed-btn-emerald">
                    Xem danh mục gói vay khác
                  </Link>
                }
              />
            ) : (
              <div className="ft-ed-surface-card ft-ed-surface-card--accent ft-stack-md ft-ed-hero-animate">
                {brand?.coverUrl && <img className="ft-lp-detail-cover" src={brand.coverUrl} alt={`Ảnh bìa ${orgName}`} />}
                <div className="ft-row-between" style={{ gap: 12 }}>
                  <span
                    className="ft-row"
                    style={{
                      gap: 7,
                      fontSize: '0.875rem',
                      fontWeight: 600,
                      color: 'var(--ed-emerald)',
                    }}
                  >
                    <Building2 size={16} aria-hidden="true" />
                    Tổ chức cho vay đã xác minh
                  </span>
                  <Link
                    to={`/loans?organizationId=${encodeURIComponent(orgId ?? '')}`}
                    className="ft-ed-btn ft-ed-btn-surface ft-ed-btn-sm"
                  >
                    Lọc trong danh mục gói vay
                    <ArrowRight
                      size={15}
                      className="ft-ed-icon-shift"
                      aria-hidden="true"
                    />
                  </Link>
                </div>

                <div className="ft-lp-detail-identity">
                  {brand?.avatarUrl && <img src={brand.avatarUrl} alt={`Logo ${orgName}`} width={72} height={72} />}
                  <div>
                    <h1 className="ft-ed-h1">{orgName}</h1>
                    {brand?.kind && <span>{labelOrgKind(brand.kind)}</span>}
                  </div>
                </div>
                {brand?.shortDescription && <p>{brand.shortDescription}</p>}
                {brand?.detailedDescription && <p className="ft-lp-detail-description">{brand.detailedDescription}</p>}
                {(brand?.website || brand?.publicContact) && <dl className="ft-lp-detail-contact">
                  {brand.website && /^https?:\/\//i.test(brand.website) && <div>
                    <dt>Website chính thức</dt>
                    <dd><a href={brand.website} target="_blank" rel="noopener noreferrer">{brand.website}</a></dd>
                  </div>}
                  {brand.publicContact && <div><dt>Liên hệ công khai</dt><dd>{brand.publicContact}</dd></div>}
                </dl>}
                {!stats && <p>Tổ chức hiện chưa có gói vay đang mở.</p>}

                {stats && (
                  <dl className="ft-ed-metric-strip">
                    <div>
                      <dt>Lãi suất năm từ</dt>
                      <dd style={{ color: 'var(--ed-emerald)', fontSize: '1.75rem' }}>
                        {formatRateValue(stats.lowestRate)}%/năm
                      </dd>
                    </div>
                    <div>
                      <dt>Số gói đang mở</dt>
                      <dd>{packages.length} gói vay</dd>
                    </div>
                    <div>
                      <dt>Phạm vi hạn mức</dt>
                      <dd>
                        {formatCompactVnd(stats.minAmount)} –{' '}
                        {formatCompactVnd(stats.maxAmount)}
                      </dd>
                    </div>
                    <div>
                      <dt>Kỳ hạn hỗ trợ</dt>
                      <dd>
                        {stats.minTerm} – {stats.maxTerm} tháng
                      </dd>
                    </div>
                  </dl>
                )}
              </div>
            )}
          </div>
        </section>

        {!loading && !error && packages.length > 0 && (
          <section
            className="ft-ed-navy-band"
            aria-labelledby="org-packages-heading"
          >
            <div
              ref={listReveal.ref}
              className="ft-container"
              data-reveal-block="lender-packages"
              data-reveal-state={listReveal.state}
            >
              <div className="ft-ed-navy-band-head">
                <h2 id="org-packages-heading" className="ft-ed-h2">
                  Gói vay đang mở của {orgName}
                </h2>
                <Link to="/loans/compare" className="ft-ed-text-link">
                  So sánh gói vay
                  {selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              </div>

              <div className="ft-ed-cards-grid ft-ed-stagger-grid">
                {packages.map((pkg) => (
                  <V2PackageCard key={pkg.id} pkg={pkg} />
                ))}
              </div>

              {selectedIds.length > 0 && (
                <aside
                  className="ft-ed-compare-dock"
                  aria-label="Danh sách gói vay đang chọn so sánh"
                >
                  <div className="ft-row" style={{ gap: 10 }}>
                    <Scale size={18} aria-hidden="true" />
                    <p>
                      Đã chọn <strong>{selectedIds.length}/3</strong> gói vay để
                      so sánh.
                    </p>
                  </div>
                  <div className="ft-row" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className="ft-ed-btn ft-ed-btn-ghost ft-ed-btn-sm"
                      style={{ color: '#e2e8f0' }}
                      onClick={clearCompare}
                    >
                      <X size={15} aria-hidden="true" />
                      Bỏ chọn
                    </button>
                    <Link
                      to="/loans/compare"
                      className="ft-ed-btn ft-ed-btn-emerald ft-ed-btn-sm"
                    >
                      So sánh gói vay ({selectedIds.length})
                      <ArrowRight
                        size={15}
                        className="ft-ed-icon-shift"
                        aria-hidden="true"
                      />
                    </Link>
                  </div>
                </aside>
              )}
            </div>
          </section>
        )}
      </div>
    </PublicLayout>
  );
}
