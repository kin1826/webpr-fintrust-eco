import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  FileText,
  Lock,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { FhsFloorAssessmentBanner, FhsFloorBadge } from '../../components/FhsFloorBadge';
import { ReportPdfPanel } from '../../components/ReportPdfPanel';
import { StellarProofSection } from '../../components/StellarProofSection';
import { Badge } from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { v2Phase06Client } from '../../services/v2Phase06Client';
import type {
  V2AdminDecisionAction,
  V2Application,
  V2ApplicationStatus,
  V2Report,
} from '../../types/v2Phase06';
import { formatDateTime, formatVnd } from '../../utils/format';
import { cleanDisplayText } from '../../utils/displayText';

const APP_STATUS_META: Record<
  V2ApplicationStatus,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }
> = {
  DRAFT: { label: 'Bản nháp', tone: 'neutral' },
  SUBMITTED: { label: 'Đã nộp', tone: 'info' },
  ANALYZING: { label: 'Đang phân tích', tone: 'info' },
  WAITING_FINTRUST_ADMIN: { label: 'Chờ FinTrust Admin', tone: 'warning' },
  FINTRUST_DECLINED: { label: 'FinTrust đã từ chối', tone: 'danger' },
  PENDING_BANK_CONFIRMATION: { label: 'Chờ ngân hàng xác nhận', tone: 'success' },
  BANK_DECLINED: { label: 'Ngân hàng từ chối', tone: 'danger' },
  AWAITING_TERMS_ACCEPTANCE: { label: 'Chờ ký điều khoản', tone: 'info' },
  TERMS_EXPIRED: { label: 'Điều khoản hết hạn', tone: 'danger' },
  PAYOUT_PENDING: { label: 'Đang giải ngân', tone: 'info' },
  PAYOUT_UNKNOWN: { label: 'Chờ đối soát giải ngân', tone: 'warning' },
  PAYOUT_FAILED: { label: 'Giải ngân thất bại', tone: 'danger' },
  DISBURSED: { label: 'Đã giải ngân', tone: 'success' },
};

export function AdminApplicationsPanel() {
  const { applicationId } = useParams();
  if (applicationId) {
    return <AdminApplicationDetailView applicationId={applicationId} />;
  }
  return <AdminReviewQueueList />;
}

function AdminReviewQueueList() {
  const [items, setItems] = useState<V2Application[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    void v2Phase06Client.admin.listReviewQueue().then((res) => {
      if (!active) return;
      if (res.ok) {
        setItems(res.data);
        setError('');
      } else {
        setError(res.error.message);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [tick]);

  const filtered =
    statusFilter === 'ALL'
      ? items
      : items.filter((a) => a.status === statusFilter);

  return (
    <section
      className="ft-card ft-card-pad ft-stack-md"
      aria-label="Hàng đợi hồ sơ chờ Admin FinTrust"
    >
      <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="ft-row" style={{ gap: 8 }}>
          <ClipboardList size={18} color="var(--ft-primary)" aria-hidden="true" />
          <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
            Hàng đợi thẩm định FinTrust ({filtered.length})
          </h2>
        </div>

        <div className="ft-row" style={{ gap: 8 }}>
          <label htmlFor="admin-queue-filter" className="sr-only">
            Lọc theo trạng thái
          </label>
          <select
            id="admin-queue-filter"
            className="ft-select"
            style={{ minWidth: 200 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="WAITING_FINTRUST_ADMIN">Chờ FinTrust Admin</option>
            <option value="PENDING_BANK_CONFIRMATION">
              Đã duyệt → Chờ ngân hàng
            </option>
            <option value="FINTRUST_DECLINED">FinTrust đã từ chối</option>
          </select>

          <Button
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              setTick((v) => v + 1);
            }}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Làm mới
          </Button>
        </div>
      </div>

      {loading ? (
        <p role="status" style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          Đang tải hàng đợi hồ sơ...
        </p>
      ) : error ? (
        <div className="ft-alert ft-alert-danger" role="alert">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          Chưa có hồ sơ nào phù hợp bộ lọc hiện tại.
        </p>
      ) : (
        <div className="ft-table-wrap">
          <table className="ft-table">
            <thead>
              <tr>
                <th>Mã hồ sơ &amp; Người vay</th>
                <th>Tổ chức &amp; Gói vay</th>
                <th>Số tiền &amp; Kỳ hạn</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((app) => {
                const statusMeta = APP_STATUS_META[app.status];
                return (
                  <tr key={app.id}>
                    <td>
                      <code>{app.id}</code>
                      {app.borrowerName && (
                        <div
                          style={{
                            fontSize: '0.8125rem',
                            color: 'var(--ft-text-secondary)',
                          }}
                        >
                          {app.borrowerName}
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        {cleanDisplayText(app.organizationName) ||
                          app.organizationId}
                      </div>
                      <div
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-secondary)',
                        }}
                      >
                        {cleanDisplayText(app.packageName) || app.packageId}
                      </div>
                    </td>
                    <td className="tabular-nums">
                      <strong>{formatVnd(app.amountVnd)}</strong>
                      <div
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-secondary)',
                        }}
                      >
                        {app.termMonths} tháng
                      </div>
                    </td>
                    <td>
                      <div className="ft-stack-sm" style={{ gap: 6 }}>
                        <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                        <FhsFloorBadge assessment={app.fhsFloorAssessment} />
                      </div>
                    </td>
                    <td>
                      <Link
                        to={`/admin/applications/${encodeURIComponent(app.id)}`}
                        className="ft-btn ft-btn-primary ft-btn-sm"
                      >
                        Mở hồ sơ
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function AdminApplicationDetailView({
  applicationId,
}: {
  applicationId: string;
}) {
  const { pushToast } = useToast();
  const [app, setApp] = useState<V2Application | null>(null);
  const [report, setReport] = useState<V2Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reportPanelOpen, setReportPanelOpen] = useState(false);
  const [reportReloadSignal, setReportReloadSignal] = useState(0);

  const [reason, setReason] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [submittingAction, setSubmittingAction] =
    useState<V2AdminDecisionAction | null>(null);
  const idemRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    const [appRes, repRes] = await Promise.all([
      v2Phase06Client.admin.getApplication(applicationId),
      v2Phase06Client.reports.getReport('admin', applicationId),
    ]);
    if (!appRes.ok) {
      setApp(null);
      setError(appRes.error.message);
      setLoading(false);
      return;
    }
    setApp(appRes.data);
    setReport(repRes.ok ? repRes.data : null);
    setLoading(false);
  }, [applicationId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const isReportViewed = Boolean(report?.viewedAt);
  const canDecide =
    app?.status === 'WAITING_FINTRUST_ADMIN' &&
    Boolean(report?.pdfVersionId) &&
    isReportViewed;

  const handleDecision = async (
    decision: V2AdminDecisionAction,
    e?: FormEvent,
  ) => {
    if (e) e.preventDefault();
    setDecisionError('');

    if (!canDecide || !report) {
      setDecisionError(
        'Bạn phải mở báo cáo PDF phiên bản hiện hành và bấm Đánh dấu đã xem trước khi quyết định.',
      );
      return;
    }
    if (reason.trim().length < 5) {
      setDecisionError('Vui lòng nhập lý do quyết định tối thiểu 5 ký tự.');
      return;
    }

    const fingerprint = `${applicationId}:${decision}:${reason.trim()}:${report.pdfVersionId}`;
    if (idemRef.current?.fingerprint !== fingerprint) {
      idemRef.current = {
        fingerprint,
        key:
          globalThis.crypto?.randomUUID?.() ??
          `admin-dec-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      };
    }

    setSubmittingAction(decision);
    const res = await v2Phase06Client.admin.submitDecision(
      applicationId,
      {
        decision,
        reason: reason.trim(),
        reportVersionId: report.pdfVersionId,
      },
      idemRef.current.key,
    );
    setSubmittingAction(null);

    if (!res.ok) {
      if (res.error.code === 'REPORT_VERSION_STALE') {
        setDecisionError(
          'Báo cáo đã có phiên bản mới. Hệ thống đã tải lại báo cáo — vui lòng xem trước PDF mới và bấm Đánh dấu đã xem trước khi quyết định.',
        );
        setReportPanelOpen(true);
        setReportReloadSignal((n) => n + 1);
        void loadDetail();
        return;
      }
      if (res.error.code === 'REPORT_VIEW_REQUIRED') {
        setDecisionError(
          'Tài khoản Admin hiện tại chưa xác nhận đã xem phiên bản báo cáo hiện hành. Vui lòng mở PDF và bấm Đánh dấu đã xem.',
        );
        setReportPanelOpen(true);
        setReportReloadSignal((n) => n + 1);
        void loadDetail();
        return;
      }
      setDecisionError(res.error.message);
      return;
    }

    idemRef.current = null;
    setApp(res.data);
    setReason('');
    pushToast(
      decision === 'APPROVE'
        ? `Đã duyệt hồ sơ ${applicationId} và chuyển sang bước ngân hàng xác nhận.`
        : `Đã từ chối hồ sơ ${applicationId}.`,
      decision === 'APPROVE' ? 'success' : 'info',
    );
  };

  if (loading) {
    return (
      <section className="ft-card ft-card-pad">
        <p role="status" style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          Đang tải chi tiết hồ sơ {applicationId}...
        </p>
      </section>
    );
  }

  if (error || !app) {
    return (
      <section className="ft-card ft-card-pad ft-stack-md">
        <Link to="/admin/review-queue" className="ft-btn ft-btn-ghost ft-btn-sm">
          <ArrowLeft size={15} aria-hidden="true" />
          Quay lại hàng đợi Admin
        </Link>
        <div className="ft-alert ft-alert-danger" role="alert">
          {error || 'Không tìm thấy hồ sơ vay.'}
        </div>
      </section>
    );
  }

  const statusMeta = APP_STATUS_META[app.status];

  return (
    <div className="ft-stack-lg">
      <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <Link to="/admin/review-queue" className="ft-btn ft-btn-ghost ft-btn-sm">
          <ArrowLeft size={15} aria-hidden="true" />
          Quay lại hàng đợi Admin
        </Link>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadDetail()}
        >
          <RefreshCw size={14} aria-hidden="true" />
          Làm mới hồ sơ
        </Button>
      </div>

      {/* Application Summary */}
      <section
        className="ft-card ft-card-pad ft-stack-md"
        aria-label="Thông tin chi tiết hồ sơ vay (Admin)"
      >
        <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
              Hồ sơ <code>{app.id}</code>
            </h2>
            <div style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
              Tổ chức: <strong>{app.organizationName ?? app.organizationId}</strong>{' '}
              · Gói vay: <strong>{app.packageName ?? app.packageId}</strong>
            </div>
          </div>
          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
        </div>

        <div className="ft-grid ft-grid-3">
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
              Số tiền &amp; Kỳ hạn đề nghị
            </div>
            <strong className="tabular-nums">
              {formatVnd(app.amountVnd)} · {app.termMonths} tháng
            </strong>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
              Phiên bản gói vay gắn cố định
            </div>
            <code style={{ overflowWrap: 'anywhere' }}>{app.packageVersionId}</code>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
              Thời điểm nộp hồ sơ
            </div>
            <span>{app.submittedAt ? formatDateTime(app.submittedAt) : '—'}</span>
          </div>
        </div>

        <FhsFloorAssessmentBanner assessment={app.fhsFloorAssessment} />

        {app.publicReason && (
          <div className="ft-alert ft-alert-info" role="status">
            <span>
              <strong>Lý do quyết định đã ghi nhận:</strong> {app.publicReason}
            </span>
          </div>
        )}

        <div className="ft-row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <Button
            aria-haspopup="dialog"
            onClick={() => setReportPanelOpen(true)}
          >
            <FileText size={16} aria-hidden="true" />
            Xem báo cáo
          </Button>
          {report && (
            <Badge tone={isReportViewed ? 'success' : 'warning'}>
              {isReportViewed
                ? `Bạn đã xác nhận xem báo cáo v${report.pdfVersion}`
                : `Chưa xác nhận xem báo cáo v${report.pdfVersion}`}
            </Badge>
          )}
        </div>
      </section>

      {/* BE-05 Bằng chứng Stellar (tách biệt với trạng thái xét duyệt hồ sơ) */}
      <StellarProofSection proof={app.blockchainProof} />

      {/* Floating PDF Report Dialog */}
      {reportPanelOpen && (
        <ReportPdfPanel
          scope="admin"
          applicationId={app.id}
          reloadSignal={reportReloadSignal}
          onClose={() => setReportPanelOpen(false)}
          onReportUpdated={setReport}
        />
      )}

      {/* Admin Decision Gate */}
      <section
        className="ft-card ft-card-pad ft-stack-md"
        aria-label="Quyết định thẩm định của Admin FinTrust"
      >
        <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
          Quyết định thẩm định của Admin FinTrust
        </h2>

        {app.status !== 'WAITING_FINTRUST_ADMIN' ? (
          <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Hồ sơ đã rời hàng đợi chờ FinTrust Admin (trạng thái hiện tại:{' '}
            <strong>{statusMeta.label}</strong>).
          </p>
        ) : (
          <>
            {!isReportViewed && (
              <div className="ft-alert ft-alert-warning" role="status">
                <Lock size={17} aria-hidden="true" />
                <span>
                  Thao tác <strong>Duyệt / Từ chối</strong> đang bị khóa. Tài
                  khoản Admin hiện tại cần bấm <strong>Xem báo cáo</strong>, chờ
                  bản xem trước PDF hiện hành (
                  <code>
                    {report ? `v${report.pdfVersion}` : 'mới nhất'}
                  </code>
                  ) tải thành công và bấm <strong>Đánh dấu đã xem</strong> trước
                  khi ra quyết định.
                </span>
              </div>
            )}

            <form
              onSubmit={(e) => e.preventDefault()}
              className="ft-stack-md"
              noValidate
            >
              <FormField
                label="Lý do quyết định (bắt buộc, lưu audit)"
                required
                helpText="Ghi rõ căn cứ thẩm định tối thiểu 5 ký tự."
              >
                {(props) => (
                  <textarea
                    {...props}
                    rows={3}
                    className="ft-input"
                    value={reason}
                    disabled={!canDecide || submittingAction !== null}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Ví dụ: Đã đối chiếu báo cáo PDF v1, dòng tiền ổn định, chuyển ngân hàng xác nhận."
                  />
                )}
              </FormField>

              {decisionError && (
                <div className="ft-alert ft-alert-danger" role="alert">
                  {decisionError}
                </div>
              )}

              <div className="ft-row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <Button
                  type="button"
                  disabled={!canDecide || submittingAction !== null}
                  onClick={() => void handleDecision('APPROVE')}
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  {submittingAction === 'APPROVE'
                    ? 'Đang duyệt...'
                    : 'Duyệt hồ sơ'}
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  disabled={!canDecide || submittingAction !== null}
                  onClick={() => void handleDecision('DECLINE')}
                >
                  <XCircle size={16} aria-hidden="true" />
                  {submittingAction === 'DECLINE'
                    ? 'Đang từ chối...'
                    : 'Từ chối hồ sơ'}
                </Button>
              </div>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
