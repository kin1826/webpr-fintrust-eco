import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Plus,
  Scale,
  Sparkles,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { useCompare } from '../../context/CompareContext';
import { useEditorialReveal } from '../../hooks/useEditorialReveal';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type {
  V2PackageComparison,
  V2PublicPackage,
} from '../../types/v2Phase04';
import { formatCompactVnd, formatVnd } from '../../utils/format';
import {
  REPAYMENT_LONG_LABEL,
  REPAYMENT_SHORT_LABEL,
  formatCleanOrgName,
  formatCleanPackageName,
  formatRateValue,
} from '../../utils/displayText';
import { filterComparePackages } from '../../utils/compare';
import { estimateV2Payment } from '../../utils/v2Estimator';
import { EmptyState, ErrorState, LoadingState } from '../../components/StateBlocks';
import { Badge } from '../../components/StatusBadge';

function isComparisonForPackageIds(
  value: unknown,
  requestedIds: string[],
): value is V2PackageComparison {
  if (!value || typeof value !== 'object') return false;
  const comparison = value as Partial<V2PackageComparison>;
  if (
    !Array.isArray(comparison.packages) ||
    comparison.packages.length !== requestedIds.length ||
    typeof comparison.explanation !== 'string' ||
    !comparison.explanation.trim() ||
    (comparison.source !== 'AI_PROVIDER' && comparison.source !== 'RULE_BASED')
  ) {
    return false;
  }

  return comparison.packages.every((pkg, index) => {
    if (!pkg || typeof pkg !== 'object') return false;
    const item = pkg as V2PackageComparison['packages'][number];
    return (
      item.id === requestedIds[index] &&
      typeof item.name === 'string' &&
      Number.isFinite(item.annualInterestPct) &&
      Number.isFinite(item.minAmountVnd) &&
      Number.isFinite(item.maxAmountVnd) &&
      Number.isFinite(item.minTermMonths) &&
      Number.isFinite(item.maxTermMonths)
    );
  });
}

export function ComparePackagesPage() {
  const {
    selectedIds,
    togglePackage,
    removePackage,
    pruneToValidIds,
    clearCompare,
  } = useCompare();
  const [publicPackages, setPublicPackages] = useState<V2PublicPackage[]>([]);
  const [removedCount, setRemovedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aiComparisonState, setAiComparisonState] = useState<{
    selectionKey: string;
    status: 'idle' | 'loading' | 'success' | 'error';
    result?: V2PackageComparison;
    message?: string;
  }>({ selectionKey: '', status: 'idle' });
  const compareRequestIdRef = useRef(0);

  const pickerReveal = useEditorialReveal(!loading && publicPackages.length);

  const loadComparison = useCallback(async () => {
    setLoading(true);
    setError(null);

    const res = await v2Phase04Client.public.listPackages({ sort: 'RATE_ASC' });
    if (!res.ok) {
      setError(res.error.message);
      setLoading(false);
      return;
    }

    setPublicPackages(res.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadComparison();
  }, [loadComparison]);

  useEffect(() => {
    if (loading || error) return;
    const validSet = new Set(publicPackages.map((p) => p.id));
    const removed = pruneToValidIds(validSet);
    if (removed.length > 0) {
      setRemovedCount((prev) => prev + removed.length);
    }
  }, [loading, error, publicPackages, pruneToValidIds]);

  const catalogPackages = useMemo(
    () => filterComparePackages(selectedIds, publicPackages).valid,
    [publicPackages, selectedIds],
  );
  const selectionKey = catalogPackages.map((pkg) => pkg.id).join('\u001f');
  const activeAiComparison =
    aiComparisonState.selectionKey === selectionKey &&
    aiComparisonState.status === 'success'
      ? aiComparisonState.result ?? null
      : null;
  const aiComparisonLoading =
    aiComparisonState.selectionKey === selectionKey &&
    aiComparisonState.status === 'loading';
  const aiComparisonError =
    aiComparisonState.selectionKey === selectionKey &&
    aiComparisonState.status === 'error'
      ? aiComparisonState.message ?? null
      : null;

  useEffect(() => {
    compareRequestIdRef.current += 1;
    setAiComparisonState({ selectionKey, status: 'idle' });
  }, [selectionKey]);

  const packages = useMemo(() => {
    if (!activeAiComparison) return catalogPackages;
    const comparisonById = new Map(
      activeAiComparison.packages.map((pkg) => [pkg.id, pkg]),
    );
    return catalogPackages.map((pkg) => {
      const comparisonPackage = comparisonById.get(pkg.id);
      return comparisonPackage ? { ...pkg, ...comparisonPackage } : pkg;
    });
  }, [activeAiComparison, catalogPackages]);

  const unselectedPackages = useMemo(() => {
    const chosen = new Set(packages.map((p) => p.id));
    return publicPackages.filter((p) => !chosen.has(p.id));
  }, [packages, publicPackages]);

  const lowestRate = useMemo(() => {
    if (packages.length < 2) return null;
    const min = Math.min(...packages.map((p) => p.annualInterestPct));
    const count = packages.filter((p) => p.annualInterestPct === min).length;
    return count < packages.length ? min : null;
  }, [packages]);

  // Tính khoản trả kỳ đầu tham khảo ở cùng một mức vay giao nhau nếu có, hoặc hạn mức tối thiểu của từng gói
  const commonReference = useMemo(() => {
    if (packages.length < 2) return null;
    const maxMinAmount = Math.max(...packages.map((p) => p.minAmountVnd));
    const minMaxAmount = Math.min(...packages.map((p) => p.maxAmountVnd));
    const maxMinTerm = Math.max(...packages.map((p) => p.minTermMonths));
    const minMaxTerm = Math.min(...packages.map((p) => p.maxTermMonths));
    if (maxMinAmount <= minMaxAmount && maxMinTerm <= minMaxTerm) {
      return { amountVnd: maxMinAmount, termMonths: maxMinTerm };
    }
    return null;
  }, [packages]);

  const handleAiCompare = async () => {
    const packageIds = catalogPackages.map((pkg) => pkg.id);
    if (packageIds.length < 2 || packageIds.length > 3) return;

    const requestId = ++compareRequestIdRef.current;
    const requestSelectionKey = selectionKey;
    setAiComparisonState({
      selectionKey: requestSelectionKey,
      status: 'loading',
    });

    let result: Awaited<
      ReturnType<typeof v2Phase04Client.public.comparePackages>
    >;
    try {
      result = await v2Phase04Client.public.comparePackages(packageIds);
    } catch {
      if (requestId === compareRequestIdRef.current) {
        setAiComparisonState({
          selectionKey: requestSelectionKey,
          status: 'error',
          message:
            'Không kết nối được dịch vụ so sánh. Bảng hiện tại vẫn được giữ lại; vui lòng thử lại.',
        });
      }
      return;
    }
    if (requestId !== compareRequestIdRef.current) return;

    if (!result.ok) {
      setAiComparisonState({
        selectionKey: requestSelectionKey,
        status: 'error',
        message:
          result.error.code === 'NOT_FOUND'
            ? 'Một gói đã bị ẩn hoặc không còn khả dụng. Danh sách gói đang được cập nhật; bảng hiện tại vẫn được giữ lại.'
            : result.error.message,
      });

      if (result.error.code === 'NOT_FOUND') {
        const catalogResult = await v2Phase04Client.public.listPackages({
          sort: 'RATE_ASC',
        });
        if (requestId !== compareRequestIdRef.current || !catalogResult.ok) {
          return;
        }
        const validIds = new Set(catalogResult.data.map((pkg) => pkg.id));
        const removed = pruneToValidIds(validIds);
        setPublicPackages(catalogResult.data);
        if (removed.length > 0) {
          setRemovedCount((prev) => prev + removed.length);
        }
      }
      return;
    }

    if (!isComparisonForPackageIds(result.data, packageIds)) {
      setAiComparisonState({
        selectionKey: requestSelectionKey,
        status: 'error',
        message:
          'Phản hồi so sánh không khớp với các gói đã chọn. Vui lòng thử lại.',
      });
      return;
    }

    setAiComparisonState({
      selectionKey: requestSelectionKey,
      status: 'success',
      result: result.data,
    });
  };

  return (
    <PublicLayout>
      <div className="ft-ed-page">
        <section className="ft-ed-hero" aria-labelledby="compare-page-title">
          <div className="ft-container">
            <Link to="/loans" className="ft-ed-back-link">
              <ArrowLeft size={16} aria-hidden="true" />
              Quay lại danh mục gói vay
            </Link>

            <div className="ft-row-between" style={{ gap: 16, alignItems: 'flex-end' }}>
              <div className="ft-ed-hero-animate">
                <h1 id="compare-page-title" className="ft-ed-h1">
                  So sánh gói vay
                </h1>
                <p className="ft-ed-lead">
                  Đặt lãi suất năm, hạn mức, kỳ hạn và phương thức trả nợ trên
                  cùng một hàng để đối chiếu tối đa 3 gói vay.
                </p>
              </div>

              <div className="ft-row" style={{ gap: 10 }}>
                {packages.length > 0 && (
                  <button
                    type="button"
                    className="ft-ed-btn ft-ed-btn-surface ft-ed-btn-sm"
                    onClick={() => {
                      setRemovedCount(0);
                      clearCompare();
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    Bỏ chọn tất cả
                  </button>
                )}
                {packages.length < 3 && (
                  <Link
                    to="/loans"
                    className="ft-ed-btn ft-ed-btn-emerald ft-ed-btn-sm"
                  >
                    <Plus size={15} aria-hidden="true" />
                    Chọn thêm từ danh mục
                  </Link>
                )}
              </div>
            </div>

            {removedCount > 0 && (
              <div
                className="ft-alert ft-alert-warning"
                role="status"
                style={{ marginTop: 18 }}
              >
                <AlertTriangle size={18} aria-hidden="true" />
                <span>
                  Đã gỡ <strong>{removedCount}</strong> gói vay không còn mở
                  đăng ký khỏi danh sách đối chiếu.
                </span>
              </div>
            )}
          </div>
        </section>

        <section className="ft-ed-navy-band" aria-label="Bảng đối chiếu gói vay">
          <div className="ft-container">
            {loading ? (
              <LoadingState label="Đang tải dữ liệu so sánh gói vay..." />
            ) : error ? (
              <ErrorState
                title="Chưa thể tải danh sách so sánh"
                description={error}
                onRetry={loadComparison}
              />
            ) : packages.length === 0 ? (
              <EmptyState
                title="Chưa có gói vay nào được chọn để so sánh"
                description="Chọn từ 2 đến 3 gói vay bên dưới hoặc từ Danh mục gói vay để xem bảng đối chiếu cạnh nhau."
                action={
                  <Link to="/loans" className="ft-ed-btn ft-ed-btn-emerald">
                    <Scale size={16} aria-hidden="true" />
                    Mở danh mục gói vay
                  </Link>
                }
              />
            ) : packages.length === 1 ? (
              <div className="ft-stack-md">
                <div className="ft-alert ft-alert-info" role="status">
                  <span>
                    Bạn đang chọn <strong>1 gói vay</strong>. Chọn thêm ít nhất{' '}
                    <strong>1 gói nữa</strong> ở danh sách bên dưới để bật
                    bảng so sánh theo từng hàng.
                  </span>
                </div>

                {packages.map((pkg) => {
                  const org = formatCleanOrgName(pkg.organizationName);
                  const title = formatCleanPackageName(pkg.name, org);
                  return (
                    <article
                      key={pkg.id}
                      className="ft-ed-surface-card ft-ed-surface-card--accent ft-stack-md"
                      style={{ maxWidth: 560 }}
                    >
                      <div className="ft-row-between">
                        {org ? (
                          <span className="ft-ed-pkg-org">{org}</span>
                        ) : (
                          <span />
                        )}
                        <span className="ft-ed-method-pill">
                          {REPAYMENT_SHORT_LABEL[pkg.repaymentMethod]}
                        </span>
                      </div>
                      <h2 className="ft-ed-h3">{title}</h2>
                      <dl className="ft-ed-pkg-metrics" style={{ margin: 0 }}>
                        <div className="ft-ed-pkg-rate">
                          <dt>Lãi suất năm</dt>
                          <dd>
                            {formatRateValue(pkg.annualInterestPct)}
                            <small>%/năm</small>
                          </dd>
                        </div>
                        <div>
                          <dt>Hạn mức vay</dt>
                          <dd>
                            {formatCompactVnd(pkg.minAmountVnd)} –{' '}
                            {formatCompactVnd(pkg.maxAmountVnd)}
                          </dd>
                        </div>
                        <div>
                          <dt>Kỳ hạn</dt>
                          <dd>
                            {pkg.minTermMonths}–{pkg.maxTermMonths} tháng
                          </dd>
                        </div>
                      </dl>
                      <div className="ft-row" style={{ gap: 10 }}>
                        <Link
                          to={`/loans/${encodeURIComponent(pkg.id)}`}
                          className="ft-ed-btn ft-ed-btn-emerald ft-ed-btn-sm"
                        >
                          Xem điều kiện vay
                        </Link>
                        <button
                          type="button"
                          className="ft-ed-btn ft-ed-btn-ghost ft-ed-btn-sm"
                          onClick={() => removePackage(pkg.id)}
                        >
                          <X size={15} aria-hidden="true" />
                          Bỏ chọn
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="ft-stack-md">
                {packages.length <= 3 && (
                  <section
                    className="ft-ed-surface-card ft-stack-sm"
                    aria-label="AI hỗ trợ so sánh gói vay"
                    aria-busy={aiComparisonLoading}
                  >
                  <div
                    className="ft-row-between"
                    style={{ flexWrap: 'wrap', gap: 10 }}
                  >
                    <div className="ft-row" style={{ gap: 8 }}>
                      <Sparkles
                        size={17}
                        color="var(--ft-primary)"
                        aria-hidden="true"
                      />
                      <strong>AI hỗ trợ so sánh</strong>
                    </div>
                    <button
                      type="button"
                      className="ft-ed-btn ft-ed-btn-emerald ft-ed-btn-sm"
                      disabled={aiComparisonLoading}
                      onClick={() => void handleAiCompare()}
                    >
                      <Sparkles size={15} aria-hidden="true" />
                      {aiComparisonLoading
                        ? 'Đang phân tích...'
                        : activeAiComparison
                          ? 'Phân tích lại'
                          : 'Tạo diễn giải'}
                    </button>
                  </div>

                  {aiComparisonLoading && (
                    <p role="status" style={{ margin: 0 }}>
                      Đang phân tích {packages.length} gói đã chọn...
                    </p>
                  )}
                  {aiComparisonError && (
                    <div
                      className="ft-alert ft-alert-warning"
                      role="alert"
                      style={{ margin: 0 }}
                    >
                      <AlertTriangle size={16} aria-hidden="true" />
                      <span>{aiComparisonError}</span>
                      <button
                        type="button"
                        className="ft-ed-btn ft-ed-btn-surface ft-ed-btn-sm"
                        disabled={aiComparisonLoading}
                        onClick={() => void handleAiCompare()}
                      >
                        Thử lại
                      </button>
                    </div>
                  )}
                  {activeAiComparison && (
                    <div className="ft-stack-xs" role="status" aria-live="polite">
                      <Badge
                        tone={
                          activeAiComparison.source === 'AI_PROVIDER'
                            ? 'success'
                            : 'neutral'
                        }
                      >
                        {`Nguồn: ${activeAiComparison.source}`}
                      </Badge>
                      <p style={{ margin: 0, whiteSpace: 'pre-line' }}>
                        {activeAiComparison.explanation}
                      </p>
                    </div>
                  )}
                  </section>
                )}

                <div
                  className="ft-ed-compare-wrap"
                  tabIndex={0}
                  aria-label="Bảng đối chiếu chi tiết các gói vay"
                >
                <table className="ft-ed-compare-table">
                  <caption className="sr-only">
                    So sánh {packages.length} gói vay theo lãi suất, hạn mức, kỳ
                    hạn và phương thức trả nợ
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Tiêu chí đối chiếu</th>
                      {packages.map((pkg) => {
                        const org = formatCleanOrgName(pkg.organizationName);
                        const title = formatCleanPackageName(pkg.name, org);
                        return (
                          <th key={pkg.id} scope="col">
                            <div className="ft-stack-sm" style={{ gap: 6 }}>
                              <div className="ft-row-between" style={{ alignItems: 'flex-start', gap: 8 }}>
                                <Link
                                  to={`/loans/${encodeURIComponent(pkg.id)}`}
                                  style={{
                                    color: 'var(--ed-ink)',
                                    fontSize: '1.05rem',
                                    fontWeight: 700,
                                    lineHeight: 1.3,
                                  }}
                                >
                                  {title}
                                </Link>
                                <button
                                  type="button"
                                  className="ft-ed-btn ft-ed-btn-ghost ft-ed-btn-sm"
                                  style={{
                                    minHeight: 32,
                                    padding: '0 8px',
                                  }}
                                  aria-label={`Bỏ gói ${title} khỏi so sánh`}
                                  onClick={() => removePackage(pkg.id)}
                                >
                                  <X size={15} aria-hidden="true" />
                                </button>
                              </div>
                              {org && (
                                <span
                                  style={{
                                    fontSize: '0.8125rem',
                                    fontWeight: 600,
                                    color: 'var(--ed-muted)',
                                  }}
                                >
                                  {org}
                                </span>
                              )}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">Lãi suất năm</th>
                      {packages.map((pkg) => {
                        const isLowest =
                          lowestRate !== null &&
                          pkg.annualInterestPct === lowestRate;
                        return (
                          <td key={pkg.id}>
                            <div className="ft-stack-sm" style={{ gap: 6 }}>
                              <div className="ft-ed-compare-rate">
                                {formatRateValue(pkg.annualInterestPct)}
                                <small>%/năm</small>
                              </div>
                              {isLowest && (
                                <span
                                  className="ft-ed-method-pill"
                                  style={{ alignSelf: 'flex-start' }}
                                >
                                  Lãi suất thấp nhất
                                </span>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <th scope="row">Hạn mức tối thiểu</th>
                      {packages.map((pkg) => (
                        <td key={pkg.id} className="tabular-nums">
                          <strong>{formatCompactVnd(pkg.minAmountVnd)}</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--ed-muted)' }}>
                            {formatVnd(pkg.minAmountVnd)}
                          </div>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">Hạn mức tối đa</th>
                      {packages.map((pkg) => (
                        <td key={pkg.id} className="tabular-nums">
                          <strong>{formatCompactVnd(pkg.maxAmountVnd)}</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--ed-muted)' }}>
                            {formatVnd(pkg.maxAmountVnd)}
                          </div>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">Kỳ hạn vay</th>
                      {packages.map((pkg) => (
                        <td key={pkg.id} className="tabular-nums" style={{ fontWeight: 600 }}>
                          {pkg.minTermMonths} – {pkg.maxTermMonths} tháng
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">Phương thức trả nợ</th>
                      {packages.map((pkg) => (
                        <td key={pkg.id}>
                          {REPAYMENT_LONG_LABEL[pkg.repaymentMethod]}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">
                        Khoản trả kỳ đầu tham khảo
                        {commonReference && (
                          <div
                            style={{
                              fontWeight: 500,
                              fontSize: '0.75rem',
                              marginTop: 4,
                            }}
                          >
                            Mức {formatCompactVnd(commonReference.amountVnd)} ·{' '}
                            {commonReference.termMonths} tháng
                          </div>
                        )}
                      </th>
                      {packages.map((pkg) => {
                        const refAmount =
                          commonReference?.amountVnd ?? pkg.minAmountVnd;
                        const refTerm =
                          commonReference?.termMonths ?? pkg.minTermMonths;
                        const est = estimateV2Payment(pkg, refAmount, refTerm);
                        return (
                          <td key={pkg.id} className="tabular-nums">
                            {est.ok ? (
                              <>
                                <strong>{formatVnd(est.data.firstMonthVnd)}</strong>
                                {!commonReference && (
                                  <div
                                    style={{
                                      fontSize: '0.75rem',
                                      color: 'var(--ed-muted)',
                                    }}
                                  >
                                    Theo {formatCompactVnd(refAmount)} / {refTerm}{' '}
                                    tháng
                                  </div>
                                )}
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <th scope="row">Hành động</th>
                      {packages.map((pkg) => (
                        <td key={pkg.id}>
                          <div className="ft-stack-sm">
                            <Link
                              to={`/loans/${encodeURIComponent(pkg.id)}`}
                              className="ft-ed-btn ft-ed-btn-surface ft-ed-btn-sm"
                            >
                              Xem điều kiện vay
                              <ArrowUpRight size={15} aria-hidden="true" />
                            </Link>
                            <Link
                              to={`/app-guide?packageId=${encodeURIComponent(pkg.id)}`}
                              className="ft-ed-btn ft-ed-btn-emerald ft-ed-btn-sm"
                            >
                              <Smartphone size={14} aria-hidden="true" />
                              Nộp hồ sơ trên iOS
                            </Link>
                          </div>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Chọn nhanh gói vay khác để thêm vào bảng so sánh ngay trên trang */}
        {!loading && !error && packages.length < 3 && unselectedPackages.length > 0 && (
          <section className="ft-ed-section" aria-labelledby="compare-picker-heading">
            <div
              ref={pickerReveal.ref}
              className="ft-container"
              data-reveal-block="compare-picker"
              data-reveal-state={pickerReveal.state}
            >
              <div className="ft-ed-navy-band-head ft-ed-scroll-item">
                <div>
                  <h2 id="compare-picker-heading" className="ft-ed-h2">
                    Chọn thêm gói để đối chiếu
                  </h2>
                  <p className="ft-ed-lead" style={{ marginTop: 6 }}>
                    Bạn có thể thêm tối đa {3 - packages.length} gói nữa vào
                    bảng so sánh ngay tại đây.
                  </p>
                </div>
              </div>

              <div className="ft-ed-cards-grid ft-ed-stagger-grid">
                {unselectedPackages.slice(0, 6).map((pkg) => {
                  const org = formatCleanOrgName(pkg.organizationName);
                  const title = formatCleanPackageName(pkg.name, org);
                  const chosen = selectedIds.includes(pkg.id);
                  return (
                    <article
                      key={pkg.id}
                      className="ft-ed-pkg-card ft-ed-scroll-item"
                      style={{ cursor: 'default' }}
                    >
                      <header>
                        <div className="ft-ed-pkg-head">
                          {org ? <p className="ft-ed-pkg-org">{org}</p> : <span />}
                          <span className="ft-ed-method-pill">
                            {REPAYMENT_SHORT_LABEL[pkg.repaymentMethod]}
                          </span>
                        </div>
                        <h3 className="ft-ed-pkg-title">{title}</h3>
                      </header>
                      <dl className="ft-ed-pkg-metrics">
                        <div className="ft-ed-pkg-rate">
                          <dt>Lãi suất năm</dt>
                          <dd>
                            {formatRateValue(pkg.annualInterestPct)}
                            <small>%/năm</small>
                          </dd>
                        </div>
                        <div>
                          <dt>Hạn mức vay</dt>
                          <dd>
                            {formatCompactVnd(pkg.minAmountVnd)} –{' '}
                            {formatCompactVnd(pkg.maxAmountVnd)}
                          </dd>
                        </div>
                        <div>
                          <dt>Kỳ hạn</dt>
                          <dd>
                            {pkg.minTermMonths}–{pkg.maxTermMonths} tháng
                          </dd>
                        </div>
                      </dl>
                      <div className="ft-ed-pkg-actions">
                        <Link
                          to={`/loans/${encodeURIComponent(pkg.id)}`}
                          className="ft-ed-text-link"
                          style={{ minHeight: 38 }}
                        >
                          Xem điều kiện vay
                        </Link>
                        <button
                          type="button"
                          className="ft-ed-compare-btn"
                          aria-pressed={chosen}
                          onClick={() => togglePackage(pkg.id)}
                        >
                          {chosen ? (
                            <Check size={15} aria-hidden="true" />
                          ) : (
                            <Plus size={15} aria-hidden="true" />
                          )}
                          {chosen ? 'Đã thêm' : 'Thêm so sánh'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        )}
      </div>
    </PublicLayout>
  );
}
