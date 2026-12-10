import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  Gauge,
  History,
  Package,
  RefreshCw,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { Badge } from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type {
  V2FhsFloorSuggestion,
  V2ManagedPackageVersion,
  V2PackageVersionInput,
  V2PublicPackage,
  V2RepaymentMethod,
} from '../../types/v2Phase04';
import {
  formatMinFhsLabel,
  getFhsBand,
  getFloorSourceLabel,
} from '../../utils/fhsFloor';
import { formatVnd } from '../../utils/format';

const REPAYMENT_LABELS: Record<V2RepaymentMethod, string> = {
  AMORTIZED_FIXED: 'Trả góp đều hàng tháng',
  EQUAL_PRINCIPAL: 'Trả gốc đều, lãi giảm dần',
};

interface FloorConfirmationState {
  confirmed: boolean;
  paramsKey: string;
  minFhsValue: string;
}

export function LenderPackagesPanel() {
  const { pushToast } = useToast();
  const { packageId: routePackageId } = useParams();

  const [versions, setVersions] = useState<V2ManagedPackageVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  // Draft form state
  const [targetPackageId, setTargetPackageId] = useState<string>(
    routePackageId ?? '',
  );
  const [name, setName] = useState('');
  const [productType, setProductType] = useState('');
  const [minAmountVnd, setMinAmountVnd] = useState('20000000');
  const [maxAmountVnd, setMaxAmountVnd] = useState('300000000');
  const [minTermMonths, setMinTermMonths] = useState('6');
  const [maxTermMonths, setMaxTermMonths] = useState('36');
  const [annualInterestPct, setAnnualInterestPct] = useState('11.5');
  const [repaymentMethod, setRepaymentMethod] =
    useState<V2RepaymentMethod>('AMORTIZED_FIXED');
  const [conditions, setConditions] = useState('');

  // FHS floor state
  const [minFhsInput, setMinFhsInput] = useState('');
  const [suggestion, setSuggestion] = useState<V2FhsFloorSuggestion | null>(
    null,
  );
  const [suggestionParamsKey, setSuggestionParamsKey] = useState<string | null>(
    null,
  );
  const [suggesting, setSuggesting] = useState(false);
  const [suggestionError, setSuggestionError] = useState('');
  const [confirmationState, setConfirmationState] =
    useState<FloorConfirmationState | null>(null);

  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [lastPublished, setLastPublished] = useState<V2PublicPackage | null>(
    null,
  );
  const [publishError, setPublishError] = useState('');

  const createIdemRef = useRef<{ fingerprint: string; key: string } | null>(
    null,
  );

  useEffect(() => {
    if (routePackageId) {
      setTargetPackageId(routePackageId);
    }
  }, [routePackageId]);

  useEffect(() => {
    let active = true;
    void v2Phase04Client.lender.listPackageVersions().then((res) => {
      if (!active) return;
      if (res.ok) {
        setVersions(res.data);
        setLoadError('');
      } else {
        setLoadError(res.error.message);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const currentPackageParamsKey = JSON.stringify({
    name: name.trim(),
    productType: productType.trim() || null,
    minAmountVnd: minAmountVnd.trim(),
    maxAmountVnd: maxAmountVnd.trim(),
    minTermMonths: minTermMonths.trim(),
    maxTermMonths: maxTermMonths.trim(),
    annualInterestPct: annualInterestPct.trim(),
    repaymentMethod,
    conditions: conditions.trim() || null,
  });

  const isSuggestionStale = Boolean(
    suggestion && suggestionParamsKey !== currentPackageParamsKey,
  );

  const trimmedMinFhs = minFhsInput.trim();
  const hasMinFhs = trimmedMinFhs !== '';
  const parsedMinFhs = hasMinFhs ? Number(trimmedMinFhs) : null;
  const isMinFhsValid =
    !hasMinFhs ||
    (parsedMinFhs !== null &&
      Number.isInteger(parsedMinFhs) &&
      parsedMinFhs >= 0 &&
      parsedMinFhs <= 100);
  const isFloorConfirmed = Boolean(
    confirmationState?.confirmed &&
      confirmationState.paramsKey === currentPackageParamsKey &&
      confirmationState.minFhsValue === trimmedMinFhs,
  );
  const isEditedFromSuggestion = Boolean(
    suggestion &&
      !isSuggestionStale &&
      hasMinFhs &&
      parsedMinFhs !== suggestion.suggestedMinFhs,
  );

  const drafts = versions.filter((v) => v.status === 'DRAFT');
  const published = versions.filter((v) => v.status === 'PUBLISHED');
  const archived = versions.filter(
    (v) => v.status === 'SUPERSEDED' || v.status === 'WITHDRAWN',
  );

  const reload = () => {
    setLoading(true);
    setLoadError('');
    setReloadTick((v) => v + 1);
  };

  const prefillFromPublished = (pkg: V2ManagedPackageVersion) => {
    setTargetPackageId(pkg.id);
    setName(pkg.name);
    setProductType(pkg.productType ?? '');
    setMinAmountVnd(String(pkg.minAmountVnd));
    setMaxAmountVnd(String(pkg.maxAmountVnd));
    setMinTermMonths(String(pkg.minTermMonths));
    setMaxTermMonths(String(pkg.maxTermMonths));
    setAnnualInterestPct(String(pkg.annualInterestPct));
    setRepaymentMethod(pkg.repaymentMethod);
    setConditions(pkg.conditions ?? '');
    setMinFhsInput(pkg.minFhs != null ? String(pkg.minFhs) : '');
    setSuggestion(null);
    setSuggestionParamsKey(null);
    setSuggestionError('');
    setConfirmationState(null);
    setFormError('');
  };

  const validateBasePackageParams = () => {
    const trimmedName = name.trim();
    const minAmt = Number(minAmountVnd);
    const maxAmt = Number(maxAmountVnd);
    const minTerm = Number(minTermMonths);
    const maxTerm = Number(maxTermMonths);
    const rate = Number(annualInterestPct);

    if (trimmedName.length < 3) {
      return { ok: false as const, error: 'Tên gói vay cần tối thiểu 3 ký tự.' };
    }
    if (
      !Number.isFinite(minAmt) ||
      !Number.isFinite(maxAmt) ||
      minAmt <= 0 ||
      maxAmt < minAmt
    ) {
      return {
        ok: false as const,
        error: 'Hạn mức tối đa phải lớn hơn hoặc bằng hạn mức tối thiểu.',
      };
    }
    if (
      !Number.isFinite(minTerm) ||
      !Number.isFinite(maxTerm) ||
      minTerm < 1 ||
      maxTerm < minTerm
    ) {
      return {
        ok: false as const,
        error: 'Kỳ hạn tối đa phải lớn hơn hoặc bằng kỳ hạn tối thiểu.',
      };
    }
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      return {
        ok: false as const,
        error: 'Lãi suất năm (%/năm) phải nằm trong khoảng 0 đến 100.',
      };
    }

    return {
      ok: true as const,
      values: {
        name: trimmedName,
        productType: productType.trim() || null,
        minAmountVnd: minAmt,
        maxAmountVnd: maxAmt,
        minTermMonths: minTerm,
        maxTermMonths: maxTerm,
        annualInterestPct: rate,
        repaymentMethod,
        conditions: conditions.trim() || null,
      },
    };
  };

  const handleSuggestFloor = async () => {
    setSuggestionError('');
    setFormError('');

    const validated = validateBasePackageParams();
    if (!validated.ok) {
      setSuggestionError(validated.error);
      return;
    }

    const requestParamsKey = currentPackageParamsKey;
    setSuggesting(true);
    const result = await v2Phase04Client.lender.suggestFhsFloor(
      validated.values,
    );
    setSuggesting(false);

    if (!result.ok) {
      const fallbackNote =
        ' Bạn vẫn có thể nhập tay điểm sàn bên dưới hoặc để trống nếu không đặt ngưỡng.';
      setSuggestionError(`${result.error.message}${fallbackNote}`);
      return;
    }

    setSuggestion(result.data);
    setSuggestionParamsKey(requestParamsKey);
    setMinFhsInput(String(result.data.suggestedMinFhs));
    setConfirmationState(null);
  };

  const handleDismissStaleSuggestion = () => {
    setSuggestion(null);
    setSuggestionParamsKey(null);
    setSuggestionError('');
    setConfirmationState(null);
  };

  const handleCreateDraft = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    const validated = validateBasePackageParams();
    if (!validated.ok) {
      setFormError(validated.error);
      return;
    }

    if (hasMinFhs) {
      if (!isMinFhsValid || parsedMinFhs === null) {
        setFormError('Điểm sàn FHS phải là số nguyên từ 0 đến 100.');
        return;
      }
      if (!isFloorConfirmed) {
        setFormError(
          isSuggestionStale
            ? 'Thông số gói vay đã thay đổi sau khi lấy gợi ý điểm sàn. Vui lòng bấm Gợi ý điểm sàn lại hoặc xem lại và xác nhận ngưỡng thủ công trước khi lưu.'
            : 'Vui lòng xác nhận điểm sàn FHS trước khi lưu bản nháp.',
        );
        return;
      }
    }

    const payload: V2PackageVersionInput = {
      packageId: targetPackageId.trim() ? targetPackageId.trim() : null,
      ...validated.values,
      minFhs: hasMinFhs && parsedMinFhs !== null ? parsedMinFhs : null,
    };

    if (hasMinFhs && parsedMinFhs !== null) {
      payload.floorConfirmed = true;
      if (suggestion && !isSuggestionStale) {
        payload.suggestionFingerprint = suggestion.suggestionFingerprint;
      }
    }

    const fingerprint = JSON.stringify(payload);
    if (createIdemRef.current?.fingerprint !== fingerprint) {
      createIdemRef.current = {
        fingerprint,
        key:
          globalThis.crypto?.randomUUID?.() ??
          `pkgver-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      };
    }

    setSubmitting(true);
    const result = await v2Phase04Client.lender.createPackageVersion(
      payload,
      createIdemRef.current.key,
    );
    setSubmitting(false);

    if (!result.ok) {
      if (result.error.code === 'FHS_SUGGESTION_STALE') {
        setConfirmationState(null);
      }
      setFormError(result.error.message);
      return;
    }

    createIdemRef.current = null;
    setName('');
    setProductType('');
    setConditions('');
    setTargetPackageId('');
    setMinFhsInput('');
    setSuggestion(null);
    setSuggestionParamsKey(null);
    setSuggestionError('');
    setConfirmationState(null);
    pushToast(
      `Đã tạo bản nháp phiên bản ${result.data.packageVersionId}.`,
      'success',
    );
    reload();
  };

  const handlePublish = async (draft: V2ManagedPackageVersion) => {
    setPublishingId(draft.packageVersionId);
    setPublishError('');
    const result = await v2Phase04Client.lender.publishPackageVersion(
      draft.packageVersionId,
    );
    setPublishingId(null);

    if (!result.ok) {
      setPublishError(result.error.message);
      return;
    }

    setLastPublished(result.data);
    pushToast(
      `Đã công bố gói "${result.data.name}" lên Marketplace công khai.`,
      'success',
    );
    reload();
  };

  const currentFloorBand =
    hasMinFhs && isMinFhsValid && parsedMinFhs !== null
      ? getFhsBand(parsedMinFhs)
      : null;

  return (
    <div className="ft-stack-lg">
      {/* Create Draft Form */}
      <section
        className="ft-card ft-card-pad ft-stack-md"
        aria-label="Soạn bản nháp phiên bản gói vay"
      >
        <div className="ft-row-between">
          <div className="ft-row" style={{ gap: 8 }}>
            <FilePlus2 size={18} color="var(--ft-primary)" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
              {targetPackageId
                ? `Tạo phiên bản mới cho gói ${targetPackageId}`
                : 'Tạo bản nháp gói vay mới'}
            </h2>
          </div>
          {targetPackageId && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setTargetPackageId('')}
            >
              Chuyển sang tạo gói mới
            </Button>
          )}
        </div>

        <p
          style={{
            margin: 0,
            fontSize: '0.875rem',
            color: 'var(--ft-text-secondary)',
          }}
        >
          Phiên bản mới luôn được lưu trên máy chủ ở trạng thái{' '}
          <code>DRAFT</code> (chưa hiển thị trên Marketplace công khai) và đồng
          bộ từ <code>GET /api/v2/lender/package-versions</code> ở mọi phiên
          đăng nhập. Bấm <strong>Công bố phiên bản</strong> để mở công khai cho
          Người vay.
        </p>

        <form onSubmit={handleCreateDraft} className="ft-stack-md" noValidate>
          <div className="ft-grid ft-grid-2">
            <FormField label="Tên gói vay" required>
              {(props) => (
                <input
                  {...props}
                  type="text"
                  className="ft-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ví dụ: Gói Vốn Lưu Động Ưu Đãi Q4"
                />
              )}
            </FormField>

            <FormField
              label="Loại gói vay (tùy chọn)"
              helpText="Ví dụ: Tín chấp, Tiêu dùng, Thế chấp."
            >
              {(props) => (
                <input
                  {...props}
                  type="text"
                  className="ft-input"
                  value={productType}
                  onChange={(e) => setProductType(e.target.value)}
                  placeholder="Ví dụ: Tín chấp"
                />
              )}
            </FormField>

            <FormField label="Phương thức trả nợ" required>
              {(props) => (
                <select
                  {...props}
                  className="ft-select"
                  value={repaymentMethod}
                  onChange={(e) =>
                    setRepaymentMethod(e.target.value as V2RepaymentMethod)
                  }
                >
                  <option value="AMORTIZED_FIXED">
                    {REPAYMENT_LABELS.AMORTIZED_FIXED}
                  </option>
                  <option value="EQUAL_PRINCIPAL">
                    {REPAYMENT_LABELS.EQUAL_PRINCIPAL}
                  </option>
                </select>
              )}
            </FormField>

            <FormField
              label="Lãi suất năm (%/năm)"
              required
              helpText="Đơn vị phần trăm/năm theo contract v0.2 (ví dụ: 11.5)."
            >
              {(props) => (
                <input
                  {...props}
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  className="ft-input"
                  value={annualInterestPct}
                  onChange={(e) => setAnnualInterestPct(e.target.value)}
                />
              )}
            </FormField>

            <FormField label="Hạn mức tối thiểu (VND)" required>
              {(props) => (
                <input
                  {...props}
                  type="number"
                  min={1000000}
                  step={1000000}
                  className="ft-input"
                  value={minAmountVnd}
                  onChange={(e) => setMinAmountVnd(e.target.value)}
                />
              )}
            </FormField>

            <FormField label="Hạn mức tối đa (VND)" required>
              {(props) => (
                <input
                  {...props}
                  type="number"
                  min={1000000}
                  step={1000000}
                  className="ft-input"
                  value={maxAmountVnd}
                  onChange={(e) => setMaxAmountVnd(e.target.value)}
                />
              )}
            </FormField>

            <FormField label="Kỳ hạn tối thiểu (tháng)" required>
              {(props) => (
                <input
                  {...props}
                  type="number"
                  min={1}
                  max={360}
                  className="ft-input"
                  value={minTermMonths}
                  onChange={(e) => setMinTermMonths(e.target.value)}
                />
              )}
            </FormField>

            <FormField label="Kỳ hạn tối đa (tháng)" required>
              {(props) => (
                <input
                  {...props}
                  type="number"
                  min={1}
                  max={360}
                  className="ft-input"
                  value={maxTermMonths}
                  onChange={(e) => setMaxTermMonths(e.target.value)}
                />
              )}
            </FormField>

            <FormField
              label="Điều kiện áp dụng (tùy chọn)"
              helpText="Mô tả ngắn gọn điều kiện gói để hỗ trợ gợi ý điểm sàn và hiển thị cho người vay."
            >
              {(props) => (
                <input
                  {...props}
                  type="text"
                  className="ft-input"
                  value={conditions}
                  onChange={(e) => setConditions(e.target.value)}
                  placeholder="Ví dụ: Thu nhập ổn định, có tài khoản ngân hàng liên kết"
                />
              )}
            </FormField>

            <FormField label="Mã gói gốc (để trống nếu tạo gói mới)">
              {(props) => (
                <input
                  {...props}
                  type="text"
                  className="ft-input"
                  value={targetPackageId}
                  onChange={(e) => setTargetPackageId(e.target.value)}
                  placeholder="null (tạo gói mới)"
                />
              )}
            </FormField>
          </div>

          {/* FHS Floor Suggestion & Confirmation Box */}
          <div
            className="ft-card ft-card-pad ft-stack-md"
            style={{
              background: 'var(--ft-surface-muted, #f8fafc)',
              borderColor: isSuggestionStale
                ? 'var(--ft-warning, #d97706)'
                : undefined,
            }}
            aria-label="Cấu hình điểm sàn FHS"
          >
            <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div className="ft-row" style={{ gap: 8 }}>
                <Gauge size={18} color="var(--ft-primary)" aria-hidden="true" />
                <div>
                  <h3 style={{ margin: 0, fontSize: '1rem' }}>
                    Điểm sàn sức khỏe tài chính (FHS)
                  </h3>
                  <p
                    style={{
                      margin: '2px 0 0',
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-secondary)',
                    }}
                  >
                    Đặt ngưỡng FHS tối thiểu (0–100) cho phiên bản gói này bằng
                    gợi ý hoặc nhập tay. Hồ sơ dưới điểm sàn vẫn được gửi và
                    cần xét duyệt thủ công. Để trống nếu không đặt điểm sàn.
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={suggesting}
                disabled={suggesting || submitting}
                onClick={() => void handleSuggestFloor()}
              >
                <Sparkles size={15} aria-hidden="true" />
                {suggesting ? 'Đang gợi ý...' : 'Gợi ý điểm sàn'}
              </Button>
            </div>

            {suggestionError && (
              <div className="ft-alert ft-alert-danger" role="alert">
                {suggestionError}
              </div>
            )}

            {suggestion && (
              <div
                className="ft-card ft-card-pad ft-stack-sm"
                style={{
                  background: '#ffffff',
                  borderColor: isSuggestionStale
                    ? 'var(--ft-warning, #d97706)'
                    : 'var(--ft-border)',
                }}
                aria-live="polite"
              >
                <div
                  className="ft-row-between"
                  style={{ flexWrap: 'wrap', gap: 8 }}
                >
                  <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <strong>
                      Đề xuất điểm sàn: {suggestion.suggestedMinFhs}/100 (
                      {getFhsBand(suggestion.suggestedMinFhs).label})
                    </strong>
                    <Badge
                      tone={
                        suggestion.source === 'DEMO_FALLBACK'
                          ? 'warning'
                          : 'info'
                      }
                    >
                      {getFloorSourceLabel(suggestion.source)}
                    </Badge>
                    {isSuggestionStale && (
                      <Badge tone="danger">Gợi ý cũ · Cần xem lại</Badge>
                    )}
                    {isEditedFromSuggestion && (
                      <Badge tone="neutral">Đã chỉnh sửa từ đề xuất</Badge>
                    )}
                  </div>
                </div>

                <p
                  style={{
                    margin: 0,
                    fontSize: '0.875rem',
                    color: 'var(--ft-text-secondary)',
                    lineHeight: 1.5,
                  }}
                >
                  {suggestion.reason}
                </p>

                {isSuggestionStale && (
                  <div
                    className="ft-alert ft-alert-warning"
                    role="alert"
                    style={{
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 8,
                    }}
                  >
                    <div className="ft-row" style={{ gap: 6 }}>
                      <AlertTriangle size={16} aria-hidden="true" />
                      <strong>
                        Gợi ý điểm sàn đã cũ vì thông số gói vay vừa thay đổi.
                      </strong>
                    </div>
                    <span style={{ fontSize: '0.875rem' }}>
                      Vui lòng bấm <strong>Gợi ý điểm sàn</strong> để cập nhật
                      đề xuất theo thông số mới, hoặc chuyển sang dùng ngưỡng
                      nhập tay và xác nhận lại trước khi lưu.
                    </span>
                    <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        loading={suggesting}
                        disabled={suggesting || submitting}
                        onClick={() => void handleSuggestFloor()}
                      >
                        <RefreshCw size={14} aria-hidden="true" />
                        Lấy gợi ý mới
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={handleDismissStaleSuggestion}
                      >
                        Bỏ gợi ý cũ để nhập tay
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="ft-grid ft-grid-2" style={{ alignItems: 'start' }}>
              <FormField
                label="Ngưỡng điểm sàn FHS áp dụng (0–100)"
                helpText="Mốc tham khảo: 85–100 Tốt · 70–84 Khá · 50–69 Trung bình · 0–49 Yếu. Để trống nếu không đặt ngưỡng."
                error={
                  hasMinFhs && !isMinFhsValid
                    ? 'Điểm sàn FHS phải là số nguyên từ 0 đến 100.'
                    : undefined
                }
              >
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    className={`ft-input ${
                      hasMinFhs && !isMinFhsValid ? 'error' : ''
                    }`}
                    value={minFhsInput}
                    onChange={(e) => setMinFhsInput(e.target.value)}
                    placeholder="Để trống nếu không đặt điểm sàn"
                  />
                )}
              </FormField>

              <div
                className="ft-stack-sm"
                style={{ paddingTop: 24, fontSize: '0.875rem' }}
              >
                <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <span>Trạng thái ngưỡng:</span>
                  {!hasMinFhs ? (
                    <Badge tone="neutral">Không đặt điểm sàn</Badge>
                  ) : currentFloorBand ? (
                    <Badge tone={currentFloorBand.tone}>
                      {`≥ ${parsedMinFhs}/100 · ${currentFloorBand.label}`}
                    </Badge>
                  ) : (
                    <Badge tone="danger">Giá trị chưa hợp lệ</Badge>
                  )}
                </div>
                {hasMinFhs && (
                  <div
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-secondary)',
                    }}
                  >
                    {suggestion && !isSuggestionStale
                      ? isEditedFromSuggestion
                        ? `Đang dùng giá trị chỉnh sửa (${parsedMinFhs}) từ ${getFloorSourceLabel(suggestion.source)} (${suggestion.suggestedMinFhs}).`
                        : `Đang dùng đề xuất từ ${getFloorSourceLabel(suggestion.source)}.`
                      : 'Đang nhập tay điểm sàn (không gắn fingerprint gợi ý).'}
                  </div>
                )}
              </div>
            </div>

            {hasMinFhs && isMinFhsValid && parsedMinFhs !== null && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  cursor: 'pointer',
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: `1px solid ${
                    isFloorConfirmed
                      ? 'var(--ft-primary)'
                      : 'var(--ft-border)'
                  }`,
                  background: '#ffffff',
                  fontSize: '0.875rem',
                  lineHeight: 1.5,
                }}
              >
                <input
                  type="checkbox"
                  checked={isFloorConfirmed}
                  onChange={(e) =>
                    setConfirmationState(
                      e.target.checked
                        ? {
                            confirmed: true,
                            paramsKey: currentPackageParamsKey,
                            minFhsValue: trimmedMinFhs,
                          }
                        : null,
                    )
                  }
                  style={{ marginTop: 3 }}
                />
                <span>
                  {isSuggestionStale ? (
                    <>
                      Tôi đã xem lại thông số gói vay mới và xác nhận áp dụng
                      điểm sàn thủ công{' '}
                      <strong>≥ {parsedMinFhs}/100</strong> (không dùng gợi ý cũ)
                      cho phiên bản gói vay này.
                    </>
                  ) : (
                    <>
                      Tôi xác nhận áp dụng điểm sàn FHS tối thiểu{' '}
                      <strong>≥ {parsedMinFhs}/100</strong> cho phiên bản gói vay
                      này trước khi lưu bản nháp.
                    </>
                  )}
                </span>
              </label>
            )}
          </div>

          {formError && (
            <div className="ft-alert ft-alert-danger" role="alert">
              {formError}
            </div>
          )}

          <div className="ft-row">
            <Button type="submit" disabled={submitting}>
              <FilePlus2 size={16} aria-hidden="true" />
              {submitting ? 'Đang lưu bản nháp...' : 'Lưu bản nháp'}
            </Button>
          </div>
        </form>
      </section>

      {lastPublished && (
        <div
          className="ft-alert ft-alert-success"
          role="status"
          style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}
        >
          <div className="ft-row" style={{ gap: 6 }}>
            <CheckCircle2 size={18} aria-hidden="true" />
            <strong>
              Đã công bố gói &ldquo;{lastPublished.name}&rdquo; lên Marketplace
            </strong>
          </div>
          <div style={{ fontSize: '0.875rem' }}>
            Package ID: <code>{lastPublished.id}</code> · Version ID:{' '}
            <code>{lastPublished.packageVersionId}</code> · Điểm sàn FHS:{' '}
            <strong>{formatMinFhsLabel(lastPublished.minFhs)}</strong>
          </div>
          <Link
            to={`/loans/${encodeURIComponent(lastPublished.id)}`}
            className="ft-btn ft-btn-outline ft-btn-sm"
          >
            <ExternalLink size={14} aria-hidden="true" />
            Mở gói trên Web công khai
          </Link>
        </div>
      )}

      {/* Draft Package Versions */}
      <section
        className="ft-card ft-card-pad ft-stack-md"
        aria-label="Bản nháp phiên bản gói vay"
      >
        <div className="ft-row-between">
          <div className="ft-row" style={{ gap: 8 }}>
            <UploadCloud size={18} color="var(--ft-primary)" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
              Bản nháp chờ công bố ({drafts.length})
            </h2>
          </div>
          <div className="ft-row" style={{ gap: 8 }}>
            <Badge tone="warning">Ẩn khỏi Marketplace công khai</Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={reload}
              disabled={loading}
            >
              <RefreshCw size={14} aria-hidden="true" />
              Làm mới
            </Button>
          </div>
        </div>

        {publishError && (
          <div className="ft-alert ft-alert-danger" role="alert">
            {publishError}
          </div>
        )}

        {loading ? (
          <p
            role="status"
            style={{ margin: 0, color: 'var(--ft-text-secondary)' }}
          >
            Đang tải danh sách phiên bản gói vay từ máy chủ...
          </p>
        ) : loadError ? (
          <div className="ft-alert ft-alert-danger" role="alert">
            {loadError}
          </div>
        ) : drafts.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Chưa có bản nháp nào đang chờ công bố. Tạo bản nháp mới ở biểu mẫu
            phía trên.
          </p>
        ) : (
          <div className="ft-stack-sm">
            {drafts.map((draft) => {
              const band =
                draft.minFhs != null ? getFhsBand(draft.minFhs) : null;
              return (
                <div
                  key={draft.packageVersionId}
                  className="ft-card ft-card-pad ft-row-between"
                  style={{
                    background: 'var(--ft-surface-muted, #f8fafc)',
                    flexWrap: 'wrap',
                    gap: 12,
                  }}
                >
                  <div className="ft-stack-sm" style={{ gap: 4 }}>
                    <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <strong>{draft.name}</strong>
                      <Badge tone="warning">
                        {`DRAFT · v${draft.versionNumber}`}
                      </Badge>
                      {draft.minFhs != null && band ? (
                        <Badge tone={band.tone}>
                          {`Điểm sàn FHS: ${formatMinFhsLabel(draft.minFhs)}`}
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Không đặt điểm sàn</Badge>
                      )}
                      {draft.productType && (
                        <Badge tone="neutral">{draft.productType}</Badge>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: '0.8125rem',
                        color: 'var(--ft-text-secondary)',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      Package ID: <code>{draft.id}</code> · Version ID:{' '}
                      <code>{draft.packageVersionId}</code>
                    </div>
                    <div style={{ fontSize: '0.875rem' }}>
                      {formatVnd(draft.minAmountVnd)} –{' '}
                      {formatVnd(draft.maxAmountVnd)} · {draft.minTermMonths}–
                      {draft.maxTermMonths} tháng ·{' '}
                      <strong>{draft.annualInterestPct}%/năm</strong> ·{' '}
                      {REPAYMENT_LABELS[draft.repaymentMethod]}
                    </div>
                    {draft.conditions && (
                      <div
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-secondary)',
                        }}
                      >
                        Điều kiện: {draft.conditions}
                      </div>
                    )}
                  </div>

                  <Button
                    size="sm"
                    disabled={publishingId === draft.packageVersionId}
                    onClick={() => void handlePublish(draft)}
                  >
                    <UploadCloud size={15} aria-hidden="true" />
                    {publishingId === draft.packageVersionId
                      ? 'Đang công bố...'
                      : 'Công bố phiên bản'}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Published Packages of Current Organization */}
      <section
        className="ft-card ft-card-pad ft-stack-md"
        aria-label="Gói vay đã công bố của tổ chức"
      >
        <div className="ft-row-between">
          <div className="ft-row" style={{ gap: 8 }}>
            <Package size={18} color="var(--ft-primary)" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
              Gói vay đang mở công khai ({published.length})
            </h2>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={reload}
            disabled={loading}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Làm mới
          </Button>
        </div>

        {loading ? (
          <p
            role="status"
            style={{ margin: 0, color: 'var(--ft-text-secondary)' }}
          >
            Đang tải danh sách gói vay đã công bố...
          </p>
        ) : loadError ? (
          <div className="ft-alert ft-alert-danger" role="alert">
            {loadError}
          </div>
        ) : published.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Tổ chức chưa có gói vay nào được công bố trên Marketplace.
          </p>
        ) : (
          <div className="ft-table-wrap">
            <table className="ft-table">
              <thead>
                <tr>
                  <th>Tên gói &amp; Mã</th>
                  <th>Hạn mức &amp; Kỳ hạn</th>
                  <th>Lãi suất &amp; Phương thức</th>
                  <th>Điểm sàn FHS</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {published.map((pkg) => {
                  const band =
                    pkg.minFhs != null ? getFhsBand(pkg.minFhs) : null;
                  return (
                    <tr key={pkg.packageVersionId}>
                      <td>
                        <div className="ft-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 600 }}>{pkg.name}</span>
                          <Badge tone="success">{`v${pkg.versionNumber}`}</Badge>
                          {pkg.productType && (
                            <Badge tone="neutral">{pkg.productType}</Badge>
                          )}
                        </div>
                        <div
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--ft-text-secondary)',
                          }}
                        >
                          ID: <code>{pkg.id}</code>
                          <br />
                          Ver: <code>{pkg.packageVersionId}</code>
                        </div>
                      </td>
                      <td>
                        <div>
                          {formatVnd(pkg.minAmountVnd)} –{' '}
                          {formatVnd(pkg.maxAmountVnd)}
                        </div>
                        <div
                          style={{
                            fontSize: '0.8125rem',
                            color: 'var(--ft-text-secondary)',
                          }}
                        >
                          {pkg.minTermMonths} – {pkg.maxTermMonths} tháng
                        </div>
                      </td>
                      <td>
                        <strong>{pkg.annualInterestPct}%/năm</strong>
                        <div
                          style={{
                            fontSize: '0.8125rem',
                            color: 'var(--ft-text-secondary)',
                          }}
                        >
                          {REPAYMENT_LABELS[pkg.repaymentMethod]}
                        </div>
                      </td>
                      <td>
                        {pkg.minFhs != null && band ? (
                          <div className="ft-stack-sm" style={{ gap: 4 }}>
                            <Badge tone={band.tone}>
                              {formatMinFhsLabel(pkg.minFhs)}
                            </Badge>
                            <span
                              style={{
                                fontSize: '0.75rem',
                                color: 'var(--ft-text-secondary)',
                              }}
                            >
                              Mức {band.label}
                            </span>
                          </div>
                        ) : (
                          <Badge tone="neutral">Không đặt điểm sàn</Badge>
                        )}
                      </td>
                      <td>
                        <div
                          className="ft-row"
                          style={{ gap: 8, flexWrap: 'wrap' }}
                        >
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => prefillFromPublished(pkg)}
                          >
                            Tạo phiên bản mới
                          </Button>
                          <Link
                            to={`/loans/${encodeURIComponent(pkg.id)}`}
                            className="ft-btn ft-btn-ghost ft-btn-sm"
                          >
                            <ExternalLink size={14} aria-hidden="true" />
                            Xem công khai
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Superseded / Withdrawn History */}
      {archived.length > 0 && (
        <section
          className="ft-card ft-card-pad ft-stack-sm"
          aria-label="Lịch sử phiên bản đã thay thế"
        >
          <div className="ft-row" style={{ gap: 8 }}>
            <History
              size={18}
              color="var(--ft-text-secondary)"
              aria-hidden="true"
            />
            <h2 style={{ margin: 0, fontSize: '1rem' }}>
              Phiên bản đã thay thế / thu hồi ({archived.length})
            </h2>
          </div>
          <div className="ft-stack-sm">
            {archived.map((item) => (
              <div
                key={item.packageVersionId}
                className="ft-row-between"
                style={{
                  fontSize: '0.8125rem',
                  color: 'var(--ft-text-secondary)',
                  paddingBlock: 6,
                  borderTop: '1px solid var(--ft-border)',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <span>
                  <strong>{item.name}</strong> · v{item.versionNumber} ·{' '}
                  <code>{item.packageVersionId}</code> ·{' '}
                  {item.annualInterestPct}%/năm · Điểm sàn:{' '}
                  <strong>{formatMinFhsLabel(item.minFhs)}</strong>
                </span>
                <Badge tone="neutral">{item.status}</Badge>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
