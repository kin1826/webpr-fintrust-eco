import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RotateCcw, Scale, Search, SlidersHorizontal, X } from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { useCompare } from '../../context/CompareContext';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type {
  V2PublicCatalogQuery,
  V2PublicPackage,
  V2RepaymentMethod,
} from '../../types/v2Phase04';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { V2PackageCard } from '../../components/V2PackageCard';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/StateBlocks';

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

  const [packages, setPackages] = useState<V2PublicPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { selectedIds, clearCompare } = useCompare();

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

  const hasActiveFilters = Array.from(searchParams.keys()).length > 0;

  return (
    <PublicLayout>
      <div className="ft-container" style={{ paddingTop: 32 }}>
        <div className="ft-stack-lg">
          <div className="ft-stack-sm">
            <h1 style={{ margin: 0, fontSize: 'clamp(1.5rem, 3vw, 2rem)' }}>
              Thị trường gói vay công khai
            </h1>
            <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
              Chỉ hiển thị các phiên bản gói vay đã công bố từ những tổ chức cho
              vay đang hoạt động (<code>ACTIVE</code>). Bản nháp (<code>DRAFT</code>
              ) và tổ chức chưa duyệt không bao giờ xuất hiện tại đây.
            </p>
          </div>

          {/* Filter Form */}
          <form
            onSubmit={applyFilters}
            className="ft-card ft-card-pad ft-stack-md"
            aria-label="Bộ lọc tìm kiếm gói vay"
          >
            <div className="ft-row-between">
              <div className="ft-row">
                <SlidersHorizontal
                  size={18}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <strong>Tìm kiếm và lọc điều kiện</strong>
              </div>
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={resetFilters}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  Xóa bộ lọc
                </Button>
              )}
            </div>

            <div className="ft-grid ft-grid-3">
              <FormField label="Từ khóa (tên gói / tổ chức)">
                {(props) => (
                  <input
                    {...props}
                    type="search"
                    className="ft-input"
                    placeholder="Vd: kinh doanh, Minh An..."
                    value={qInput}
                    onChange={(e) => setQInput(e.target.value)}
                  />
                )}
              </FormField>

              <FormField label="Số tiền cần vay (VND)">
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min={0}
                    step={1_000_000}
                    className="ft-input tabular-nums"
                    placeholder="Vd: 50000000"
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
                    placeholder="Vd: 12"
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
                    placeholder="Vd: 13"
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
                      Trả góp đều (AMORTIZED_FIXED)
                    </option>
                    <option value="EQUAL_PRINCIPAL">
                      Trả gốc đều (EQUAL_PRINCIPAL)
                    </option>
                  </select>
                )}
              </FormField>

              <FormField label="Sắp xếp theo">
                {(props) => (
                  <select
                    {...props}
                    className="ft-select"
                    value={sortInput}
                    onChange={(e) =>
                      setSortInput(
                        e.target.value as
                          | 'RATE_ASC'
                          | 'AMOUNT_DESC'
                          | 'NAME_ASC',
                      )
                    }
                  >
                    <option value="RATE_ASC">Lãi suất thấp đến cao</option>
                    <option value="AMOUNT_DESC">Hạn mức cao đến thấp</option>
                    <option value="NAME_ASC">Tên gói A → Z</option>
                  </select>
                )}
              </FormField>
            </div>

            <div className="ft-row" style={{ justifyContent: 'flex-end' }}>
              <Button type="submit">
                <Search size={17} aria-hidden="true" />
                Áp dụng bộ lọc
              </Button>
            </div>
          </form>

          {/* Results Summary */}
          {!loading && !error && (
            <div className="ft-row-between">
              <p
                style={{
                  margin: 0,
                  color: 'var(--ft-text-secondary)',
                  fontSize: '0.9375rem',
                }}
              >
                Tìm thấy <strong>{packages.length}</strong> gói vay công khai phù
                hợp
              </p>
            </div>
          )}

          {/* Results List */}
          {loading ? (
            <LoadingState label="Đang tải danh sách gói vay công khai..." />
          ) : error ? (
            <ErrorState description={error} onRetry={fetchMarketplace} />
          ) : packages.length === 0 ? (
            <EmptyState
              title="Không có gói vay phù hợp bộ lọc"
              description="Thử mở rộng số tiền, kỳ hạn, hoặc xóa bộ lọc để xem toàn bộ gói đang công khai."
              action={
                <Button variant="primary" onClick={resetFilters}>
                  Xóa toàn bộ bộ lọc
                </Button>
              }
            />
          ) : (
            <div className="ft-grid ft-grid-3">
              {packages.map((pkg) => (
                <V2PackageCard key={pkg.id} pkg={pkg} />
              ))}
            </div>
          )}

          {/* Compare Tray */}
          {selectedIds.length > 0 && (
            <aside
              className="ft-compare-tray"
              aria-label="Khay chọn gói so sánh"
            >
              <div className="ft-row">
                <Scale size={18} aria-hidden="true" />
                <span>
                  Đã chọn <strong>{selectedIds.length}/3</strong> gói để so
                  sánh
                </span>
                <span style={{ fontSize: '0.8125rem', color: '#cbd5e1' }}>
                  {selectedIds.length < 2
                    ? '(Chọn thêm ít nhất 1 gói nữa để so sánh đối chiếu)'
                    : '(Sẵn sàng đối chiếu theo cột lãi suất & hạn mức)'}
                </span>
              </div>
              <div className="ft-row">
                <Button
                  variant="ghost"
                  size="sm"
                  style={{ color: '#e2e8f0' }}
                  onClick={clearCompare}
                >
                  <X size={15} aria-hidden="true" />
                  Bỏ chọn
                </Button>
                <Link
                  to="/loans/compare"
                  className="ft-btn ft-btn-primary ft-btn-sm"
                >
                  Xem so sánh ({selectedIds.length})
                </Link>
              </div>
            </aside>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
