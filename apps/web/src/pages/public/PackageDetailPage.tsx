import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Calculator,
  CheckCircle2,
  Smartphone,
} from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { apiClient } from '../../services/apiClient';
import type { Estimate, PublicPackage } from '../../types/contracts';
import {
  formatAnnualRate,
  formatDate,
  formatVnd,
  labelOrgKind,
} from '../../utils/format';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { Badge } from '../../components/StatusBadge';
import { ErrorState, LoadingState } from '../../components/StateBlocks';

export function PackageDetailPage() {
  const { packageId } = useParams<{ packageId: string }>();
  const [pkg, setPkg] = useState<PublicPackage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Estimator state
  const [amountInput, setAmountInput] = useState('');
  const [termInput, setTermInput] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);

  const loadPackage = useCallback(async () => {
    if (!packageId) {
      setError('Thiếu mã gói vay.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const res = await apiClient.public.getPackage(packageId);
    if (!res.ok) {
      setError(res.error.message);
      setPkg(null);
      setLoading(false);
      return;
    }

    const found = res.data;
    setPkg(found);
    setAmountInput(String(found.terms.minAmountVnd));
    setTermInput(String(found.terms.minTermMonths));
    setLoading(false);

    const initEst = await apiClient.public.estimatePayment({
      packageId: found.id,
      amountVnd: found.terms.minAmountVnd,
      termMonths: found.terms.minTermMonths,
    });
    if (initEst.ok) {
      setEstimate(initEst.data);
    }
  }, [packageId]);

  useEffect(() => {
    void loadPackage();
  }, [loadPackage]);

  const handleEstimateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pkg) return;

    setFieldErrors({});
    setEstimateError(null);

    const parsedAmount = Number(amountInput);
    const parsedTerm = Number(termInput);

    const res = await apiClient.public.estimatePayment({
      packageId: pkg.id,
      amountVnd: parsedAmount,
      termMonths: parsedTerm,
    });

    if (!res.ok) {
      setEstimate(null);
      setFieldErrors(res.error.fieldErrors ?? {});
      setEstimateError(res.error.message);
      return;
    }

    setEstimate(res.data);
  };

  return (
    <PublicLayout>
      <div className="ft-container" style={{ paddingTop: 28 }}>
        <div className="ft-stack-lg">
          <div>
            <Link to="/loans" className="ft-btn ft-btn-ghost ft-btn-sm">
              <ArrowLeft size={16} aria-hidden="true" />
              Quay lại danh sách gói vay
            </Link>
          </div>

          {loading ? (
            <LoadingState label="Đang tải thông tin chi tiết gói vay..." />
          ) : error || !pkg ? (
            <ErrorState
              title="Gói vay không khả dụng"
              description={
                error ??
                'Không tìm thấy gói vay công khai hoặc tổ chức cung cấp đang tạm khóa.'
              }
              onRetry={loadPackage}
            />
          ) : (
            <div className="ft-grid ft-grid-2" style={{ alignItems: 'start' }}>
              {/* Left: Terms & Conditions */}
              <div className="ft-stack-md">
                <article className="ft-card ft-card-pad ft-stack-md">
                  <div className="ft-stack-sm">
                    <div className="ft-row-between">
                      <span
                        className="ft-row"
                        style={{
                          fontWeight: 600,
                          color: 'var(--ft-text-secondary)',
                        }}
                      >
                        <Building2 size={17} aria-hidden="true" />
                        {pkg.organization.name}
                      </span>
                      <Badge tone="neutral">
                        {labelOrgKind(pkg.organization.kind)}
                      </Badge>
                    </div>
                    <h1 style={{ margin: 0, fontSize: '1.625rem' }}>
                      {pkg.name}
                    </h1>
                    <p
                      style={{
                        margin: 0,
                        color: 'var(--ft-text-secondary)',
                      }}
                    >
                      {pkg.description}
                    </p>
                  </div>

                  <dl
                    style={{
                      margin: 0,
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      gap: 16,
                      padding: 16,
                      borderRadius: 'var(--ft-radius-md)',
                      backgroundColor: 'var(--ft-bg)',
                      border: '1px solid var(--ft-border)',
                    }}
                  >
                    <div>
                      <dt
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Lãi suất năm
                      </dt>
                      <dd
                        className="tabular-nums"
                        style={{
                          margin: 0,
                          fontSize: '1.25rem',
                          fontWeight: 700,
                          color: 'var(--ft-primary)',
                        }}
                      >
                        {formatAnnualRate(pkg.terms.annualRateBps)}
                      </dd>
                    </div>

                    <div>
                      <dt
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Phương thức trả
                      </dt>
                      <dd style={{ margin: 0, fontWeight: 600 }}>
                        Trả góp đều (dư nợ giảm dần)
                      </dd>
                    </div>

                    <div>
                      <dt
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Hạn mức vay
                      </dt>
                      <dd
                        className="tabular-nums"
                        style={{ margin: 0, fontWeight: 600 }}
                      >
                        {formatVnd(pkg.terms.minAmountVnd)} –{' '}
                        {formatVnd(pkg.terms.maxAmountVnd)}
                      </dd>
                    </div>

                    <div>
                      <dt
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Kỳ hạn vay
                      </dt>
                      <dd
                        className="tabular-nums"
                        style={{ margin: 0, fontWeight: 600 }}
                      >
                        {pkg.terms.minTermMonths} – {pkg.terms.maxTermMonths}{' '}
                        tháng
                      </dd>
                    </div>

                    <div>
                      <dt
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        FHS tối thiểu (minh họa)
                      </dt>
                      <dd
                        className="tabular-nums"
                        style={{ margin: 0, fontWeight: 600 }}
                      >
                        {pkg.terms.minFhs !== null
                          ? `${pkg.terms.minFhs} điểm`
                          : 'Không yêu cầu'}
                      </dd>
                    </div>

                    <div>
                      <dt
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Hiệu lực công bố
                      </dt>
                      <dd style={{ margin: 0, fontWeight: 600 }}>
                        {formatDate(pkg.publishedAt)} →{' '}
                        {formatDate(pkg.expiresAt)}
                      </dd>
                    </div>
                  </dl>

                  <div className="ft-stack-sm">
                    <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                      Điều kiện tham chiếu
                    </h2>
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: 0,
                        listStyle: 'none',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      {pkg.terms.conditions.map((cond) => (
                        <li key={cond} className="ft-row">
                          <CheckCircle2
                            size={16}
                            color="var(--ft-primary)"
                            aria-hidden="true"
                          />
                          <span>{cond}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div
                    style={{
                      paddingTop: 12,
                      borderTop: '1px solid var(--ft-border)',
                    }}
                  >
                    <p
                      style={{
                        margin: '0 0 8px',
                        fontSize: '0.875rem',
                        color: 'var(--ft-text-secondary)',
                      }}
                    >
                      Về tổ chức: {pkg.organization.summary}
                    </p>
                  </div>
                </article>
              </div>

              {/* Right: Estimator + CTA to iOS Guide */}
              <div className="ft-stack-md">
                <section
                  className="ft-card ft-card-pad ft-stack-md"
                  aria-labelledby="estimator-heading"
                >
                  <div className="ft-row">
                    <Calculator
                      size={20}
                      color="var(--ft-primary)"
                      aria-hidden="true"
                    />
                    <h2
                      id="estimator-heading"
                      style={{ margin: 0, fontSize: '1.25rem' }}
                    >
                      Ước tính khoản trả hàng tháng
                    </h2>
                  </div>

                  <form
                    onSubmit={handleEstimateSubmit}
                    className="ft-stack-md"
                    noValidate
                  >
                    <FormField
                      label="Số tiền vay dự kiến (VND)"
                      required
                      helpText={`Trong khoảng ${formatVnd(pkg.terms.minAmountVnd)} – ${formatVnd(pkg.terms.maxAmountVnd)}`}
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
                      helpText={`Từ ${pkg.terms.minTermMonths} đến ${pkg.terms.maxTermMonths} tháng`}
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

                    <Button type="submit" variant="secondary">
                      Tính khoản trả minh họa
                    </Button>
                  </form>

                  {estimate && (
                    <div
                      style={{
                        padding: 16,
                        borderRadius: 'var(--ft-radius-md)',
                        backgroundColor: 'var(--ft-mint-soft)',
                        border: '1px solid var(--ft-success-border)',
                      }}
                      className="ft-stack-sm"
                    >
                      <div className="ft-row-between">
                        <span style={{ color: 'var(--ft-text-secondary)' }}>
                          Trả góp ước tính mỗi tháng
                        </span>
                        <strong
                          className="tabular-nums"
                          style={{
                            fontSize: '1.25rem',
                            color: 'var(--ft-primary)',
                          }}
                        >
                          {formatVnd(estimate.monthlyVnd)}
                        </strong>
                      </div>
                      <div className="ft-row-between">
                        <span style={{ color: 'var(--ft-text-secondary)' }}>
                          Tổng tiền lãi minh họa
                        </span>
                        <span
                          className="tabular-nums"
                          style={{ fontWeight: 600 }}
                        >
                          {formatVnd(estimate.totalInterestVnd)}
                        </span>
                      </div>
                      <div className="ft-row-between">
                        <span style={{ color: 'var(--ft-text-secondary)' }}>
                          Tổng số tiền phải trả
                        </span>
                        <span
                          className="tabular-nums"
                          style={{ fontWeight: 600 }}
                        >
                          {formatVnd(estimate.totalPaidVnd)}
                        </span>
                      </div>
                    </div>
                  )}

                  <p
                    style={{
                      margin: 0,
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Lưu ý: Công cụ ước tính chỉ phục vụ tham khảo theo phương
                    thức trả góp đều, không dùng để đánh giá khả năng trả nợ hay
                    cam kết hạn mức cấp vốn.
                  </p>
                </section>

                <section className="ft-card ft-card-pad ft-stack-sm">
                  <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                    Sẵn sàng gửi hồ sơ mẫu?
                  </h2>
                  <p
                    style={{
                      margin: 0,
                      color: 'var(--ft-text-secondary)',
                      fontSize: '0.9375rem',
                    }}
                  >
                    Việc nộp hồ sơ vay được thực hiện trên ứng dụng iOS
                    Simulator của FinTrust để giữ đúng ngữ cảnh gói vay này.
                  </p>
                  <div>
                    <Link
                      to={`/app-guide?packageId=${encodeURIComponent(pkg.id)}`}
                      className="ft-btn ft-btn-primary ft-btn-lg"
                      style={{ width: '100%' }}
                    >
                      <Smartphone size={18} aria-hidden="true" />
                      Gửi hồ sơ trên ứng dụng iOS
                    </Link>
                  </div>
                </section>
              </div>
            </div>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
