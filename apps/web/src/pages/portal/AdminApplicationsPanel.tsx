import { usePageScroll, usePageSnapshot } from '../../hooks/usePageSnapshot';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileText, Lock, RefreshCw, XCircle } from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { ReportPdfPanel } from '../../components/ReportPdfPanel';
import { ErrorState } from '../../components/StateBlocks';
import { Badge } from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { getAssessmentApplication, subscribeAssessmentInvalidations } from '../../services/assessmentRemakeClient';
import { v2Phase06Client } from '../../services/v2Phase06Client';
import type { AssessmentDetail } from '../../types/assessmentRemake';
import type { V2AdminDecisionAction, V2Application, V2Report } from '../../types/v2Phase06';
import { AdminAssessmentList } from './assessment/AdminAssessmentList';
import { AssessmentDetailTabs } from './assessment/AssessmentDetailTabs';
import { assessmentStatus } from './assessment/assessmentPresentation';

export function AdminApplicationsPanel() {
  const { applicationId } = useParams();
  return applicationId ? <AdminApplicationDetailView key={applicationId} applicationId={applicationId} /> : <AdminAssessmentList />;
}

function AdminApplicationDetailView({
  applicationId,
}: {
  applicationId: string;
}) {
  const { pushToast } = useToast();
  const [app, setApp] = usePageSnapshot<V2Application | null>('admin-app:'+applicationId, null);
  const [report, setReport] = usePageSnapshot<V2Report | null>('admin-report:'+applicationId, null);
  const [detail, setDetail] = usePageSnapshot<AssessmentDetail | null>('admin-detail:'+applicationId, null);
  const [loading, setLoading] = useState(true);
  usePageScroll('admin-detail:'+applicationId, Boolean(app));
  const [error, setError] = useState('');
  const [reportPanelOpen, setReportPanelOpen] = useState(false);
  const [reportReloadSignal, setReportReloadSignal] = useState(0);

  const [reason, setReason] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [submittingAction, setSubmittingAction] =
    useState<V2AdminDecisionAction | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const idemRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const requestRef = useRef<AbortController | null>(null);
  const needsPollRef = useRef(true);
  const queuedRefreshRef = useRef(false);

  const loadDetail = useCallback(async function refreshDetail() {
    if (requestRef.current) {
      queuedRefreshRef.current = true;
      return;
    }
    const request = new AbortController();
    requestRef.current = request;
    try {
      const result = await getAssessmentApplication(applicationId, request.signal);
      if (request.signal.aborted) return;
      if (!result.ok) {
        setError(result.error.message);
        if (result.error.code === 'UNAUTHENTICATED' || result.error.code === 'FORBIDDEN') {
          needsPollRef.current = false;
          setApp(null);
          setDetail(null);
          setReport(null);
        }
        return;
      }
      const model = result.data;
      const application = model.application ?? model;
      setDetail(model);
      setApp(application);
      setError('');
      setLoading(false);
      needsPollRef.current = ['SUBMITTED', 'ANALYZING', 'PAYOUT_PENDING', 'PAYOUT_UNKNOWN'].includes(application.status) ||
        model.assessment?.contractStatus === 'PENDING' || model.assessment?.reportStatus === 'PENDING' ||
        model.assessment?.aiStatus === 'PENDING';

      if (model.availableActions?.canViewAssessmentReport === false) {
        setReport(null);
      } else if (model.documents?.assessmentReport?.status !== 'PENDING') {
        const response = await v2Phase06Client.reports.getReport('admin', applicationId, request.signal);
        if (request.signal.aborted) return;
        if (response.ok) {
          setReport((current) => current?.pdfVersionId === response.data.pdfVersionId && current.viewedAt ?
            { ...response.data, viewedAt: current.viewedAt } : response.data);
        } else if (response.error.code === 'NOT_FOUND' || response.error.code === 'FORBIDDEN' || response.error.code === 'UNAUTHENTICATED') {
          setReport(null);
        }
      }
    } finally {
      if (!request.signal.aborted) setLoading(false);
      if (requestRef.current === request) {
        requestRef.current = null;
        if (queuedRefreshRef.current && !request.signal.aborted) {
          queuedRefreshRef.current = false;
          void refreshDetail();
        }
      }
    }
  }, [applicationId, setApp, setDetail, setReport]);

  useEffect(() => {
    const subscription = new AbortController();
    let connected = false;
    const refresh = () => { if (!document.hidden) void loadDetail(); };
    const timer = setInterval(() => {
      if (needsPollRef.current && !connected && !requestRef.current) refresh();
    }, 2000);
    subscribeAssessmentInvalidations(
      (id) => { if (id === applicationId) refresh(); },
      subscription.signal,
      (value) => { connected = value; if (value) refresh(); },
    );
    void loadDetail();
    return () => {
      subscription.abort();
      requestRef.current?.abort();
      requestRef.current = null;
      queuedRefreshRef.current = false;
      clearInterval(timer);
    };
  }, [applicationId, loadDetail]);

  const activeVersion = detail?.documents?.assessmentReport?.versionId;
  const isReportViewed = Boolean(report?.viewedAt) && (!activeVersion || activeVersion === report?.pdfVersionId);
  const mayReview = detail?.availableActions?.canViewAssessmentReport ?? Boolean(report);
  const canDecide = app?.status === 'WAITING_FINTRUST_ADMIN' &&
    (detail?.availableActions?.canDecide ?? Boolean(report)) &&
    Boolean(report?.pdfVersionId) && isReportViewed;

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

    const actionLabel = decision === 'APPROVE' ? 'duyệt ngoại lệ' : 'từ chối';
    if (!window.confirm(`Xác nhận ${actionLabel} hồ sơ này?`)) return;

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
    requestRef.current?.abort();
    requestRef.current = null;
    setApp(res.data);
    void loadDetail();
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
    requestRef.current?.abort();
    requestRef.current = null;
    setApp(res.data);
    void loadDetail();
    pushToast(
      `Đã đối soát giải ngân hồ sơ ${applicationId} → ${assessmentStatus(res.data.status).label}.`,
      'success',
    );
  };

  const handleReportUpdate = useCallback((latest: V2Report | null) => {
    setReport(latest);
    if (latest?.viewedAt) void loadDetail();
  }, [loadDetail]);

  const backState = useLocation().state as { returnTo?: string; previousCursors?: string[] } | null;
  const backDestination = backState?.returnTo?.startsWith('/admin/applications?') ? backState.returnTo : '/admin/applications';
  const backLink = <Link to={backDestination} state={{ previousCursors: backState?.previousCursors }}
    className="ft-btn ft-btn-ghost ft-btn-sm"><ArrowLeft size={15} aria-hidden="true" />Quay lại danh sách hồ sơ</Link>;

  if (loading && !app) {
    return (
      <section className="ft-card ft-card-pad">
        <p role="status" style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          Đang tải chi tiết hồ sơ {applicationId}...
        </p>
      </section>
    );
  }

  if (!app) {
    return (
      <section className="ft-card ft-card-pad ft-stack-md">
        {backLink}
        <ErrorState title="Chưa thể mở hồ sơ" description={error || 'Không tìm thấy hồ sơ vay.'} onRetry={() => void loadDetail()} />
      </section>
    );
  }

  const reviewAction = app.status === 'WAITING_FINTRUST_ADMIN' && mayReview ? (
      <section
        className="ft-card ft-card-pad ft-stack-md"
        aria-label="Quyết định thẩm định của Admin FinTrust"
      >
        <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
          Quyết định thẩm định của Admin FinTrust
        </h2>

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
      </section>
  ) : null;

  const canReconcile = app.status === 'PAYOUT_UNKNOWN' &&
    (detail?.availableActions?.canReconcilePayout ?? true);
  const nextActions = (
    <div className="ft-stack-sm">
      <div className="ft-row ft-remake-wrap">
        {(detail?.availableActions?.canViewAssessmentReport ?? Boolean(report)) && (
          <Button aria-haspopup="dialog" onClick={() => setReportPanelOpen(true)}>
            <FileText size={16} aria-hidden="true" />Xem báo cáo
          </Button>
        )}
        {report && <Badge tone={isReportViewed ? 'success' : 'warning'}>
          {isReportViewed ? `Đã xác nhận đã xem v${report.pdfVersion}` : `Chưa xác nhận đã xem v${report.pdfVersion}`}
        </Badge>}
        {canReconcile && <Button disabled={reconciling} onClick={() => void handleReconcilePayout()}>
          {reconciling ? 'Đang đối soát…' : 'Đối soát giải ngân'}
        </Button>}
      </div>
      {canReconcile && decisionError && <p role="alert">{decisionError}</p>}
    </div>
  );

  return (
    <div className="ft-stack-md">
      <div className="ft-row-between ft-remake-wrap">
        {backLink}
        <Button variant="outline" onClick={() => void loadDetail()}><RefreshCw size={15} aria-hidden="true" />Làm mới hồ sơ</Button>
      </div>
      {error && <ErrorState title="Chưa thể cập nhật hồ sơ" description={error} onRetry={() => void loadDetail()} />}
      <AssessmentDetailTabs
        app={app}
        detail={detail}
        report={report}
        reviewAction={reviewAction}
        nextActions={nextActions}
        onOpenReport={() => setReportPanelOpen(true)}
      />
      {reportPanelOpen && (
        <ReportPdfPanel scope="admin" applicationId={app.id} reloadSignal={reportReloadSignal}
          onClose={() => setReportPanelOpen(false)} onReportUpdated={handleReportUpdate} />
      )}
    </div>
  );
}
