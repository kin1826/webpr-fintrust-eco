import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  RotateCcw,
  Scale,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { useCompare } from '../../context/CompareContext';
import { useEditorialReveal } from '../../hooks/useEditorialReveal';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type {
  V2PublicCatalogQuery,
  V2PublicPackage,
  V2RepaymentMethod,
} from '../../types/v2Phase04';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { V2PackageCard } from '../../components/V2PackageCard';
import { EmptyState, ErrorState } from '../../components/StateBlocks';
import { formatCleanOrgName } from '../../utils/displayText';

export function MarketplacePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [qInput, setQInput] = useState(() => searchParams.get('q') ?? '');
  const [amountInput, setAmountInput] = useState(
    () => searchParams.get('amountVnd') ?? '',
  );
  const [termInput, setTermInput] = useState(
    () => searchParams.get('termMonths') ?? '',
  );
  const [maxRatePctInput, setMaxRatePctInput] = useState(
    () => searchParams.get('maxAnnualInterestPct') ?? '',
  );
  const [repaymentInput, setRepaymentInput] = useState<V2RepaymentMethod | ''>(
    () => {
      const r = searchParams.get('repaymentMethod');
      return r === 'AMORTIZED_FIXED' || r === 'EQUAL_PRINCIPAL' ? r : '';
    },
  );
  const [sortInput, setSortInput] = useState<
    'RATE_ASC' | 'AMOUNT_DESC' | 'NAME_ASC'
  >(() => {
    const s = searchParams.get('sort');
    if (s === 'AMOUNT_DESC' || s === 'NAME_ASC') return s;
    return 'RATE_ASC';
  });
  const [showAdvanced, setShowAdvanced] = useState(() =>
    Boolean(
      searchParams.get('amountVnd') ||
        searchParams.get('termMonths') ||
        searchParams.get('maxAnnualInterestPct') ||
        searchParams.get('repaymentMethod'),
    ),
  );

  const [packages, setPackages] = useState<V2PublicPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { selectedIds, clearCompare } = useCompare();
  const resultsReveal = useEditorialReveal(!loading && packages.length);

  // Đồng bộ ô tìm kiếm khi URL đổi (ví dụ điều hướng từ Trang chủ hoặc Back/Forward)
  useEffect(() => {
    setQInput(searchParams.get('q') ?? '');
    setAmountInput(searchParams.get('amountVnd') ?? '');
    setTermInput(searchParams.get('termMonths') ?? '');
    setMaxRatePctInput(searchParams.get('maxAnnualInterestPct') ?? '');
    const rep = searchParams.get('repaymentMethod');
    setRepaymentInput(
      rep === 'AMORTIZED_FIXED' || rep === 'EQUAL_PRINCIPAL' ? rep : '',
    );
    const sort = searchParams.get('sort');
    setSortInput(
      sort === 'AMOUNT_DESC' || sort === 'NAME_ASC' ? sort : 'RATE_ASC',
    );
  }, [searchParams]);

  const activeOrgId = searchParams.get('organizationId') ?? undefined;

  const buildQueryFromParams = useCallback((): V2PublicCatalogQuery => {
    const q = searchParams.get('q') ?? undefined;
    const amountRaw = searchParams.get('amountVnd');
    const termRaw = searchParams.get('termMonths');
    const rateRaw = searchParams.get('maxAnnualInterestPct');
    const repRaw = searchParams.get('repaymentMethod');
    const orgId = searchParams.get('organizationId') ?? undefined;
    const sortRaw = searchParams.get('sort');

    const amountVnd =
      amountRaw && Number(amountRaw) > 0 ? Number(amountRaw) : undefined;
    const termMonths =
      termRaw && Number(termRaw) > 0 ? Number(termRaw) : undefined;
    const maxAnnualInterestPct =
      rateRaw !== null && rateRaw !== '' && Number(rateRaw) >= 0
        ? Number(rateRaw)
        : undefined;
    const repaymentMethod =
      repRaw === 'AMORTIZED_FIXED' || repRaw === 'EQUAL_PRINCIPAL'
        ? repRaw
        : undefined;
    const sort =
      sortRaw === 'AMOUNT_DESC' || sortRaw === 'NAME_ASC'
        ? sortRaw
        : 'RATE_ASC';

    return {
      q,
      amountVnd,
      termMonths,
      maxAnnualInterestPct,
      repaymentMethod,
      organizationId: orgId,
      sort,
    };
  }, [searchParams]);

  const fetchMarketplace = useCallback(async () => {
    setLoading(true);
    setError(null);
    const query = buildQueryFromParams();
    const pkgRes = await v2Phase04Client.public.listPackages(query);

    if (!pkgRes.ok) {
      setError(pkgRes.error.message);
      setLoading(false);
      return;
    }
    setPackages(pkgRes.data);
    setLoading(false);
  }, [buildQueryFromParams]);

  useEffect(() => {
    void fetchMarketplace();
  }, [fetchMarketplace]);

  const applyFilters = (e?: FormEvent) => {
    if (e) e.preventDefault();
    const next = new URLSearchParams();
    if (qInput.trim()) next.set('q', qInput.trim());
    if (amountInput.trim() && Number(amountInput) > 0) {
      next.set('amountVnd', String(Math.round(Number(amountInput))));
    }
    if (termInput.trim() && Number(termInput) > 0) {
      next.set('termMonths', String(Math.round(Number(termInput))));
    }
    if (maxRatePctInput.trim() !== '' && Number(maxRatePctInput) >= 0) {
      next.set('maxAnnualInterestPct', String(Number(maxRatePctInput)));
    }
    if (repaymentInput) next.set('repaymentMethod', repaymentInput);
    if (activeOrgId) next.set('organizationId', activeOrgId);
    if (sortInput !== 'RATE_ASC') next.set('sort', sortInput);
    setSearchParams(next);
  };

  const resetFilters = () => {
    setQInput('');
    setAmountInput('');
    setTermInput('');
    setMaxRatePctInput('');
    setRepaymentInput('');
    setSortInput('RATE_ASC');
    setSearchParams(new URLSearchParams());
  };

  const clearOrgFilter = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('organizationId');
    setSearchParams(next);
  };

  const activeOrgName = useMemo(() => {
    if (!activeOrgId) return null;
    const match = packages.find((p) => p.organizationId === activeOrgId);
    return formatCleanOrgName(match?.organizationName) ?? 'Tổ chức đã chọn';
  }, [activeOrgId, packages]);

  const hasActiveFilters = Array.from(searchParams.keys()).length > 0;
  const activeAdvancedCount = [
    searchParams.get('amountVnd'),
    searchParams.get('termMonths'),
    searchParams.get('maxAnnualInterestPct'),
    searchParams.get('repaymentMethod'),
  ].filter(Boolean).length;

  return (
    <PublicLayout>
      <div className="ft-ed-page">
        <section className="ft-ed-hero" aria-labelledby="catalog-title">
          <div className="ft-container">
            <div className="ft-ed-hero-animate">
              <h1 id="catalog-title" className="ft-ed-h1">
                Danh mục gói vay
              </h1>
              <p className="ft-ed-lead">
                Tìm theo tên gói vay hoặc tổ chức cho vay, đối chiếu lãi suất
                năm, hạn mức và kỳ hạn trước khi xem chi tiết điều kiện vay.
              </p>
            </div>

            <form
              onSubmit={applyFilters}
              className="ft-ed-filter-shell ft-ed-hero-animate ft-ed-hero-animate--delay-1"
              style={{ marginTop: 22 }}
              role="search"
              aria-label="Tìm kiếm và lọc gói vay"
            >
              <label htmlFor="catalog-search-input" className="ft-ed-search-label">
                Tên gói vay hoặc tổ chức cho vay
              </label>
              <div className="ft-ed-search-bar">
                <Search size={20} aria-hidden="true" />
                <input
                  id="catalog-search-input"
                  type="search"
                  placeholder="Ví dụ: tiêu dùng, mua nhà, Hải Đăng..."
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="ft-ed-btn ft-ed-btn-emerald"
                >
                  Tìm gói vay
                  <ArrowRight
                    size={16}
                    className="ft-ed-icon-shift"
                    aria-hidden="true"
                  />
                </button>
              </div>

              <div className="ft-ed-filter-foot">
                <div className="ft-ed-chip-row">
                  <button
                    type="button"
                    className="ft-ed-chip"
                    aria-expanded={showAdvanced}
                    aria-controls="catalog-advanced-filters"
                    aria-pressed={showAdvanced || activeAdvancedCount > 0}
                    onClick={() => setShowAdvanced((prev) => !prev)}
                  >
                    <SlidersHorizontal size={15} aria-hidden="true" />
                    Bộ lọc chi tiết
                    {activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ''}
                  </button>

                  {activeOrgName && (
                    <button
                      type="button"
                      className="ft-ed-chip"
                      aria-pressed="true"
                      onClick={clearOrgFilter}
                    >
                      Tổ chức: {activeOrgName}
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}

                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="ft-ed-btn ft-ed-btn-ghost ft-ed-btn-sm"
                      onClick={resetFilters}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      Xóa bộ lọc
                    </button>
                  )}
                </div>

                <div className="ft-row" style={{ gap: 8 }}>
                  <label
                    htmlFor="catalog-sort-select"
                    style={{
                      fontSize: '0.875rem',
                      fontWeight: 600,
                      color: 'var(--ed-muted)',
                    }}
                  >
                    Sắp xếp
                  </label>
                  <select
                    id="catalog-sort-select"
                    className="ft-select"
                    style={{ width: 'auto', minWidth: 190 }}
                    value={sortInput}
                    onChange={(e) => {
                      const nextSort = e.target.value as
                        | 'RATE_ASC'
                        | 'AMOUNT_DESC'
                        | 'NAME_ASC';
                      setSortInput(nextSort);
                      const next = new URLSearchParams(searchParams);
                      if (nextSort === 'RATE_ASC') next.delete('sort');
                      else next.set('sort', nextSort);
                      setSearchParams(next);
                    }}
                  >
                    <option value="RATE_ASC">Lãi suất thấp đến cao</option>
                    <option value="AMOUNT_DESC">Hạn mức cao đến thấp</option>
                    <option value="NAME_ASC">Tên gói A đến Z</option>
                  </select>
                </div>
              </div>

              {showAdvanced && (
                <div
                  id="catalog-advanced-filters"
                  className="ft-ed-filter-grid"
                >
                  <FormField label="Số tiền cần vay (VND)">
                    {(props) => (
                      <input
                        {...props}
                        type="number"
                        min={0}
                        step={1_000_000}
                        className="ft-input tabular-nums"
                        placeholder="Ví dụ: 50000000"
                        value={amountInput}
                        onChange={(e) => setAmountInput(e.target.value)}
                      />
                    )}
                  </FormField>

                  <FormField label="Kỳ hạn mong muốn (tháng)">
                    {(props) => (
                      <input
                        {...props}
                        type="number"
                        min={1}
                        max={360}
                        className="ft-input tabular-nums"
                        placeholder="Ví dụ: 12"
                        value={termInput}
                        onChange={(e) => setTermInput(e.target.value)}
                      />
                    )}
                  </FormField>

                  <FormField label="Lãi suất tối đa (%/năm)">
                    {(props) => (
                      <input
                        {...props}
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        className="ft-input tabular-nums"
                        placeholder="Ví dụ: 13"
                        value={maxRatePctInput}
                        onChange={(e) => setMaxRatePctInput(e.target.value)}
                      />
                    )}
                  </FormField>

                  <FormField label="Phương thức trả nợ">
                    {(props) => (
                      <select
                        {...props}
                        className="ft-select"
                        value={repaymentInput}
                        onChange={(e) =>
                          setRepaymentInput(
                            e.target.value as V2RepaymentMethod | '',
                          )
                        }
                      >
                        <option value="">Tất cả phương thức</option>
                        <option value="AMORTIZED_FIXED">
                          Trả góp đều hàng tháng
                        </option>
                        <option value="EQUAL_PRINCIPAL">
                          Trả gốc đều, lãi giảm dần
                        </option>
                      </select>
                    )}
                  </FormField>
                </div>
              )}
            </form>
          </div>
        </section>

        <section
          className="ft-ed-navy-band"
          aria-labelledby="catalog-results-heading"
        >
          <div
            ref={resultsReveal.ref}
            className="ft-container"
            data-reveal-block="catalog-results"
            data-reveal-state={resultsReveal.state}
          >
            <div className="ft-ed-navy-band-head">
              <h2 id="catalog-results-heading" className="ft-ed-h2">
                {loading
                  ? 'Đang tải danh sách gói vay'
                  : error
                    ? 'Danh sách gói vay'
                    : `${packages.length} gói vay phù hợp`}
              </h2>
              <Link to="/loans/compare" className="ft-ed-text-link">
                So sánh gói vay
                {selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>

            <div aria-busy={loading}>
              {loading ? (
                <div
                  className="ft-ed-cards-grid"
                  role="status"
                  aria-label="Đang tải danh mục gói vay"
                >
                  {[1, 2, 3].map((idx) => (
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
                  title="Chưa thể tải danh mục gói vay"
                  description={error}
                  onRetry={fetchMarketplace}
                />
              ) : packages.length === 0 ? (
                <EmptyState
                  title="Chưa tìm thấy gói vay phù hợp"
                  description="Hãy thử từ khóa ngắn hơn, mở rộng hạn mức vay hoặc xem toàn bộ danh mục đang mở."
                  action={
                    <Button variant="primary" onClick={resetFilters}>
                      Xem toàn bộ gói vay
                    </Button>
                  }
                />
              ) : (
                <div className="ft-ed-cards-grid ft-ed-stagger-grid">
                  {packages.map((pkg) => (
                    <V2PackageCard key={pkg.id} pkg={pkg} />
                  ))}
                </div>
              )}
            </div>

            {selectedIds.length > 0 && (
              <aside
                className="ft-ed-compare-dock"
                aria-label="Danh sách gói vay đang chọn so sánh"
              >
                <div className="ft-row" style={{ gap: 10 }}>
                  <Scale size={18} aria-hidden="true" />
                  <p>
                    Đã chọn <strong>{selectedIds.length}/3</strong> gói vay.{' '}
                    <span className="ft-ed-compare-dock-hint">
                      {selectedIds.length < 2
                        ? 'Chọn thêm ít nhất 1 gói để đối chiếu trực tiếp.'
                        : 'Sẵn sàng đối chiếu lãi suất, hạn mức và kỳ hạn.'}
                    </span>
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
      </div>
    </PublicLayout>
  );
}
