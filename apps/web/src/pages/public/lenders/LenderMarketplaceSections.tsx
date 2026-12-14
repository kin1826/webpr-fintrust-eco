import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  BadgeCheck,
  Building2,
  Landmark,
  Package,
  Percent,
  RotateCcw,
  Search,
  Wallet,
} from 'lucide-react';
import { Button } from '../../../components/Button';
import { EmptyState, ErrorState } from '../../../components/StateBlocks';
import { formatRateValue } from '../../../utils/displayText';
import { formatCompactVnd, labelOrgKind } from '../../../utils/format';
import {
  getOrgCoverVariant,
  type LenderFilterState,
  type LenderSortOption,
  type PlatformPublicStats,
  type PublicLenderSummary,
} from './lendersData';

function useStatCountUp(target: number | null, durationMs = 500): number | null {
  const [val, setVal] = useState<number | null>(target);

  useEffect(() => {
    if (target === null) {
      setVal(null);
      return;
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || target <= 0) {
      setVal(target);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(target * eased));
      if (p < 1) rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return val;
}

function DefaultOrgCover({
  orgId,
  displayName,
}: {
  orgId: string;
  displayName: string;
}) {
  const variant = getOrgCoverVariant(orgId);
  const palettes = [
    { bg: '#142638', wave1: '#047857', wave2: '#34D399' },
    { bg: '#00664F', wave1: '#142638', wave2: '#A7F3D0' },
    { bg: '#1B3650', wave1: '#00664F', wave2: '#6EE7B7' },
  ];
  const p = palettes[variant];
  return (
    <svg
      className="ft-lp-org-cover-visual"
      viewBox="0 0 400 150"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={`Ảnh bìa nhận diện ${displayName}`}
    >
      <rect width="400" height="150" fill={p.bg} />
      <path
        d="M0 112 C95 72, 195 142, 315 86 C355 68, 382 54, 400 44 L400 150 L0 150 Z"
        fill={p.wave1}
        opacity="0.55"
      />
      <path
        d="M90 150 C175 112, 265 130, 400 72 L400 150 Z"
        fill={p.wave2}
        opacity="0.28"
      />
      <circle cx="348" cy="36" r="24" fill="#FFFFFF" opacity="0.08" />
    </svg>
  );
}

export function LendersHeroSection({
  onExploreClick,
}: {
  onExploreClick: () => void;
}) {
  return (
    <section className="ft-lp-hero" aria-labelledby="lenders-hero-title">
      <div className="ft-container">
        <div className="ft-lp-hero-grid">
          <div className="ft-ed-hero-animate">
            <span className="ft-lp-eyebrow">Hệ sinh thái tài chính FinTrust</span>
            <h1 id="lenders-hero-title" className="ft-lp-hero-title">
              Kết nối người vay với tổ chức cho vay uy tín.
            </h1>
            <p className="ft-lp-hero-desc">
              Khám phá các tổ chức cho vay được FinTrust xác minh, tìm hiểu điều
              kiện vay minh bạch và lựa chọn giải pháp phù hợp với nhu cầu tài
              chính của bạn. Cùng FinTrust xây dựng hệ sinh thái tài chính minh
              bạch, kết nối người vay và các tổ chức tài chính.
            </p>
            <div className="ft-lp-hero-actions">
              <button
                type="button"
                className="ft-ed-btn ft-ed-btn-emerald"
                onClick={onExploreClick}
              >
                <ArrowDown size={16} aria-hidden="true" />
                Khám phá tổ chức
              </button>
              <Link to="/register" className="ft-ed-btn ft-ed-btn-surface">
                Đăng ký tổ chức cho vay
                <ArrowRight
                  size={16}
                  className="ft-ed-icon-shift"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </div>

          <div className="ft-lp-hero-visual">
            <img
              src="/images/lenders-hero-buildings.svg"
              width={600}
              height={460}
              fetchPriority="high"
              alt="Minh họa cụm tòa nhà tổ chức tài chính hiện đại trong hệ sinh thái FinTrust"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

export function PlatformStatisticsBand({
  stats,
  loading,
}: {
  stats: PlatformPublicStats;
  loading: boolean;
}) {
  const orgCount = useStatCountUp(loading ? null : stats.verifiedOrganizations);
  const pkgCount = useStatCountUp(loading ? null : stats.publishedPackages);

  return (
    <section
      className="ft-lp-stats-band"
      aria-label="Thống kê công khai nền tảng FinTrust"
    >
      <div className="ft-container">
        <div className="ft-lp-stats-grid">
          <div className="ft-lp-stat-item">
            <div className="ft-lp-stat-icon">
              <Landmark size={20} aria-hidden="true" />
            </div>
            <div>
              <div className="ft-lp-stat-value">
                {loading || orgCount === null ? '—' : orgCount}
              </div>
              <div className="ft-lp-stat-label">Tổ chức đã xác minh</div>
            </div>
          </div>

          <div className="ft-lp-stat-item">
            <div className="ft-lp-stat-icon">
              <Package size={20} aria-hidden="true" />
            </div>
            <div>
              <div className="ft-lp-stat-value">
                {loading || pkgCount === null ? '—' : pkgCount}
              </div>
              <div className="ft-lp-stat-label">Gói vay đang công bố</div>
            </div>
          </div>

          <div className="ft-lp-stat-item">
            <div className="ft-lp-stat-icon">
              <Percent size={20} aria-hidden="true" />
            </div>
            <div>
              <div className="ft-lp-stat-value">
                {loading || stats.lowestRatePct === null
                  ? '—'
                  : `${formatRateValue(stats.lowestRatePct)}%/năm`}
              </div>
              <div className="ft-lp-stat-label">Lãi suất năm thấp nhất</div>
            </div>
          </div>

          <div className="ft-lp-stat-item">
            <div className="ft-lp-stat-icon">
              <Wallet size={20} aria-hidden="true" />
            </div>
            <div>
              <div className="ft-lp-stat-value">
                {loading || stats.highestLimitVnd === null
                  ? '—'
                  : formatCompactVnd(stats.highestLimitVnd)}
              </div>
              <div className="ft-lp-stat-label">Hạn mức công bố tối đa</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function OrganizationBrandCard({ org }: { org: PublicLenderSummary }) {
  return (
    <article className="ft-lp-org-card ft-ed-scroll-item">
      <div className="ft-lp-org-cover">
        {org.profile?.coverUrl ? (
          <img
            src={org.profile?.coverUrl}
            alt={`Ảnh bìa ${org.displayName}`}
            className="ft-lp-org-cover-visual"
            loading="lazy"
            width={400}
            height={150}
          />
        ) : (
          <DefaultOrgCover orgId={org.id} displayName={org.displayName} />
        )}
      </div>

      <div className="ft-lp-org-body">
        <div className="ft-lp-org-avatar-row">
          <div className="ft-lp-org-avatar">
            {org.profile?.avatarUrl ? (
              <img
                src={org.profile?.avatarUrl}
                alt={`Logo ${org.displayName}`}
                loading="lazy"
                width={60}
                height={60}
              />
            ) : (
              <span className="ft-lp-org-avatar-fallback" aria-hidden="true">
                {org.initials}
              </span>
            )}
          </div>

          <span className="ft-lp-verified-pill">
            <BadgeCheck size={14} aria-hidden="true" />
            Đã xác minh
          </span>
        </div>

        <h3 className="ft-lp-org-name">{org.displayName}</h3>
        {org.profile?.kind && (
          <span className="ft-lp-org-metric-lbl">{labelOrgKind(org.profile.kind)}</span>
        )}
        <p className="ft-lp-org-desc">
          {org.profile?.shortDescription || org.summaryDescription}
        </p>

        <div className="ft-lp-org-metrics">
          <div>
            <div className="ft-lp-org-metric-lbl">Gói vay đang mở</div>
            <div className="ft-lp-org-metric-val">{org.packageCount} gói</div>
          </div>
          <div>
            <div className="ft-lp-org-metric-lbl">Lãi suất từ</div>
            <div className="ft-lp-org-metric-val is-rate">
              {formatRateValue(org.lowestRatePct)}%/năm
            </div>
          </div>
          <div>
            <div className="ft-lp-org-metric-lbl">Hạn mức</div>
            <div className="ft-lp-org-metric-val">
              {formatCompactVnd(org.minAmountVnd)} –{' '}
              {formatCompactVnd(org.maxAmountVnd)}
            </div>
          </div>
          <div>
            <div className="ft-lp-org-metric-lbl">Kỳ hạn</div>
            <div className="ft-lp-org-metric-val">
              {org.minTermMonths}–{org.maxTermMonths} tháng
            </div>
          </div>
        </div>

        <Link
          to={`/lenders/${encodeURIComponent(org.id)}`}
          className="ft-lp-org-cta"
          aria-label={`Xem tổ chức và gói vay của ${org.displayName}`}
        >
          <span>Xem tổ chức và gói vay</span>
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export function LenderMarketplaceSection({
  lenders,
  totalCount,
  loading,
  error,
  filters,
  onChangeFilters,
  onResetFilters,
  onRetry,
}: {
  lenders: PublicLenderSummary[];
  totalCount: number;
  loading: boolean;
  error: string | null;
  filters: LenderFilterState;
  onChangeFilters: (patch: Partial<LenderFilterState>) => void;
  onResetFilters: () => void;
  onRetry: () => void;
}) {
  const [searchInput, setSearchInput] = useState(filters.query);

  useEffect(() => {
    setSearchInput(filters.query);
  }, [filters.query]);

  const hasActiveFilters = Boolean(
    filters.query ||
      filters.maxRatePct ||
      filters.minAmountM ||
      filters.repaymentMethod ||
      filters.sort !== 'RATE_ASC',
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onChangeFilters({ query: searchInput.trim() });
  };

  return (
    <section
      id="lenders-marketplace"
      className="ft-lp-marketplace"
      aria-labelledby="lenders-marketplace-title"
    >
      <div className="ft-container">
        <div className="ft-lp-section-head">
          <div>
            <h2 id="lenders-marketplace-title" className="ft-lp-section-title">
              Tìm tổ chức phù hợp với bạn
            </h2>
            <p className="ft-lp-section-sub">
              Khám phá các tổ chức cho vay được xác minh, tìm hiểu điều kiện và
              lựa chọn gói vay phù hợp với nhu cầu tài chính.
            </p>
          </div>
          <Link to="/loans" className="ft-ed-text-link">
            Xem tất cả gói vay
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>

        {/* Search & Filter Panel (clean white surface, zero city backdrop) */}
        <form
          onSubmit={handleSubmit}
          className="ft-lp-search-panel"
          role="search"
          aria-label="Tìm kiếm và lọc tổ chức cho vay"
        >
          <div className="ft-lp-search-row">
            <Search size={19} color="#64748B" aria-hidden="true" />
            <input
              id="lender-marketplace-search"
              type="search"
              aria-label="Tìm theo tên tổ chức hoặc tên gói vay"
              placeholder="Tìm theo tên tổ chức, tên gói vay hoặc phương thức trả nợ..."
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                onChangeFilters({ query: e.target.value.trim() });
              }}
            />
            {searchInput && (
              <button
                type="button"
                className="ft-btn ft-btn-ghost ft-btn-sm"
                onClick={() => {
                  setSearchInput('');
                  onChangeFilters({ query: '' });
                }}
              >
                Xóa
              </button>
            )}
            <button type="submit" className="ft-btn ft-btn-primary ft-btn-sm">
              Tìm kiếm
            </button>
          </div>

          <div className="ft-lp-filter-bar">
            <label className="ft-lp-filter-field">
              <span>Lãi suất năm tối đa</span>
              <select
                value={filters.maxRatePct}
                onChange={(e) =>
                  onChangeFilters({ maxRatePct: e.target.value })
                }
              >
                <option value="">Tất cả mức lãi suất</option>
                <option value="12">Từ 12%/năm trở xuống</option>
                <option value="15">Từ 15%/năm trở xuống</option>
                <option value="18">Từ 18%/năm trở xuống</option>
              </select>
            </label>

            <label className="ft-lp-filter-field">
              <span>Hạn mức hỗ trợ từ</span>
              <select
                value={filters.minAmountM}
                onChange={(e) =>
                  onChangeFilters({ minAmountM: e.target.value })
                }
              >
                <option value="">Mọi hạn mức</option>
                <option value="50">Từ 50 triệu trở lên</option>
                <option value="100">Từ 100 triệu trở lên</option>
                <option value="200">Từ 200 triệu trở lên</option>
              </select>
            </label>

            <label className="ft-lp-filter-field">
              <span>Phương thức trả nợ</span>
              <select
                value={filters.repaymentMethod}
                onChange={(e) =>
                  onChangeFilters({
                    repaymentMethod: e.target.value as
                      | ''
                      | 'AMORTIZED_FIXED'
                      | 'EQUAL_PRINCIPAL',
                  })
                }
              >
                <option value="">Tất cả phương thức</option>
                <option value="EQUAL_PRINCIPAL">Trả gốc đều</option>
                <option value="AMORTIZED_FIXED">Trả góp đều</option>
              </select>
            </label>

            <label className="ft-lp-filter-field">
              <span>Sắp xếp kết quả</span>
              <select
                value={filters.sort}
                onChange={(e) =>
                  onChangeFilters({ sort: e.target.value as LenderSortOption })
                }
              >
                <option value="RATE_ASC">Lãi suất thấp nhất</option>
                <option value="PACKAGES_DESC">Nhiều gói vay nhất</option>
                <option value="LIMIT_DESC">Hạn mức cao nhất</option>
                <option value="NAME_ASC">Tên tổ chức (A–Z)</option>
              </select>
            </label>

            {hasActiveFilters && (
              <button
                type="button"
                className="ft-btn ft-btn-outline ft-btn-sm"
                style={{ height: 40 }}
                onClick={onResetFilters}
              >
                <RotateCcw size={14} aria-hidden="true" />
                Đặt lại
              </button>
            )}
          </div>
        </form>

        {/* Results summary */}
        {!loading && !error && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 16,
              fontSize: '0.875rem',
              color: '#475569',
            }}
          >
            <span>
              Hiển thị <strong>{lenders.length}</strong> / {totalCount} tổ chức
              đang công bố gói vay công khai
            </span>
          </div>
        )}

        {/* Organization Grid */}
        <div aria-busy={loading}>
          {loading ? (
            <div
              className="ft-lp-org-grid"
              role="status"
              aria-label="Đang tải danh sách tổ chức cho vay"
            >
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="ft-ed-skeleton-card"
                  style={{ minHeight: 340 }}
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
              onRetry={onRetry}
            />
          ) : lenders.length === 0 ? (
            <EmptyState
              title="Không tìm thấy tổ chức phù hợp"
              description="Thử nới lỏng điều kiện lọc hoặc đặt lại bộ lọc để xem toàn bộ tổ chức đang mở gói vay."
              action={
                hasActiveFilters ? (
                  <Button variant="primary" onClick={onResetFilters}>
                    Đặt lại bộ lọc
                  </Button>
                ) : (
                  <Link to="/loans" className="ft-ed-btn ft-ed-btn-emerald">
                    <Building2 size={16} aria-hidden="true" />
                    Xem danh mục gói vay
                  </Link>
                )
              }
            />
          ) : (
            <div className="ft-lp-org-grid">
              {lenders.map((org) => (
                <OrganizationBrandCard key={org.id} org={org} />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
