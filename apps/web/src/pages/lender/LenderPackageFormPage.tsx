import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Eye, Rocket, Save } from 'lucide-react';
import { PortalGuard } from '../../components/PortalGuard';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { apiClient } from '../../services/apiClient';
import type {
  Organization,
  PackageInput,
  PackageView,
} from '../../types/contracts';
import {
  formatAnnualRate,
  formatCompactVnd,
  labelOrgKind,
} from '../../utils/format';
import { validatePackageInput } from '../../utils/validation';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormField } from '../../components/FormField';
import { Badge, PackageStatusBadge } from '../../components/StatusBadge';
import {
  ErrorState,
  ForbiddenState,
  LoadingState,
} from '../../components/StateBlocks';

function toLocalDateInputValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function LenderPackageFormPage() {
  const { packageId } = useParams<{ packageId: string }>();
  const isEdit = Boolean(packageId);
  const { session } = useSession();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const isStaff = session?.role === 'LENDER_STAFF';

  const [org, setOrg] = useState<Organization | null>(null);
  const [existingPkg, setExistingPkg] = useState<PackageView | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Form fields (prefilled valid defaults for new package per contract)
  const [name, setName] = useState('');
  const [description, setDescription] = useState(
    'Gói vay minh bạch lãi suất cố định theo dư nợ giảm dần, hỗ trợ tiếp nhận hồ sơ qua ứng dụng iOS.',
  );
  const [minAmountVnd, setMinAmountVnd] = useState('10000000');
  const [maxAmountVnd, setMaxAmountVnd] = useState('100000000');
  const [annualRateBps, setAnnualRateBps] = useState('1200');
  const [minTermMonths, setMinTermMonths] = useState('6');
  const [maxTermMonths, setMaxTermMonths] = useState('36');
  const [minFhs, setMinFhs] = useState('600');
  const [expiresDate, setExpiresDate] = useState('');
  const [conditionsText, setConditionsText] = useState(
    'Thu nhập ổn định hàng tháng (giả lập)\nKhông có nợ quá hạn trong 12 tháng gần nhất',
  );

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    const orgRes = await apiClient.lender.getOrganization();
    if (!orgRes.ok) {
      setLoadError(orgRes.error.message);
      setLoading(false);
      return;
    }
    setOrg(orgRes.data);

    if (packageId) {
      const pkgRes = await apiClient.lender.getPackage(packageId);
      if (!pkgRes.ok) {
        setLoadError(pkgRes.error.message);
        setLoading(false);
        return;
      }
      const pkg = pkgRes.data;
      setExistingPkg(pkg);
      setName(pkg.name);
      setDescription(pkg.description);
      setMinAmountVnd(String(pkg.terms.minAmountVnd));
      setMaxAmountVnd(String(pkg.terms.maxAmountVnd));
      setAnnualRateBps(String(pkg.terms.annualRateBps));
      setMinTermMonths(String(pkg.terms.minTermMonths));
      setMaxTermMonths(String(pkg.terms.maxTermMonths));
      setMinFhs(pkg.terms.minFhs !== null ? String(pkg.terms.minFhs) : '');
      setExpiresDate(toLocalDateInputValue(pkg.expiresAt));
      setConditionsText(pkg.terms.conditions.join('\n'));
    }

    setLoading(false);
  }, [packageId]);

  useEffect(() => {
    if (!isStaff) {
      void loadInitial();
    } else {
      setLoading(false);
    }
  }, [isStaff, loadInitial]);

  const buildPayload = (): PackageInput => {
    const parsedMinFhs = minFhs.trim() === '' ? null : Number(minFhs);
    const expiresAtIso =
      expiresDate.trim() === ''
        ? null
        : new Date(`${expiresDate}T23:59:59.000Z`).toISOString();

    return {
      name,
      description,
      terms: {
        minAmountVnd: Number(minAmountVnd),
        maxAmountVnd: Number(maxAmountVnd),
        annualRateBps: Number(annualRateBps),
        minTermMonths: Number(minTermMonths),
        maxTermMonths: Number(maxTermMonths),
        minFhs: parsedMinFhs,
        repaymentMethod: 'AMORTIZED_FIXED',
        conditions: conditionsText
          .split('\n')
          .map((c) => c.trim())
          .filter(Boolean),
      },
      expiresAt: expiresAtIso,
    };
  };

  const isReadOnly =
    org?.status === 'SUSPENDED' ||
    existingPkg?.effectiveStatus === 'CLOSED' ||
    existingPkg?.effectiveStatus === 'EXPIRED';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;

    setFieldErrors({});
    setFormError(null);
    const payload = buildPayload();
    const clientErrors = validatePackageInput(payload);
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      setFormError('Vui lòng sửa các trường đang báo lỗi trước khi lưu.');
      return;
    }

    setSaving(true);
    const res =
      isEdit && packageId
        ? await apiClient.lender.updatePackage(packageId, payload)
        : await apiClient.lender.createPackage(payload);
    setSaving(false);

    if (!res.ok) {
      setFieldErrors(res.error.fieldErrors ?? {});
      setFormError(res.error.message);
      return;
    }

    pushToast(
      isEdit
        ? `Đã cập nhật gói vay "${res.data.name}".`
        : `Đã tạo bản nháp gói vay "${res.data.name}".`,
      'success',
    );
    navigate(`/lender/packages/${res.data.id}/edit`);
  };

  const handlePublish = async () => {
    if (!existingPkg) return;
    setSaving(true);
    const res = await apiClient.lender.changePackageStatus(
      existingPkg.id,
      'PUBLISH',
    );
    setSaving(false);
    setPublishConfirmOpen(false);

    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }
    setExistingPkg(res.data);
    pushToast(`Đã công bố gói "${res.data.name}" lên Marketplace!`, 'success');
  };

  const previewRateBps = Number(annualRateBps);
  const previewMinAmt = Number(minAmountVnd);
  const previewMaxAmt = Number(maxAmountVnd);

  return (
    <PortalGuard
      requiredPortal="lender"
      breadcrumbs={[
        { label: 'Lender Portal', to: '/lender' },
        { label: 'Gói vay', to: '/lender/packages' },
        { label: isEdit ? 'Chỉnh sửa gói vay' : 'Tạo gói vay mới' },
      ]}
    >
      {isStaff ? (
        <ForbiddenState
          title="Không có quyền tạo hoặc sửa gói vay"
          description="Vai trò Staff không được phép truy cập biểu mẫu cấu hình gói vay."
          action={
            <Link
              to="/lender/applications"
              className="ft-btn ft-btn-primary ft-btn-sm"
            >
              Về danh sách hồ sơ
            </Link>
          }
        />
      ) : loading ? (
        <LoadingState label="Đang tải biểu mẫu gói vay..." />
      ) : loadError ? (
        <ErrorState description={loadError} onRetry={loadInitial} />
      ) : (
        <div className="ft-stack-lg">
          <div className="ft-row-between">
            <div className="ft-row">
              <Link
                to="/lender/packages"
                className="ft-btn ft-btn-ghost ft-btn-sm"
              >
                <ArrowLeft size={16} aria-hidden="true" />
                Danh sách gói
              </Link>
              <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
                {isEdit ? existingPkg?.name ?? 'Chỉnh sửa gói' : 'Tạo gói vay mới'}
              </h1>
              {existingPkg && (
                <PackageStatusBadge status={existingPkg.effectiveStatus} />
              )}
            </div>

            {existingPkg && existingPkg.effectiveStatus === 'DRAFT' && (
              <Button
                variant="primary"
                disabled={org?.status !== 'ACTIVE' || saving}
                title={
                  org?.status !== 'ACTIVE'
                    ? 'Tổ chức cần được Admin duyệt trước khi công bố'
                    : 'Công bố gói lên Marketplace'
                }
                onClick={() => setPublishConfirmOpen(true)}
              >
                <Rocket size={16} aria-hidden="true" />
                Công bố gói
              </Button>
            )}
          </div>

          {isReadOnly && (
            <div className="ft-alert ft-alert-warning" role="status">
              <span>
                Biểu mẫu ở chế độ <strong>chỉ đọc</strong> vì tổ chức đang bị
                tạm khóa hoặc gói đã đóng / hết hạn.
              </span>
            </div>
          )}

          <div className="ft-grid ft-grid-2" style={{ alignItems: 'start' }}>
            {/* Form */}
            <form
              onSubmit={handleSubmit}
              className="ft-card ft-card-pad ft-stack-md"
              noValidate
            >
              {formError && (
                <div className="ft-alert ft-alert-danger" role="alert">
                  <span>{formError}</span>
                </div>
              )}

              <FormField
                label="Tên gói vay"
                required
                helpText="Tối đa 120 ký tự."
                error={fieldErrors.name}
              >
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    className="ft-input"
                    disabled={isReadOnly || saving}
                    placeholder="Vd: Vườn Sáng Linh Hoạt"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                )}
              </FormField>

              <FormField
                label="Mô tả gói vay"
                required
                helpText="Tối đa 500 ký tự."
                error={fieldErrors.description}
              >
                {(props) => (
                  <textarea
                    {...props}
                    className="ft-textarea"
                    disabled={isReadOnly || saving}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                )}
              </FormField>

              <div className="ft-grid ft-grid-2">
                <FormField
                  label="Hạn mức tối thiểu (VND)"
                  required
                  error={fieldErrors.minAmountVnd}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      step={1_000_000}
                      className="ft-input tabular-nums"
                      disabled={isReadOnly || saving}
                      value={minAmountVnd}
                      onChange={(e) => setMinAmountVnd(e.target.value)}
                    />
                  )}
                </FormField>

                <FormField
                  label="Hạn mức tối đa (VND)"
                  required
                  error={fieldErrors.maxAmountVnd}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      step={1_000_000}
                      className="ft-input tabular-nums"
                      disabled={isReadOnly || saving}
                      value={maxAmountVnd}
                      onChange={(e) => setMaxAmountVnd(e.target.value)}
                    />
                  )}
                </FormField>
              </div>

              <div className="ft-grid ft-grid-2">
                <FormField
                  label="Lãi suất năm (basis points — bps)"
                  required
                  helpText={`1.200 bps = 12%/năm. Hiện tại: ${
                    Number.isFinite(previewRateBps) && previewRateBps >= 0
                      ? formatAnnualRate(previewRateBps)
                      : '—'
                  }`}
                  error={fieldErrors.annualRateBps}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      step={10}
                      min={0}
                      max={10000}
                      className="ft-input tabular-nums"
                      disabled={isReadOnly || saving}
                      value={annualRateBps}
                      onChange={(e) => setAnnualRateBps(e.target.value)}
                    />
                  )}
                </FormField>

                <FormField
                  label="Điểm sàn FHS (tùy chọn)"
                  helpText="Hồ sơ dưới ngưỡng vẫn được nộp và chuyển sang xét duyệt thủ công."
                  error={fieldErrors.minFhs}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      min={0}
                      max={1000}
                      className="ft-input tabular-nums"
                      disabled={isReadOnly || saving}
                      placeholder="Không yêu cầu"
                      value={minFhs}
                      onChange={(e) => setMinFhs(e.target.value)}
                    />
                  )}
                </FormField>
              </div>

              <div className="ft-grid ft-grid-2">
                <FormField
                  label="Kỳ hạn tối thiểu (tháng)"
                  required
                  error={fieldErrors.minTermMonths}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      min={1}
                      max={120}
                      className="ft-input tabular-nums"
                      disabled={isReadOnly || saving}
                      value={minTermMonths}
                      onChange={(e) => setMinTermMonths(e.target.value)}
                    />
                  )}
                </FormField>

                <FormField
                  label="Kỳ hạn tối đa (tháng)"
                  required
                  error={fieldErrors.maxTermMonths}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      min={1}
                      max={120}
                      className="ft-input tabular-nums"
                      disabled={isReadOnly || saving}
                      value={maxTermMonths}
                      onChange={(e) => setMaxTermMonths(e.target.value)}
                    />
                  )}
                </FormField>
              </div>

              <FormField
                label="Ngày hết hạn công bố (tùy chọn)"
                helpText="Nếu nhập, phải là ngày trong tương lai."
                error={fieldErrors.expiresAt}
              >
                {(props) => (
                  <input
                    {...props}
                    type="date"
                    className="ft-input"
                    disabled={isReadOnly || saving}
                    value={expiresDate}
                    onChange={(e) => setExpiresDate(e.target.value)}
                  />
                )}
              </FormField>

              <FormField
                label="Điều kiện tham chiếu (mỗi dòng một ý)"
                error={fieldErrors.conditions}
              >
                {(props) => (
                  <textarea
                    {...props}
                    className="ft-textarea"
                    disabled={isReadOnly || saving}
                    value={conditionsText}
                    onChange={(e) => setConditionsText(e.target.value)}
                  />
                )}
              </FormField>

              {!isReadOnly && (
                <div className="ft-row" style={{ justifyContent: 'flex-end' }}>
                  <Button type="submit" loading={saving}>
                    <Save size={16} aria-hidden="true" />
                    {isEdit ? 'Lưu thay đổi' : 'Lưu bản nháp'}
                  </Button>
                </div>
              )}
            </form>

            {/* Live Card Preview */}
            <aside className="ft-stack-md" aria-label="Xem trước thẻ gói vay">
              <div className="ft-card ft-card-pad ft-stack-md">
                <div className="ft-row">
                  <Eye
                    size={18}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                  <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                    Xem trước hiển thị Marketplace
                  </h2>
                </div>

                <div
                  className="ft-card ft-card-pad ft-stack-md"
                  style={{ backgroundColor: '#ffffff' }}
                >
                  <div className="ft-row-between">
                    <strong style={{ fontSize: '0.875rem' }}>
                      {org?.name ?? 'Tổ chức'}
                    </strong>
                    {org && (
                      <Badge tone="neutral">{labelOrgKind(org.kind)}</Badge>
                    )}
                  </div>
                  <h3 style={{ margin: 0, fontSize: '1.125rem' }}>
                    {name.trim() || 'Tên gói vay sẽ hiển thị tại đây'}
                  </h3>
                  <p
                    style={{
                      margin: 0,
                      color: 'var(--ft-text-secondary)',
                      fontSize: '0.9375rem',
                    }}
                  >
                    {description.trim() || 'Mô tả gói vay...'}
                  </p>
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 'var(--ft-radius-sm)',
                      backgroundColor: 'var(--ft-bg)',
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      gap: 10,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Lãi suất năm
                      </div>
                      <strong
                        className="tabular-nums"
                        style={{ color: 'var(--ft-primary)' }}
                      >
                        {Number.isFinite(previewRateBps) && previewRateBps >= 0
                          ? formatAnnualRate(previewRateBps)
                          : '—'}
                      </strong>
                    </div>
                    <div>
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Kỳ hạn
                      </div>
                      <strong className="tabular-nums">
                        {minTermMonths || '?'}–{maxTermMonths || '?'} tháng
                      </strong>
                    </div>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Hạn mức
                      </div>
                      <strong className="tabular-nums">
                        {Number.isFinite(previewMinAmt) && previewMinAmt > 0
                          ? formatCompactVnd(previewMinAmt)
                          : '—'}{' '}
                        –{' '}
                        {Number.isFinite(previewMaxAmt) && previewMaxAmt > 0
                          ? formatCompactVnd(previewMaxAmt)
                          : '—'}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={publishConfirmOpen}
        title="Công bố gói vay lên Marketplace?"
        description="Gói vay sẽ xuất hiện công khai trên Web Marketplace và ứng dụng iOS ngay sau khi xác nhận."
        confirmLabel="Công bố ngay"
        loading={saving}
        onConfirm={handlePublish}
        onCancel={() => setPublishConfirmOpen(false)}
      />
    </PortalGuard>
  );
}
