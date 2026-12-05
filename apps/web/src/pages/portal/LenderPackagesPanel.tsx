import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  History,
  Package,
  RefreshCw,
  UploadCloud,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { Badge } from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type {
  V2ManagedPackageVersion,
  V2PublicPackage,
  V2RepaymentMethod,
} from '../../types/v2Phase04';
import { formatVnd } from '../../utils/format';

const REPAYMENT_LABELS: Record<V2RepaymentMethod, string> = {
  AMORTIZED_FIXED: 'Trả góp đều (AMORTIZED_FIXED)',
  EQUAL_PRINCIPAL: 'Trả gốc đều (EQUAL_PRINCIPAL)',
};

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
  const [minAmountVnd, setMinAmountVnd] = useState('20000000');
  const [maxAmountVnd, setMaxAmountVnd] = useState('300000000');
  const [minTermMonths, setMinTermMonths] = useState('6');
  const [maxTermMonths, setMaxTermMonths] = useState('36');
  const [annualInterestPct, setAnnualInterestPct] = useState('11.5');
  const [repaymentMethod, setRepaymentMethod] =
    useState<V2RepaymentMethod>('AMORTIZED_FIXED');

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
    setMinAmountVnd(String(pkg.minAmountVnd));
    setMaxAmountVnd(String(pkg.maxAmountVnd));
    setMinTermMonths(String(pkg.minTermMonths));
    setMaxTermMonths(String(pkg.maxTermMonths));
    setAnnualInterestPct(String(pkg.annualInterestPct));
    setRepaymentMethod(pkg.repaymentMethod);
    setFormError('');
  };

  const handleCreateDraft = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const trimmedName = name.trim();
    const minAmt = Number(minAmountVnd);
    const maxAmt = Number(maxAmountVnd);
    const minTerm = Number(minTermMonths);
    const maxTerm = Number(maxTermMonths);
    const rate = Number(annualInterestPct);

    if (trimmedName.length < 3) {
      setFormError('Tên gói vay cần tối thiểu 3 ký tự.');
      return;
    }
    if (
      !Number.isFinite(minAmt) ||
      !Number.isFinite(maxAmt) ||
      minAmt <= 0 ||
      maxAmt < minAmt
    ) {
      setFormError('Hạn mức tối đa phải lớn hơn hoặc bằng hạn mức tối thiểu.');
      return;
    }
    if (
      !Number.isFinite(minTerm) ||
      !Number.isFinite(maxTerm) ||
      minTerm < 1 ||
      maxTerm < minTerm
    ) {
      setFormError('Kỳ hạn tối đa phải lớn hơn hoặc bằng kỳ hạn tối thiểu.');
      return;
    }
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      setFormError('Lãi suất năm (%/năm) phải nằm trong khoảng 0 đến 100.');
      return;
    }

    const payload = {
      packageId: targetPackageId.trim() ? targetPackageId.trim() : null,
      name: trimmedName,
      minAmountVnd: minAmt,
      maxAmountVnd: maxAmt,
      minTermMonths: minTerm,
      maxTermMonths: maxTerm,
      annualInterestPct: rate,
      repaymentMethod,
    };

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
      setFormError(result.error.message);
      return;
    }

    createIdemRef.current = null;
    setName('');
    setTargetPackageId('');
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

          {formError && (
            <div className="ft-alert ft-alert-danger" role="alert">
              {formError}
            </div>
          )}

          <div className="ft-row">
            <Button type="submit" disabled={submitting}>
              <FilePlus2 size={16} aria-hidden="true" />
              {submitting ? 'Đang lưu bản nháp...' : 'Lưu bản nháp (DRAFT)'}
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
            <code>{lastPublished.packageVersionId}</code>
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
            {drafts.map((draft) => (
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
                  <div className="ft-row" style={{ gap: 8 }}>
                    <strong>{draft.name}</strong>
                    <Badge tone="warning">
                      {`DRAFT · v${draft.versionNumber}`}
                    </Badge>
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
            ))}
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
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {published.map((pkg) => (
                  <tr key={pkg.packageVersionId}>
                    <td>
                      <div className="ft-row" style={{ gap: 6 }}>
                        <span style={{ fontWeight: 600 }}>{pkg.name}</span>
                        <Badge tone="success">{`v${pkg.versionNumber}`}</Badge>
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
                ))}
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
                  {item.annualInterestPct}%/năm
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
