import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  Scale,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { useCompare } from '../../context/CompareContext';
import { useEditorialReveal } from '../../hooks/useEditorialReveal';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type { V2PublicPackage } from '../../types/v2Phase04';
import { formatCompactVnd, formatVnd } from '../../utils/format';
import { formatMinFhsLabel, getFhsBand } from '../../utils/fhsFloor';
import {
  REPAYMENT_EXPLANATION,
  REPAYMENT_LONG_LABEL,
  formatCleanOrgName,
  formatCleanPackageName,
  formatRateValue,
} from '../../utils/displayText';
import {
  estimateV2Payment,
  type V2PaymentEstimate,
} from '../../utils/v2Estimator';
import { FormField } from '../../components/FormField';
import { Badge } from '../../components/StatusBadge';
import { ErrorState, LoadingState } from '../../components/StateBlocks';

export function PackageDetailPage() {
  const { packageId } = useParams<{ packageId: string }>();
  const { isSelected, togglePackage, selectedIds } = useCompare();
  const [pkg, setPkg] = useState<V2PublicPackage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [amountInput, setAmountInput] = useState('');
  const [termInput, setTermInput] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<V2PaymentEstimate | null>(null);

  const detailReveal = useEditorialReveal(!loading && Boolean(pkg));

  const loadPackage = useCallback(async () => {
    if (!packageId) {
      setError('Không xác định được gói vay cần xem.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const res = await v2Phase04Client.public.getPackage(packageId);
    if (!res.ok) {
      setError(res.error.message);
      setPkg(null);
      setLoading(false);
      return;
    }

    const found = res.data;
    setPkg(found);
    setAmountInput(String(found.minAmountVnd));
    setTermInput(String(found.minTermMonths));
    setLoading(false);

    const initEst = estimateV2Payment(
      found,
      found.minAmountVnd,
      found.minTermMonths,
    );
    if (initEst.ok) {
      setEstimate(initEst.data);
    }
  }, [packageId]);

  useEffect(() => {
    void loadPackage();
  }, [loadPackage]);

  const recalculate = (
    targetPkg: V2PublicPackage,
    nextAmount: number,
    nextTerm: number,
  ) => {
    setFieldErrors({});
    setEstimateError(null);
    const res = estimateV2Payment(targetPkg, nextAmount, nextTerm);
    if (!res.ok) {
      setEstimate(null);
      setFieldErrors(res.fieldErrors);
      setEstimateError(res.message);
      return;
    }
    setEstimate(res.data);
  };

  const handleEstimateSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!pkg) return;
    recalculate(pkg, Number(amountInput), Number(termInput));
  };

  const organization = pkg ? formatCleanOrgName(pkg.organizationName) : null;
  const packageTitle = pkg
    ? formatCleanPackageName(pkg.name, organization)
    : 'Chi tiết gói vay';
  const selected = pkg ? isSelected(pkg.id) : false;

  const presetAmounts = pkg
    ? Array.from(
        new Set([
          pkg.minAmountVnd,
          Math.round((pkg.minAmountVnd + pkg.maxAmountVnd) / 2 / 1_000_000) *
            1_000_000,
          pkg.maxAmountVnd,
        ]),
      ).filter((v) => v >= pkg.minAmountVnd && v <= pkg.maxAmountVnd)
    : [];

  return (
    <PublicLayout>
      <div className="ft-ed-page">
        <section className="ft-ed-hero" aria-label="Thông tin gói vay">
          <div className="ft-container">
            <Link to="/loans" className="ft-ed-back-link">
              <ArrowLeft size={16} aria-hidden="true" />
              Quay lại danh sách gói vay
            </Link>

            {loading ? (
              <LoadingState label="Đang tải thông tin chi tiết gói vay..." />
            ) : error || !pkg ? (
              <ErrorState
                title="Gói vay hiện không khả dụng"
                description={
                  error ??
                  'Gói vay này hiện không còn mở đăng ký hoặc đang tạm dừng.'
                }
                onRetry={loadPackage}
              />
            ) : (
              <div className="ft-ed-detail-grid">
                {/* Cột trái: Thông tin gói và thông số chính trên nền lưới mở */}
                <article className="ft-ed-surface-card ft-ed-surface-card--accent ft-stack-md ft-ed-hero-animate">
                  <div className="ft-row-between" style={{ gap: 10 }}>
                    {organization ? (
                      <Link
                        to={`/lenders/${encodeURIComponent(pkg.organizationId)}`}
                        className="ft-row"
                        style={{
                          gap: 7,
                          fontSize: '0.9375rem',
                          fontWeight: 600,
                          color: 'var(--ed-muted)',
                        }}
                      >
                        <Building2 size={16} aria-hidden="true" />
                        {organization}
                      </Link>
                    ) : (
                      <span />
                    )}
                    <Badge tone="success">Đang mở đăng ký</Badge>
                  </div>

                  <h1 className="ft-ed-h1" style={{ fontSize: 'clamp(28px, 3.2vw, 42px)' }}>
                    {packageTitle}
                  </h1>

                  <dl className="ft-ed-metric-strip">
                    <div className="ft-ed-metric-hero">
                      <dt>Lãi suất năm</dt>
                      <dd>
                        {formatRateValue(pkg.annualInterestPct)}
                        <small>%/năm</small>
                      </dd>
                    </div>

                    <div>
                      <dt>Hạn mức vay</dt>
                      <dd>
                        {formatVnd(pkg.minAmountVnd)} –{' '}
                        {formatVnd(pkg.maxAmountVnd)}
                      </dd>
                    </div>

                    <div>
                      <dt>Kỳ hạn vay</dt>
                      <dd>
                        {pkg.minTermMonths} – {pkg.maxTermMonths} tháng
                      </dd>
                    </div>

                    <div>
                      <dt>Điểm sàn FHS tối thiểu</dt>
                      <dd>
                        {pkg.minFhs != null ? (
                          <>
                            {formatMinFhsLabel(pkg.minFhs)}{' '}
                            <span
                              style={{
                                fontSize: '0.8125rem',
                                fontWeight: 500,
                                color: 'var(--ed-muted)',
                              }}
                            >
                              ({getFhsBand(pkg.minFhs).label})
                            </span>
                            <div style={{ fontSize: '0.8125rem', color: 'var(--ed-muted)' }}>
                              Dưới điểm sàn vẫn được nộp và cần xét duyệt thủ công.
                            </div>
                          </>
                        ) : (
                          formatMinFhsLabel(null)
                        )}
                      </dd>
                    </div>

                    {pkg.productType && (
                      <div>
                        <dt>Loại gói vay</dt>
                        <dd>{pkg.productType}</dd>
                      </div>
                    )}

                    <div style={{ gridColumn: '1 / -1' }}>
                      <dt>Phương thức trả nợ</dt>
                      <dd>{REPAYMENT_LONG_LABEL[pkg.repaymentMethod]}</dd>
                    </div>

                    {pkg.conditions && (
                      <div style={{ gridColumn: '1 / -1' }}>
                        <dt>Điều kiện áp dụng</dt>
                        <dd>{pkg.conditions}</dd>
                      </div>
                    )}
                  </dl>

                  <div className="ft-row" style={{ gap: 10 }}>
                    <button
                      type="button"
                      className={`ft-ed-btn ft-ed-btn-sm ${
                        selected ? 'ft-ed-btn-navy' : 'ft-ed-btn-surface'
                      }`}
                      aria-pressed={selected}
                      onClick={() => togglePackage(pkg.id)}
                    >
                      {selected ? (
                        <Check size={15} aria-hidden="true" />
                      ) : (
                        <Scale size={15} aria-hidden="true" />
                      )}
                      {selected ? 'Đã chọn so sánh' : 'So sánh gói vay'}
                    </button>

                    {selectedIds.length >= 2 && (
                      <Link
                        to="/loans/compare"
                        className="ft-ed-text-link"
                      >
                        Mở bảng so sánh ({selectedIds.length})
                        <ArrowRight size={16} aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </article>

                {/* Cột phải: Công cụ ước tính */}
                <div className="ft-ed-estimator-wrap ft-ed-hero-animate ft-ed-hero-animate--delay-1">
                  <section
                    className="ft-ed-surface-card ft-stack-md"
                    aria-labelledby="estimator-heading"
                  >
                    <div className="ft-row" style={{ gap: 9 }}>
                      <Calculator
                        size={20}
                        color="var(--ed-emerald)"
                        aria-hidden="true"
                      />
                      <h2 id="estimator-heading" className="ft-ed-h3">
                        Ước tính khoản trả hàng tháng
                      </h2>
                    </div>

                    {presetAmounts.length > 1 && (
                      <div
                        className="ft-ed-chip-row"
                        aria-label="Chọn nhanh mức vay"
                      >
                        {presetAmounts.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className="ft-ed-chip tabular-nums"
                            aria-pressed={Number(amountInput) === preset}
                            onClick={() => {
                              setAmountInput(String(preset));
                              recalculate(pkg, preset, Number(termInput));
                            }}
                          >
                            {formatCompactVnd(preset)}
                          </button>
                        ))}
                      </div>
                    )}

                    <form
                      onSubmit={handleEstimateSubmit}
                      className="ft-stack-md"
                      noValidate
                    >
                      <FormField
                        label="Số tiền vay dự kiến (VND)"
                        required
                        helpText={`Trong khoảng ${formatVnd(pkg.minAmountVnd)} – ${formatVnd(pkg.maxAmountVnd)}`}
                        error={fieldErrors.amountVnd}
                      >
                        {(props) => (
                          <input
                            {...props}
                            type="number"
                            step={1_000_000}
                            className="ft-input tabular-nums"
                            value={amountInput}
                            onChange={(e) => setAmountInput(e.target.value)}
                          />
                        )}
                      </FormField>

                      <FormField
                        label="Kỳ hạn dự kiến (tháng)"
                        required
                        helpText={`Từ ${pkg.minTermMonths} đến ${pkg.maxTermMonths} tháng`}
                        error={fieldErrors.termMonths}
                      >
                        {(props) => (
                          <input
                            {...props}
                            type="number"
                            step={1}
                            className="ft-input tabular-nums"
                            value={termInput}
                            onChange={(e) => setTermInput(e.target.value)}
                          />
                        )}
                      </FormField>

                      {estimateError && (
                        <div className="ft-alert ft-alert-danger" role="alert">
                          <span>{estimateError}</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        className="ft-ed-btn ft-ed-btn-navy"
                        style={{ width: '100%' }}
                      >
                        Ước tính khoản trả
                      </button>
                    </form>

                    {estimate && (
                      <div
                        className="ft-ed-estimate-result"
                        aria-live="polite"
                      >
                        <div className="ft-ed-estimate-primary">
                          <span>
                            {estimate.repaymentMethod === 'EQUAL_PRINCIPAL'
                              ? 'Khoản trả kỳ đầu ước tính (cao nhất)'
                              : 'Khoản trả ước tính mỗi tháng'}
                          </span>
                          <strong>{formatVnd(estimate.firstMonthVnd)}</strong>
                        </div>

                        {estimate.repaymentMethod === 'EQUAL_PRINCIPAL' && (
                          <div className="ft-row-between">
                            <span style={{ color: 'var(--ed-muted)', fontSize: '0.875rem' }}>
                              Khoản trả kỳ cuối ước tính
                            </span>
                            <span className="tabular-nums" style={{ fontWeight: 600 }}>
                              {formatVnd(estimate.lastMonthVnd)}
                            </span>
                          </div>
                        )}

                        <div className="ft-row-between">
                          <span style={{ color: 'var(--ed-muted)', fontSize: '0.875rem' }}>
                            Tổng tiền lãi ước tính
                          </span>
                          <span className="tabular-nums" style={{ fontWeight: 600 }}>
                            {formatVnd(estimate.totalInterestVnd)}
                          </span>
                        </div>

                        <div className="ft-row-between">
                          <span style={{ color: 'var(--ed-muted)', fontSize: '0.875rem' }}>
                            Tổng số tiền dự kiến trả
                          </span>
                          <span className="tabular-nums" style={{ fontWeight: 700 }}>
                            {formatVnd(estimate.totalPaidVnd)}
                          </span>
                        </div>
                      </div>
                    )}

                    <p
                      style={{
                        margin: 0,
                        fontSize: '0.8125rem',
                        color: 'var(--ed-muted)',
                        lineHeight: 1.55,
                      }}
                    >
                      Lưu ý: Kết quả ước tính chỉ phục vụ tham khảo theo lãi
                      suất năm và phương thức trả nợ của gói vay, không phải cam
                      kết cấp tín dụng.
                    </p>
                  </section>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Section 2 xen kẽ: Phủ xanh nhạt mờ dần 2 mép — Điều kiện vay & Hành động nộp hồ sơ */}
        {!loading && !error && pkg && (
          <section
            className="ft-ed-navy-band"
            aria-labelledby="loan-conditions-heading"
          >
            <div
              ref={detailReveal.ref}
              className="ft-container ft-ed-detail-grid"
              data-reveal-block="package-detail"
              data-reveal-state={detailReveal.state}
            >
              <section className="ft-ed-surface-card ft-stack-md ft-ed-scroll-item">
                <h2 id="loan-conditions-heading" className="ft-ed-h2" style={{ fontSize: 'clamp(22px, 2vw, 28px)' }}>
                  Điều kiện và cách tính khoản vay
                </h2>

                <ul className="ft-ed-conditions-list">
                  <li>
                    <CheckCircle2 size={19} aria-hidden="true" />
                    <div>
                      <strong>Cách tính gốc và lãi</strong>
                      <p
                        style={{
                          margin: '4px 0 0',
                          color: 'var(--ed-muted)',
                          fontSize: '0.9375rem',
                        }}
                      >
                        {REPAYMENT_EXPLANATION[pkg.repaymentMethod]}
                      </p>
                    </div>
                  </li>

                  <li>
                    <CheckCircle2 size={19} aria-hidden="true" />
                    <div>
                      <strong>Phạm vi số tiền và kỳ hạn áp dụng</strong>
                      <p
                        style={{
                          margin: '4px 0 0',
                          color: 'var(--ed-muted)',
                          fontSize: '0.9375rem',
                        }}
                      >
                        Khoản vay áp dụng từ{' '}
                        <strong className="tabular-nums">
                          {formatVnd(pkg.minAmountVnd)}
                        </strong>{' '}
                        đến{' '}
                        <strong className="tabular-nums">
                          {formatVnd(pkg.maxAmountVnd)}
                        </strong>{' '}
                        với thời hạn trả từ{' '}
                        <strong className="tabular-nums">
                          {pkg.minTermMonths}
                        </strong>{' '}
                        đến{' '}
                        <strong className="tabular-nums">
                          {pkg.maxTermMonths} tháng
                        </strong>
                        .
                      </p>
                    </div>
                  </li>

                  <li>
                    <ShieldCheck size={19} aria-hidden="true" />
                    <div>
                      <strong>Vai trò thẩm định và cấp vốn</strong>
                      <p
                        style={{
                          margin: '4px 0 0',
                          color: 'var(--ed-muted)',
                          fontSize: '0.9375rem',
                        }}
                      >
                        {organization
                          ? `${organization} là đơn vị thẩm định hồ sơ và quyết định cấp vốn.`
                          : 'Tổ chức cung cấp gói vay là đơn vị thẩm định hồ sơ và quyết định cấp vốn.'}{' '}
                        Thông số gói vay tại thời điểm bạn nộp hồ sơ trên ứng
                        dụng FinTrust iOS sẽ được lưu cố định theo hồ sơ.
                      </p>
                    </div>
                  </li>
                </ul>
              </section>

              <section className="ft-ed-surface-card ft-stack-sm ft-ed-scroll-item">
                <h2 className="ft-ed-h3">Nộp hồ sơ trên ứng dụng iOS</h2>
                <p
                  style={{
                    margin: 0,
                    color: 'var(--ed-muted)',
                    fontSize: '0.9375rem',
                    lineHeight: 1.55,
                  }}
                >
                  Xác thực thông tin cá nhân, chọn đúng gói vay{' '}
                  <strong>{packageTitle}</strong> và theo dõi tiến độ xét duyệt
                  trực tiếp trên FinTrust iOS.
                </p>
                <div style={{ marginTop: 6 }}>
                  <Link
                    to={`/app-guide?packageId=${encodeURIComponent(pkg.id)}`}
                    className="ft-ed-btn ft-ed-btn-emerald ft-ed-btn-lg"
                    style={{ width: '100%' }}
                  >
                    <Smartphone size={18} aria-hidden="true" />
                    Xem hướng dẫn nộp hồ sơ trên iOS
                  </Link>
                </div>
              </section>
            </div>
          </section>
        )}
      </div>
    </PublicLayout>
  );
}
