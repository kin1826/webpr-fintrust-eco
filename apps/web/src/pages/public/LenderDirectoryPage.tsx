import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  RotateCcw,
  Search,
} from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { useEditorialReveal } from '../../hooks/useEditorialReveal';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type { V2PublicPackage } from '../../types/v2Phase04';
import { formatCompactVnd, normalizeVietnamese } from '../../utils/format';
import {
  REPAYMENT_SHORT_LABEL,
  formatCleanOrgName,
  formatRateValue,
} from '../../utils/displayText';
import { Button } from '../../components/Button';
import { EmptyState, ErrorState } from '../../components/StateBlocks';

interface PublicLenderSummary {
  id: string;
  displayName: string;
  packageCount: number;
  lowestRatePct: number;
  minAmountVnd: number;
  maxAmountVnd: number;
  minTermMonths: number;
  maxTermMonths: number;
  repaymentLabels: string[];
}

export function LenderDirectoryPage() {
  const [packages, setPackages] = useState<V2PublicPackage[]>([]);
  const [qInput, setQInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const listReveal = useEditorialReveal(!loading && packages.length);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError(null);
    const pkgRes = await v2Phase04Client.public.listPackages({
      sort: 'RATE_ASC',
    });

    if (!pkgRes.ok) {
      setError(pkgRes.error.message);
      setLoading(false);
      return;
    }

    setPackages(pkgRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const lenders = useMemo<PublicLenderSummary[]>(() => {
    const grouped = new Map<string, V2PublicPackage[]>();
    for (const pkg of packages) {
      const bucket = grouped.get(pkg.organizationId) ?? [];
      bucket.push(pkg);
      grouped.set(pkg.organizationId, bucket);
    }

    return Array.from(grouped.entries())
      .map(([orgId, orgPackages]) => {
        const displayName =
          formatCleanOrgName(orgPackages[0]?.organizationName) ??
          'Tổ chức cho vay';
        const lowestRatePct = Math.min(
          ...orgPackages.map((p) => p.annualInterestPct),
        );
        const minAmountVnd = Math.min(
          ...orgPackages.map((p) => p.minAmountVnd),
        );
        const maxAmountVnd = Math.max(
          ...orgPackages.map((p) => p.maxAmountVnd),
        );
        const minTermMonths = Math.min(
          ...orgPackages.map((p) => p.minTermMonths),
        );
        const maxTermMonths = Math.max(
          ...orgPackages.map((p) => p.maxTermMonths),
        );
        const repaymentLabels = Array.from(
          new Set(
            orgPackages.map((p) => REPAYMENT_SHORT_LABEL[p.repaymentMethod]),
          ),
        );

        return {
          id: orgId,
          displayName,
          packageCount: orgPackages.length,
          lowestRatePct,
          minAmountVnd,
          maxAmountVnd,
          minTermMonths,
          maxTermMonths,
          repaymentLabels,
        };
      })
      .sort((a, b) => a.lowestRatePct - b.lowestRatePct);
  }, [packages]);

  const filteredLenders = useMemo(() => {
    const needle = normalizeVietnamese(appliedQuery);
    if (!needle) return lenders;
    return lenders.filter((org) =>
      normalizeVietnamese(
        `${org.displayName} ${org.repaymentLabels.join(' ')}`,
      ).includes(needle),
    );
  }, [appliedQuery, lenders]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setAppliedQuery(qInput.trim());
  };

  const resetSearch = () => {
    setQInput('');
    setAppliedQuery('');
  };

  return (
    <PublicLayout>
      <div className="ft-ed-page">
        <section className="ft-ed-hero" aria-labelledby="lenders-title">
          <div className="ft-container">
            <div className="ft-row-between" style={{ gap: 16, alignItems: 'flex-end' }}>
              <div className="ft-ed-hero-animate">
                <h1 id="lenders-title" className="ft-ed-h1">
                  Tổ chức cho vay
                </h1>
                <p className="ft-ed-lead">
                  Các tổ chức tài chính đã được FinTrust xác minh và đang công
                  bố gói vay công khai. Chọn một tổ chức để xem toàn bộ điều
                  kiện vay hiện có.
                </p>
              </div>
              <Link
                to="/register"
                className="ft-ed-btn ft-ed-btn-surface ft-ed-btn-sm"
              >
                Đăng ký tổ chức cho vay
                <ArrowRight
                  size={15}
                  className="ft-ed-icon-shift"
                  aria-hidden="true"
                />
              </Link>
            </div>

            <form
              onSubmit={handleSearchSubmit}
              className="ft-ed-filter-shell ft-ed-hero-animate ft-ed-hero-animate--delay-1"
              style={{ marginTop: 22 }}
              role="search"
              aria-label="Tìm tổ chức cho vay"
            >
              <label
                htmlFor="lender-search-input"
                className="ft-ed-search-label"
              >
                Tên tổ chức cho vay
              </label>
              <div className="ft-ed-search-bar">
                <Search size={20} aria-hidden="true" />
                <input
                  id="lender-search-input"
                  type="search"
                  placeholder="Ví dụ: Hải Đăng, Mộc Ánh..."
                  value={qInput}
                  onChange={(e) => {
                    setQInput(e.target.value);
                    setAppliedQuery(e.target.value.trim());
                  }}
                />
                <button type="submit" className="ft-ed-btn ft-ed-btn-emerald">
                  Tìm tổ chức
                  <ArrowRight
                    size={16}
                    className="ft-ed-icon-shift"
                    aria-hidden="true"
                  />
                </button>
              </div>

              {appliedQuery && (
                <div className="ft-ed-filter-foot">
                  <button
                    type="button"
                    className="ft-ed-btn ft-ed-btn-ghost ft-ed-btn-sm"
                    onClick={resetSearch}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    Xóa từ khóa
                  </button>
                </div>
              )}
            </form>
          </div>
        </section>

        <section
          className="ft-ed-navy-band"
          aria-labelledby="lenders-list-heading"
        >
          <div
            ref={listReveal.ref}
            className="ft-container"
            data-reveal-block="lenders-list"
            data-reveal-state={listReveal.state}
          >
            <div className="ft-ed-navy-band-head">
              <h2 id="lenders-list-heading" className="ft-ed-h2">
                {loading
                  ? 'Đang tải danh sách tổ chức'
                  : error
                    ? 'Danh sách tổ chức cho vay'
                    : `${filteredLenders.length} tổ chức đang công bố gói vay`}
              </h2>
              <Link to="/loans" className="ft-ed-text-link">
                Xem tất cả gói vay
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>

            <div aria-busy={loading}>
              {loading ? (
                <div
                  className="ft-ed-cards-grid--2"
                  role="status"
                  aria-label="Đang tải danh sách tổ chức cho vay"
                >
                  {[1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="ft-ed-skeleton-card"
                      aria-hidden="true"
                    >
                      <span />
                      <span />
                      <span />
                      <span />
                    </div>
                  ))}
                </div>
              ) : error ? (
                <ErrorState
                  title="Chưa thể tải danh sách tổ chức cho vay"
                  description={error}
                  onRetry={loadDirectory}
                />
              ) : filteredLenders.length === 0 ? (
                <EmptyState
                  title="Không tìm thấy tổ chức phù hợp"
                  description="Thử tìm với từ khóa khác hoặc xem toàn bộ tổ chức đang mở gói vay."
                  action={
                    appliedQuery ? (
                      <Button variant="primary" onClick={resetSearch}>
                        Xem tất cả tổ chức
                      </Button>
                    ) : (
                      <Link to="/loans" className="ft-ed-btn ft-ed-btn-emerald">
                        Mở danh mục gói vay
                      </Link>
                    )
                  }
                />
              ) : (
                <div className="ft-ed-cards-grid--2 ft-ed-stagger-2">
                  {filteredLenders.map((org) => (
                    <article
                      key={org.id}
                      className="ft-ed-lender-card ft-ed-scroll-item"
                    >
                      <div className="ft-stack-sm">
                        <div className="ft-row-between">
                          <span
                            className="ft-row"
                            style={{
                              gap: 7,
                              fontSize: '0.8125rem',
                              fontWeight: 600,
                              color: 'var(--ed-muted)',
                            }}
                          >
                            <Building2 size={15} aria-hidden="true" />
                            Tổ chức đã xác minh
                          </span>
                          <span className="ft-ed-method-pill">
                            {org.packageCount} gói vay đang mở
                          </span>
                        </div>

                        <h3 className="ft-ed-h2" style={{ fontSize: '1.5rem' }}>
                          {org.displayName}
                        </h3>

                        <dl className="ft-ed-pkg-metrics" style={{ margin: '10px 0 0' }}>
                          <div className="ft-ed-pkg-rate">
                            <dt>Lãi suất năm từ</dt>
                            <dd>
                              {formatRateValue(org.lowestRatePct)}
                              <small>%/năm</small>
                            </dd>
                          </div>
                          <div>
                            <dt>Phạm vi hạn mức</dt>
                            <dd>
                              {formatCompactVnd(org.minAmountVnd)} –{' '}
                              {formatCompactVnd(org.maxAmountVnd)}
                            </dd>
                          </div>
                          <div>
                            <dt>Kỳ hạn hỗ trợ</dt>
                            <dd>
                              {org.minTermMonths}–{org.maxTermMonths} tháng
                            </dd>
                          </div>
                        </dl>
                      </div>

                      <div className="ft-ed-pkg-actions">
                        <Link
                          to={`/lenders/${encodeURIComponent(org.id)}`}
                          className="ft-ed-pkg-open-link"
                          aria-label={`Xem gói vay của ${org.displayName}`}
                        >
                          Xem gói vay của tổ chức
                          <ArrowUpRight size={18} aria-hidden="true" />
                        </Link>
                        <span
                          style={{
                            fontSize: '0.8125rem',
                            color: 'var(--ed-muted)',
                            position: 'relative',
                            zIndex: 2,
                          }}
                        >
                          {org.repaymentLabels.join(' · ')}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
}
