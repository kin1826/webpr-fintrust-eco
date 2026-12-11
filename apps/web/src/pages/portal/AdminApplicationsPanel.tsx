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
import { AutoDisbursementProgress } from '../../components/AutoDisbursementProgress';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { FhsFloorAssessmentBanner, FhsFloorBadge } from '../../components/FhsFloorBadge';
import { LoanApplicationPdfAction } from '../../components/LoanApplicationPdfAction';
import { ReportPdfPanel } from '../../components/ReportPdfPanel';
import { StellarProofSection } from '../../components/StellarProofSection';
import { Badge } from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { v2Phase06Client } from '../../services/v2Phase06Client';
import type {
  V2AdminDecisionAction,
  V2Application,
  V2InboxItem,
  V2Report,
} from '../../types/v2Phase06';
import { formatDateTime, formatVnd } from '../../utils/format';
import { cleanDisplayText } from '../../utils/displayText';
import {
  ADJUDICATION_OUTCOME_META,
  APP_STATUS_META,
  DECISION_SOURCE_LABELS,
  formatDomainReasonCode,
  REPORT_SOURCE_META,
} from '../../utils/lendingDemoMeta';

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
  const [outcomeFilter, setOutcomeFilter] = useState<string>('ALL');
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

  // Contract PASS applications do not belong in the Admin exception review queue
  const exceptionItems = items.filter(
    (a) => a.adjudication?.outcome !== 'CONTRACT_PASS',
  );

  const filtered = exceptionItems.filter((a) => {
    if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
    if (outcomeFilter !== 'ALL' && a.adjudication?.outcome !== outcomeFilter) {
      return false;
    }
    return true;
  });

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

        <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <label htmlFor="admin-outcome-filter" className="sr-only">
            Lọc theo phân loại ngoại lệ
          </label>
          <select
            id="admin-outcome-filter"
            className="ft-select"
            style={{ minWidth: 190 }}
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value)}
          >
            <option value="ALL">Tất cả ngoại lệ (TH2–TH3)</option>
            <option value="CONTRACT_FAIL">TH2 · Ngoại lệ Contract</option>
            <option value="FLOOR_NOT_MET">TH3 · Dưới điểm sàn FHS</option>
          </select>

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
              Đã duyệt → Chờ tổ chức
            </option>
            <option value="AWAITING_TERMS_ACCEPTANCE">Chờ ký điều khoản</option>
            <option value="PAYOUT_UNKNOWN">Chờ đối soát giải ngân</option>
            <option value="DISBURSED">Đã giải ngân</option>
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
                        <div className="ft-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                          {app.disbursementMode && (
                            <Badge
                              tone={
                                app.disbursementMode === 'AUTO'
                                  ? 'info'
                                  : 'neutral'
                              }
                            >
                              {app.disbursementMode === 'AUTO'
                                ? 'AUTO'
                                : 'MANUAL'}
                            </Badge>
                          )}
                        </div>
                        {app.adjudication?.outcome && (
                          <Badge
                            tone={
                              ADJUDICATION_OUTCOME_META[app.adjudication.outcome]
                                .tone
                            }
                          >
                            {
                              ADJUDICATION_OUTCOME_META[app.adjudication.outcome]
                                .label
                            }
                          </Badge>
                        )}
                        {app.adjudication?.reasonCodes &&
                          app.adjudication.reasonCodes.length > 0 && (
                            <div
                              style={{
                                fontSize: '0.75rem',
                                color: 'var(--ft-text-secondary)',
                              }}
                            >
                              Lý do:{' '}
                              {app.adjudication.reasonCodes
                                .map((c) => formatDomainReasonCode(c))
                                .join(', ')}
                            </div>
                          )}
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
  const [inboxEvents, setInboxEvents] = useState<V2InboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reportPanelOpen, setReportPanelOpen] = useState(false);
  const [reportReloadSignal, setReportReloadSignal] = useState(0);

  const [reason, setReason] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [submittingAction, setSubmittingAction] =
    useState<V2AdminDecisionAction | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const idemRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    const [appRes, repRes, inboxRes] = await Promise.all([
      v2Phase06Client.admin.getApplication(applicationId),
      v2Phase06Client.reports.getReport('admin', applicationId),
      v2Phase06Client.inbox.list(),
    ]);
    if (!appRes.ok) {
      setApp(null);
      setError(appRes.error.message);
      setLoading(false);
      return;
    }
    setApp(appRes.data);
    setReport(repRes.ok ? repRes.data : null);
    if (inboxRes.ok) {
      setInboxEvents(
        inboxRes.data.filter((item) => item.applicationId === applicationId),
      );
    }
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
        ? `Đã duyệt hồ sơ ${applicationId} và bàn giao sang tổ chức cho vay.`
        : `Đã từ chối hồ sơ ${applicationId}.`,
      decision === 'APPROVE' ? 'success' : 'info',
    );
  };

  const handleReconcilePayout = async () => {
    setReconciling(true);
    setDecisionError('');
    const res = await v2Phase06Client.admin.reconcilePayout(applicationId);
    setReconciling(false);
    if (!res.ok) {
      setDecisionError(res.error.message);
      return;
    }
    setApp(res.data);
    pushToast(
      `Đã đối soát giải ngân hồ sơ ${applicationId} → ${APP_STATUS_META[res.data.status].label}.`,
      'success',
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

        {/* Adjudication, Exception Reason Codes, Decision Sources & Payout */}
        {(app.adjudication || app.decisions || app.disbursementMode || app.payout) && (
          <div
            className="ft-stack-sm"
            style={{
              padding: '14px 16px',
              borderRadius: 10,
              border: '1px solid var(--ft-border)',
              background: 'var(--ft-bg-subtle)',
              fontSize: '0.875rem',
            }}
          >
            <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
              {app.adjudication?.outcome && (
                <Badge
                  tone={ADJUDICATION_OUTCOME_META[app.adjudication.outcome].tone}
                >
                  {ADJUDICATION_OUTCOME_META[app.adjudication.outcome].label}
                </Badge>
              )}
              {app.disbursementMode && (
                <Badge tone={app.disbursementMode === 'AUTO' ? 'info' : 'neutral'}>
                  {app.disbursementMode === 'AUTO'
                    ? 'Giải ngân tự động (AUTO)'
                    : 'Giải ngân thủ công (MANUAL)'}
                </Badge>
              )}
              <Badge tone={app.lenderHandedOffAt ? 'success' : 'warning'}>
                {app.lenderHandedOffAt
                  ? 'Đã bàn giao cho tổ chức'
                  : 'Chưa bàn giao (Lender thấy: FinTrust đang phân tích)'}
              </Badge>
            </div>

            {app.adjudication?.reasonCodes &&
              app.adjudication.reasonCodes.length > 0 && (
                <div className="ft-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <strong>Mã lý do ngoại lệ:</strong>
                  {app.adjudication.reasonCodes.map((code) => (
                    <Badge key={code} tone="warning">
                      {`${code} · ${formatDomainReasonCode(code)}`}
                    </Badge>
                  ))}
                </div>
              )}

            <div className="ft-grid ft-grid-2" style={{ fontSize: '0.8125rem' }}>
              <div>
                <strong>Nguồn quyết định FinTrust:</strong>{' '}
                {app.decisions?.fintrust
                  ? `${DECISION_SOURCE_LABELS[app.decisions.fintrust.source]} (${app.decisions.fintrust.decision})`
                  : 'Chưa có'}
              </div>
              <div>
                <strong>Nguồn quyết định Tổ chức:</strong>{' '}
                {app.decisions?.bank
                  ? `${DECISION_SOURCE_LABELS[app.decisions.bank.source]} (${app.decisions.bank.decision})`
                  : 'Chưa có'}
              </div>
              {app.payout && (
                <>
                  <div>
                    <strong>Trạng thái giải ngân:</strong>{' '}
                    <code>{app.payout.status}</code>
                    {app.payout.reference ? ` · ${app.payout.reference}` : ''}
                  </div>
                  <div>
                    <strong>Số tiền đã giải ngân:</strong>{' '}
                    {app.payout.disbursedAmountVnd != null
                      ? formatVnd(app.payout.disbursedAmountVnd)
                      : 'Chưa xác nhận'}
                  </div>
                </>
              )}
            </div>

            {app.status === 'PAYOUT_UNKNOWN' && (
              <div className="ft-row" style={{ gap: 8 }}>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={reconciling}
                  onClick={() => void handleReconcilePayout()}
                >
                  {reconciling ? 'Đang đối soát...' : 'Đối soát giải ngân ngay'}
                </Button>
              </div>
            )}
          </div>
        )}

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
          <LoanApplicationPdfAction scope="admin" applicationId={app.id} />
          {report && (
            <>
              <Badge tone={isReportViewed ? 'success' : 'warning'}>
                {isReportViewed
                  ? `Bạn đã xác nhận xem báo cáo v${report.pdfVersion}`
                  : `Chưa xác nhận xem báo cáo v${report.pdfVersion}`}
              </Badge>
              {report.source && (
                <Badge tone={REPORT_SOURCE_META[report.source].tone}>
                  {REPORT_SOURCE_META[report.source].label}
                </Badge>
              )}
            </>
          )}
        </div>
      </section>

      {/* AUTO-01 Progress, Decision Source & Durable History */}
      <AutoDisbursementProgress app={app} inboxEvents={inboxEvents} />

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
