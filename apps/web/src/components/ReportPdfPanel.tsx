import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  RefreshCw,
  X,
} from 'lucide-react';
import { Button } from './Button';
import { Badge } from './StatusBadge';
import { useToast } from '../context/ToastContext';
import { v2Phase06Client } from '../services/v2Phase06Client';
import type {
  V2Report,
  V2ReportPdfPayload,
  V2ReviewScope,
} from '../types/v2Phase06';
import { formatDateTime } from '../utils/format';
import { REPORT_SOURCE_META } from '../utils/lendingDemoMeta';

export interface ReportPdfPanelProps {
  scope: V2ReviewScope;
  applicationId: string;
  reloadSignal?: number;
  onClose: () => void;
  onReportUpdated?: (report: V2Report | null) => void;
}

export function ReportPdfPanel({
  scope,
  applicationId,
  reloadSignal = 0,
  onClose,
  onReportUpdated,
}: ReportPdfPanelProps) {
  const { pushToast } = useToast();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const [report, setReport] = useState<V2Report | null>(null);
  const [reportLoading, setReportLoading] = useState(true);
  const [reportError, setReportError] = useState<string | null>(null);

  const [previewStatus, setPreviewStatus] = useState<
    'idle' | 'loading' | 'loaded' | 'error'
  >('idle');
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfPayload, setPdfPayload] = useState<V2ReportPdfPayload | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [versionChangedNotice, setVersionChangedNotice] = useState<
    string | null
  >(null);

  const [acknowledging, setAcknowledging] = useState(false);
  const [ackError, setAckError] = useState<string | null>(null);

  const previousVersionIdRef = useRef<string | null>(null);
  const activeUrlRef = useRef<string | null>(null);

  const revokeUrl = useCallback(() => {
    if (activeUrlRef.current) {
      try {
        URL.revokeObjectURL(activeUrlRef.current);
      } catch {
        // Ignore in non-DOM environments
      }
      activeUrlRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      requestIdRef.current++;
      revokeUrl();
    },
    [revokeUrl],
  );

  const loadPdfForReport = useCallback(
    async (targetReport: V2Report, requestId = ++requestIdRef.current) => {
      setPreviewStatus('loading');
      setPdfError(null);
      setPdfPayload(null);
      setPdfUrl(null);
      revokeUrl();

      const pdfRes = await v2Phase06Client.reports.fetchPdfByPath(
        targetReport.pdfPath,
        {
          download: false,
          pdfVersionId: targetReport.pdfVersionId,
          pdfVersion: targetReport.pdfVersion,
        },
      );
      if (requestId !== requestIdRef.current) return;
      if (!pdfRes.ok) {
        setPreviewStatus('error');
        setPdfError(pdfRes.error.message);
        return;
      }

      setPdfPayload(pdfRes.data);
      if (
        typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function'
      ) {
        const nextUrl = URL.createObjectURL(pdfRes.data.blob);
        activeUrlRef.current = nextUrl;
        setPdfUrl(nextUrl);
      }
      setPreviewStatus('loaded');
    },
    [revokeUrl],
  );

  const loadReportAndPdf = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setReportLoading(true);
    setReportError(null);
    setAckError(null);

    const res = await v2Phase06Client.reports.getReport(scope, applicationId);
    if (requestId !== requestIdRef.current) return;
    if (!res.ok) {
      setReport(null);
      setReportError(res.error.message);
      setReportLoading(false);
      onReportUpdated?.(null);
      return;
    }

    const nextReport = res.data;
    if (
      previousVersionIdRef.current &&
      previousVersionIdRef.current !== nextReport.pdfVersionId
    ) {
      setVersionChangedNotice(
        `Báo cáo đã có phiên bản mới (v${nextReport.pdfVersion} · ${nextReport.pdfVersionId}). Vui lòng xem trước PDF mới và bấm Đánh dấu đã xem lại.`,
      );
    }
    previousVersionIdRef.current = nextReport.pdfVersionId;

    setReport(nextReport);
    setReportLoading(false);
    onReportUpdated?.(nextReport);

    await loadPdfForReport(nextReport, requestId);
  }, [applicationId, loadPdfForReport, onReportUpdated, scope]);

  useEffect(() => {
    void loadReportAndPdf();
  }, [loadReportAndPdf, reloadSignal]);

  const handleDownloadPdf = async () => {
    if (
      !report ||
      previewStatus !== 'loaded' ||
      pdfPayload?.pdfVersionId !== report.pdfVersionId
    ) {
      return;
    }
    setDownloading(true);
    const res = await v2Phase06Client.reports.fetchPdfByPath(report.pdfPath, {
      download: true,
      pdfVersionId: report.pdfVersionId,
      pdfVersion: report.pdfVersion,
    });
    setDownloading(false);

    if (!res.ok) {
      setPdfError(res.error.message);
      return;
    }

    if (typeof document === 'undefined' || typeof URL === 'undefined') return;
    const downloadUrl = URL.createObjectURL(res.data.blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = res.data.filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(downloadUrl);
      } catch {
        // Ignore cleanup errors
      }
    }, 1000);
    pushToast(`Đang tải báo cáo PDF phiên bản v${report.pdfVersion}.`, 'info');
  };

  const isViewed = Boolean(report?.viewedAt);
  const canMarkViewed =
    Boolean(report) &&
    previewStatus === 'loaded' &&
    Boolean(pdfUrl) &&
    pdfPayload?.pdfVersionId === report?.pdfVersionId &&
    !isViewed &&
    !acknowledging;

  const handleMarkViewed = async () => {
    if (!report || !canMarkViewed) return;
    setAckError(null);
    setAcknowledging(true);
    const res = await v2Phase06Client.reports.markViewed(
      scope,
      applicationId,
      report.pdfVersionId,
    );
    setAcknowledging(false);

    if (!res.ok) {
      setAckError(res.error.message);
      if (res.error.code === 'REPORT_VERSION_STALE') {
        setVersionChangedNotice(
          'Phiên bản báo cáo vừa được cập nhật. Đang tải lại bản mới để bạn xem và xác nhận lại.',
        );
        void loadReportAndPdf();
      }
      return;
    }

    const updated: V2Report = {
      ...report,
      viewedAt: res.data.viewedAt,
    };
    setReport(updated);
    setVersionChangedNotice(null);
    onReportUpdated?.(updated);
    pushToast(
      `Đã xác nhận xem báo cáo PDF phiên bản v${report.pdfVersion}.`,
      'success',
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className="ft-report-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="ft-report-dialog-header ft-row-between">
        <div className="ft-row" style={{ gap: 8 }}>
          <FileText size={20} color="var(--ft-primary)" aria-hidden="true" />
          <div>
            <h2 id={titleId} style={{ margin: 0, fontSize: '1.125rem' }}>
              Báo cáo thẩm định PDF
            </h2>
            {report && (
              <div
                style={{
                  fontSize: '0.8125rem',
                  color: 'var(--ft-text-secondary)',
                  overflowWrap: 'anywhere',
                }}
              >
                Mã hồ sơ: <code>{applicationId}</code> · Phiên bản:{' '}
                <strong>{`v${report.pdfVersion}`}</strong> (
                <code>{report.pdfVersionId}</code>)
              </div>
            )}
          </div>
        </div>

        <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {report && (
            <>
              <Badge tone={isViewed ? 'success' : 'warning'}>
                {isViewed
                  ? `Đã xác nhận xem (v${report.pdfVersion})`
                  : `Chưa xác nhận xem (v${report.pdfVersion})`}
              </Badge>
              {report.source && (
                <Badge tone={REPORT_SOURCE_META[report.source].tone}>
                  {REPORT_SOURCE_META[report.source].label}
                </Badge>
              )}
              {report.audience === 'LENDER_STAFF' && (
                <Badge tone="neutral">PDF rút gọn (Staff)</Badge>
              )}
            </>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadReportAndPdf()}
            disabled={reportLoading || previewStatus === 'loading'}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Làm mới
          </Button>
          <Button variant="ghost" size="sm" onClick={onClose}>
            <X size={15} aria-hidden="true" />
            Đóng
          </Button>
        </div>
      </header>

      <div className="ft-report-dialog-body ft-stack-md">
        {versionChangedNotice && (
          <div className="ft-alert ft-alert-warning" role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <span>{versionChangedNotice}</span>
          </div>
        )}

        {reportLoading ? (
          <p role="status" style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Đang tải thông tin báo cáo thẩm định...
          </p>
        ) : reportError || !report ? (
          <div className="ft-alert ft-alert-danger ft-row-between" role="alert">
            <span>{reportError ?? 'Không thể tải báo cáo thẩm định.'}</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void loadReportAndPdf()}
            >
              Thử lại
            </Button>
          </div>
        ) : (
          <>
            {/* Report Metadata & Simulated Score Summary */}
            <div
              className="ft-grid ft-grid-3"
              style={{
                padding: 12,
                borderRadius: 'var(--ft-radius-sm)',
                backgroundColor: 'var(--ft-bg)',
                border: '1px solid var(--ft-border)',
              }}
            >
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                  Phiên bản PDF &amp; Mô hình
                </div>
                <strong>{`v${report.pdfVersion}`}</strong>{' '}
                <span
                  style={{
                    fontSize: '0.8125rem',
                    color: 'var(--ft-text-secondary)',
                  }}
                >
                  ({report.version} · {report.modelVersion})
                </span>
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                  Điểm tổng hợp (0–100)
                </div>
                <strong>
                  {report.score !== null
                    ? `${report.score} / 100`
                    : 'Ẩn theo vai trò / chưa có'}
                </strong>
                {report.components && (
                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--ft-text-secondary)',
                    }}
                  >
                    D: {report.components.D ?? '—'} · A:{' '}
                    {report.components.A ?? '—'} · R: {report.components.R ?? '—'}{' '}
                    · I: {report.components.I ?? '—'}
                  </div>
                )}
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                  Thời điểm lập báo cáo
                </div>
                <span>{formatDateTime(report.generatedAt)}</span>
              </div>
            </div>

            <p
              style={{
                margin: 0,
                fontSize: '0.875rem',
                color: 'var(--ft-text-secondary)',
              }}
            >
              <strong>Tóm tắt đánh giá:</strong> {report.summary}
            </p>

            {/* PDF Preview Container */}
            {previewStatus === 'loading' ? (
              <div
                role="status"
                style={{
                  padding: 32,
                  textAlign: 'center',
                  borderRadius: 'var(--ft-radius-sm)',
                  border: '1px dashed var(--ft-border-strong)',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                Đang tải bản xem trước PDF phiên bản{' '}
                <strong>{`v${report.pdfVersion}`}</strong>...
              </div>
            ) : previewStatus === 'error' ? (
              <div
                className="ft-alert ft-alert-danger ft-row-between"
                role="alert"
                style={{ flexWrap: 'wrap', gap: 10 }}
              >
                <span>
                  {pdfError ??
                    'Không thể tải bản xem trước PDF. Bạn chưa thể đánh dấu đã xem.'}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void loadPdfForReport(report)}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  Thử lại
                </Button>
              </div>
            ) : previewStatus === 'loaded' ? (
              <div
                className="ft-stack-sm"
                style={{
                  border: '1px solid var(--ft-border)',
                  borderRadius: 'var(--ft-radius-sm)',
                  overflow: 'hidden',
                }}
              >
                {pdfUrl ? (
                  <iframe
                    title={`Xem trước PDF báo cáo ${report.id} (v${report.pdfVersion})`}
                    src={pdfUrl}
                    style={{
                      width: '100%',
                      height: 'clamp(280px, 58dvh, 760px)',
                      border: 'none',
                      display: 'block',
                      backgroundColor: '#f1f5f9',
                    }}
                  />
                ) : (
                  <div style={{ padding: 16, fontSize: '0.875rem' }}>
                    Trình duyệt này không hỗ trợ xem trước. Dùng trình duyệt hỗ
                    trợ PDF để xem và xác nhận.
                  </div>
                )}
              </div>
            ) : null}

            {/* Action Bar: Download PDF (?download=true) + Mark as Viewed (PUT .../viewed) */}
            <div className="ft-report-dialog-actions ft-row-between">
              <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    downloading ||
                    previewStatus !== 'loaded' ||
                    !pdfPayload ||
                    pdfPayload.pdfVersionId !== report.pdfVersionId
                  }
                  onClick={() => void handleDownloadPdf()}
                >
                  <Download size={15} aria-hidden="true" />
                  {downloading
                    ? 'Đang tải PDF...'
                    : `Tải PDF (v${report.pdfVersion})`}
                </Button>

                {isViewed ? (
                  <span
                    className="ft-row"
                    style={{
                      gap: 6,
                      fontSize: '0.875rem',
                      color: 'var(--ft-success-text, #065f46)',
                      fontWeight: 600,
                    }}
                  >
                    <CheckCircle2 size={16} aria-hidden="true" />
                    Đã đánh dấu đã xem (v{report.pdfVersion})
                    {report.viewedAt
                      ? ` lúc ${formatDateTime(report.viewedAt)}`
                      : ''}
                  </span>
                ) : (
                  <Button
                    size="sm"
                    disabled={!canMarkViewed}
                    onClick={() => void handleMarkViewed()}
                  >
                    <Eye size={15} aria-hidden="true" />
                    {acknowledging
                      ? 'Đang xác nhận...'
                      : `Đánh dấu đã xem (v${report.pdfVersion})`}
                  </Button>
                )}
              </div>

              {!isViewed && previewStatus !== 'loaded' && (
                <span
                  style={{
                    fontSize: '0.8125rem',
                    color: 'var(--ft-text-muted)',
                  }}
                >
                  Nút Đánh dấu đã xem chỉ mở sau khi bản xem trước PDF tải xong.
                </span>
              )}
            </div>

            {ackError && (
              <div className="ft-alert ft-alert-danger" role="alert">
                {ackError}
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
