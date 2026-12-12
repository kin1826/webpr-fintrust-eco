import { usePageScroll, usePageSnapshot, useBackgroundRefresh } from '../../hooks/usePageSnapshot';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  FileText,
  Info,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { AutoDisbursementProgress } from '../../components/AutoDisbursementProgress';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { FhsFloorAssessmentBanner, FhsFloorBadge } from '../../components/FhsFloorBadge';
import { LoanApplicationPdfAction } from '../../components/LoanApplicationPdfAction';
import { ReportPdfPanel } from '../../components/ReportPdfPanel';
import { StellarProofSection } from '../../components/StellarProofSection';
import { Badge } from '../../components/StatusBadge';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import { v2Phase06Client } from '../../services/v2Phase06Client';
import type { V2Membership } from '../../types/v2Phase04';
import {
  isLenderAnalysisNotice,
  type V2Application,
  type V2InboxItem,
  type V2LenderAnalysisNotice,
  type V2Report,
} from '../../types/v2Phase06';
import { formatDateTime, formatVnd } from '../../utils/format';
import { cleanDisplayText } from '../../utils/displayText';
import {
  DECISION_SOURCE_LABELS,
  REPORT_SOURCE_META,
} from '../../utils/lendingDemoMeta';
import { assessmentStatus } from './assessment/assessmentPresentation';

export function LenderApplicationsPanel() {
  const { applicationId } = useParams();
  if (applicationId) {
    return <LenderApplicationDetailView key={applicationId} applicationId={applicationId} />;
  }
  return <LenderApplicationsList />;
}

function LenderApplicationsList() {
  const { session } = useSession();
  const isStaff = session?.role === 'LENDER_STAFF';
  const [cachedItems, setItems] = usePageSnapshot<V2Application[] | null>('lender-applications', null);
  const items = cachedItems ?? [];
  usePageScroll('lender-list', cachedItems !== null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  const refreshList = useCallback(async () => {
    const res = await v2Phase06Client.lender.listApplications();
    if (res.ok) {
      setItems(isStaff ? res.data.filter(app => app.disbursementMode !== 'AUTO') : res.data);
      setError('');
    } else {
      if (['UNAUTHENTICATED', 'FORBIDDEN'].includes(res.error.code)) setItems(null);
      setError(res.error.message);
    }
    setLoading(false);
  }, [isStaff, setItems]);
  const refreshForTick = useCallback(() => refreshList(), [refreshList, tick]);
  useBackgroundRefresh(refreshForTick);

  return (
    <section
      className="ft-card ft-card-pad ft-stack-md"
      aria-label="Danh sách hồ sơ vay của tổ chức"
    >
      <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="ft-row" style={{ gap: 8 }}>
          <FileText size={18} color="var(--ft-primary)" aria-hidden="true" />
          <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
            {isStaff
              ? `Hồ sơ được phân công cho bạn (${items.length})`
              : `Hồ sơ vay trong tổ chức (${items.length})`}
          </h2>
        </div>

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

      {isStaff && (
        <div className="ft-alert ft-alert-info" role="note">
          <Info size={16} aria-hidden="true" />
          <span>
            Vai trò <code>LENDER_STAFF</code> chỉ xem các hồ sơ đã được Owner
            hoặc Manager phân công trực tiếp.
          </span>
        </div>
      )}

      {error && cachedItems && <p role="status">Chưa đồng bộ: {error}</p>}
      {loading && !cachedItems ? (
        <p role="status" style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          Đang tải danh sách hồ sơ vay...
        </p>
      ) : error && !cachedItems ? (
        <div className="ft-alert ft-alert-danger" role="alert">
          {error}
        </div>
      ) : items.length === 0 ? (
        <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          {isStaff
            ? 'Hiện chưa có hồ sơ nào được phân công cho bạn.'
            : 'Tổ chức chưa có hồ sơ vay nào.'}
        </p>
      ) : (
        <div className="ft-table-wrap">
          <table className="ft-table">
            <thead>
              <tr>
                <th>Mã hồ sơ &amp; Người vay</th>
                <th>Gói vay</th>
                <th>Số tiền &amp; Kỳ hạn</th>
                <th>Nhân viên phụ trách</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {items.map((app) => {
                const isPreHandoff =
                  app.status === 'ANALYZING' || app.lenderHandedOffAt === null;
                const isContractPass =
                  app.adjudication?.outcome === 'CONTRACT_PASS' ||
                  app.decisions?.fintrust?.source === 'CONTRACT_AUTOMATION';
                const statusMeta = assessmentStatus(isPreHandoff ? 'ANALYZING' : app.status);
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
                        {cleanDisplayText(app.packageName) ||
                          app.packageId ||
                          'Đang phân tích'}
                      </div>
                      {app.packageVersionId && (
                        <div
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--ft-text-muted)',
                          }}
                        >
                          Ver: <code>{app.packageVersionId}</code>
                        </div>
                      )}
                    </td>
                    <td className="tabular-nums">
                      <strong>
                        {typeof app.amountVnd === 'number'
                          ? formatVnd(app.amountVnd)
                          : '—'}
                      </strong>
                      {typeof app.termMonths === 'number' && (
                        <div
                          style={{
                            fontSize: '0.8125rem',
                            color: 'var(--ft-text-secondary)',
                          }}
                        >
                          {app.termMonths} tháng
                        </div>
                      )}
                    </td>
                    <td>
                      {app.disbursementMode === 'AUTO' ? (
                        <span style={{ color: 'var(--ft-text-muted)' }}>
                          Không cần phân công (AUTO)
                        </span>
                      ) : (
                        app.assignedMemberName ??
                        (app.assignedMemberId ? (
                          <code>{app.assignedMemberId}</code>
                        ) : (
                          <span style={{ color: 'var(--ft-text-muted)' }}>
                            Chưa phân công
                          </span>
                        ))
                      )}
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
                                ? 'Giải ngân tự động'
                                : 'Thủ công'}
                            </Badge>
                          )}
                          {!isPreHandoff && isContractPass && (
                            <Badge tone="success">FinTrust tự động duyệt</Badge>
                          )}
                        </div>
                        {isPreHandoff && (
                          <div
                            style={{
                              fontSize: '0.75rem',
                              color: 'var(--ft-text-secondary)',
                            }}
                          >
                            FinTrust đang phân tích hồ sơ.
                          </div>
                        )}
                        {!isPreHandoff && (
                          <FhsFloorBadge assessment={app.fhsFloorAssessment} />
                        )}
                      </div>
                    </td>
                    <td>
                      <Link
                        to={`/lender/applications/${encodeURIComponent(app.id)}`}
                        className="ft-btn ft-btn-primary ft-btn-sm"
                      >
                        Chi tiết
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

function LenderApplicationDetailView({
  applicationId,
}: {
  applicationId: string;
}) {
  const { session } = useSession();
  const { pushToast } = useToast();
  const canAssign =
    session?.role === 'LENDER_OWNER' || session?.role === 'LENDER_MANAGER';
  const isStaff = session?.role === 'LENDER_STAFF';

  const [app, setApp] = usePageSnapshot<V2Application | null>('lender-app:'+applicationId, null);
  const [analysisNotice, setAnalysisNotice] =
    usePageSnapshot<V2LenderAnalysisNotice | null>('lender-notice:'+applicationId, null);
  const [report, setReport] = usePageSnapshot<V2Report | null>('lender-report:'+applicationId, null);
  const [inboxEvents, setInboxEvents] = useState<V2InboxItem[]>([]);
  const [staffOptions, setStaffOptions] = useState<V2Membership[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState('');
  const [reason, setReason] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [deciding, setDeciding] = useState(false);
  const [receipt, setReceipt] = usePageSnapshot<{
    reference: string;
    amountVnd: number;
    accountMask: string;
    confirmedAt?: string;
  } | null>('lender-receipt:'+applicationId, null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  usePageScroll('lender-detail:'+applicationId, Boolean(app || analysisNotice));
  const [reportPanelOpen, setReportPanelOpen] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');

    const appRes = await v2Phase06Client.lender.getApplication(applicationId);
    if (!appRes.ok) {
      if (['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'].includes(appRes.error.code)) {
        setApp(null);
        setAnalysisNotice(null);
        setReport(null);
        setReceipt(null);
      }
      setError(appRes.error.message);
      setLoading(false);
      return;
    }

    // Pre-handoff: show AnalysisNotice and DO NOT fetch report/PDF
    if (
      isLenderAnalysisNotice(appRes.data) ||
      appRes.data.status === 'ANALYZING' ||
      appRes.data.lenderHandedOffAt === null
    ) {
      setApp(null);
      setReport(null);
      setReceipt(null);
      setInboxEvents([]);
      setAnalysisNotice(
        isLenderAnalysisNotice(appRes.data)
          ? appRes.data
          : {
              id: appRes.data.id,
              status: 'ANALYZING',
              message: 'FinTrust đang phân tích hồ sơ.',
            },
      );
      setLoading(false);
      return;
    }

    const fullApp = appRes.data;
    setAnalysisNotice(null);
    setApp(fullApp);

    const [repRes, memRes, receiptRes, inboxRes] = await Promise.all([
      v2Phase06Client.reports.getReport('lender', applicationId),
      canAssign
        ? v2Phase04Client.lender.listMembers()
        : Promise.resolve({ ok: true as const, data: [] as V2Membership[] }),
      fullApp.status === 'DISBURSED' || fullApp.status === 'SETTLED'
        ? v2Phase06Client.lender.getReceipt(applicationId)
        : Promise.resolve({ ok: true as const, data: null }),
      v2Phase06Client.inbox.list(),
    ]);

    if (repRes.ok) setReport(repRes.data);
    else if (['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'].includes(repRes.error.code)) setReport(null);
    if (receiptRes.ok) {
      setReceipt(receiptRes.data);
    }
    if (inboxRes.ok) {
      setInboxEvents(
        inboxRes.data.filter((item) => item.applicationId === applicationId),
      );
    }
    if (memRes.ok) {
      setStaffOptions(
        memRes.data.filter(
          (m) => m.role === 'LENDER_STAFF' && m.status === 'ACTIVE',
        ),
      );
    }
    setLoading(false);
  }, [applicationId, canAssign, setApp, setAnalysisNotice, setReport, setReceipt]);
  useBackgroundRefresh(loadDetail);
  useEffect(() => {
    setSelectedStaffId(app?.assignedMemberId ?? '');
  }, [app?.assignedMemberId]);

  const handleAssign = async (e: FormEvent) => {
    e.preventDefault();
    setAssignError('');
    setAssigning(true);
    const res = await v2Phase06Client.lender.assignStaff(
      applicationId,
      selectedStaffId ? selectedStaffId : null,
    );
    setAssigning(false);
    if (!res.ok) {
      setAssignError(res.error.message);
      return;
    }
    setApp(res.data);
    pushToast(
      selectedStaffId
        ? 'Đã cập nhật nhân viên phụ trách hồ sơ.'
        : 'Đã gỡ phân công nhân viên cho hồ sơ.',
      'success',
    );
  };

  const handleDecision = async (decision: 'AGREE' | 'DECLINE') => {
    if (!report?.viewedAt || deciding || !reason.trim()) return;
    setDeciding(true);
    setDecisionError('');
    const result = await v2Phase06Client.lender.decide(applicationId, {
      decision,
      reason: reason.trim(),
      reportVersionId: report.pdfVersionId,
    });
    setDeciding(false);
    if (!result.ok) {
      setDecisionError(result.error.message);
      if (
        result.error.code === 'REPORT_VERSION_STALE' ||
        result.error.code === 'REPORT_VIEW_REQUIRED'
      ) {
        await loadDetail();
      }
      return;
    }
    setApp(result.data);
    setReason('');
    pushToast(
      decision === 'AGREE'
        ? 'Đã gửi điều khoản cho người vay.'
        : 'Đã từ chối giải ngân.',
      'success',
    );
  };

  if (loading && !app && !analysisNotice) {
    return (
      <section className="ft-card ft-card-pad">
        <p role="status" style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          Đang tải chi tiết hồ sơ {applicationId}...
        </p>
      </section>
    );
  }

  if (analysisNotice) {
    return (
      <div className="ft-stack-lg">
        <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <Link
            to="/lender/applications"
            className="ft-btn ft-btn-ghost ft-btn-sm"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            Quay lại danh sách hồ sơ
          </Link>
          <Button variant="outline" size="sm" onClick={() => void loadDetail()}>
            <RefreshCw size={14} aria-hidden="true" />
            Kiểm tra lại
          </Button>
        </div>

        <section
          className="ft-card ft-card-pad ft-stack-md"
          aria-label="Thông báo đang phân tích hồ sơ"
        >
          <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
              Hồ sơ <code>{analysisNotice.id}</code>
            </h2>
            <Badge tone="info">Đang phân tích</Badge>
          </div>
          <div className="ft-alert ft-alert-info" role="status">
            <Info size={18} aria-hidden="true" />
            <span>
              <strong>{analysisNotice.message}</strong> Báo cáo thẩm định PDF và
              trạng thái chi tiết sẽ hiển thị ngay khi FinTrust hoàn tất phân
              tích và bàn giao cho tổ chức.
            </span>
          </div>
        </section>
      </div>
    );
  }

  if (!app) {
    return (
      <section className="ft-card ft-card-pad ft-stack-md">
        <Link to="/lender/applications" className="ft-btn ft-btn-ghost ft-btn-sm">
          <ArrowLeft size={15} aria-hidden="true" />
          Quay lại danh sách hồ sơ
        </Link>
        <div className="ft-alert ft-alert-danger" role="alert">
          {error || 'Không tìm thấy hồ sơ trong phạm vi của bạn.'}
        </div>
      </section>
    );
  }

  const statusMeta = assessmentStatus(app.status);
  const isAutoDisbursement = app.disbursementMode === 'AUTO';
  const isAssignedToStaff = Boolean(app.assignedMemberId);
  const canDecideManual =
    !isAutoDisbursement &&
    app.status === 'PENDING_BANK_CONFIRMATION' &&
    (canAssign || (isStaff && isAssignedToStaff));

  return (
    <div className="ft-stack-lg">
      {error && <p role="status">Chưa đồng bộ: {error}</p>}
      <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <Link to="/lender/applications" className="ft-btn ft-btn-ghost ft-btn-sm">
          <ArrowLeft size={15} aria-hidden="true" />
          Quay lại danh sách hồ sơ
        </Link>
        <Button variant="outline" size="sm" onClick={() => void loadDetail()}>
          <RefreshCw size={14} aria-hidden="true" />
          Làm mới
        </Button>
      </div>

      {/* Summary Card */}
      <section
        className="ft-card ft-card-pad ft-stack-md"
        aria-label="Thông tin chi tiết hồ sơ vay (Ngân hàng)"
      >
        <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
              Hồ sơ <code>{app.id}</code>
            </h2>
            <div style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
              Gói vay: <strong>{app.packageName ?? app.packageId}</strong>
              {app.borrowerName ? ` · Người vay: ${app.borrowerName}` : ''}
            </div>
          </div>
          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
        </div>

        <div className="ft-grid ft-grid-3">
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
              Số tiền &amp; Kỳ hạn
            </div>
            <strong className="tabular-nums">
              {formatVnd(app.amountVnd)} · {app.termMonths} tháng
            </strong>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
              Phiên bản gói vay
            </div>
            <code style={{ overflowWrap: 'anywhere' }}>{app.packageVersionId}</code>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
              Thời điểm nộp
            </div>
            <span>{app.submittedAt ? formatDateTime(app.submittedAt) : '—'}</span>
          </div>
        </div>

        <FhsFloorAssessmentBanner assessment={app.fhsFloorAssessment} />

        {app.publicReason && (
          <div className="ft-alert ft-alert-info" role="status">
            <span>
              <strong>Ghi chú / Lý do từ FinTrust Admin:</strong>{' '}
              {app.publicReason}
            </span>
          </div>
        )}

        <div className="ft-row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <Button
            aria-haspopup="dialog"
            onClick={() => setReportPanelOpen(true)}
          >
            <FileText size={16} aria-hidden="true" />
            {isStaff ? 'Xem báo cáo rút gọn (PDF)' : 'Xem báo cáo'}
          </Button>
          <LoanApplicationPdfAction scope="lender" applicationId={app.id} />
          {report && (
            <>
              <Badge tone={report.viewedAt ? 'success' : 'warning'}>
                {report.viewedAt
                  ? `Bạn đã xác nhận xem báo cáo v${report.pdfVersion}`
                  : `Chưa xác nhận xem báo cáo v${report.pdfVersion}`}
              </Badge>
              {report.source && (
                <Badge tone={REPORT_SOURCE_META[report.source].tone}>
                  {REPORT_SOURCE_META[report.source].label}
                </Badge>
              )}
              {report.audience === 'LENDER_STAFF' && (
                <Badge tone="neutral">Bản rút gọn cho Staff</Badge>
              )}
            </>
          )}
        </div>

        {(app.disbursementMode || app.decisions || app.payout) && (
          <div
            className="ft-grid ft-grid-2"
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              border: '1px solid var(--ft-border)',
              background: 'var(--ft-bg-subtle)',
              fontSize: '0.8125rem',
            }}
          >
            <div>
              <strong>Chế độ giải ngân:</strong>{' '}
              {isAutoDisbursement ? 'Tự động (AUTO)' : 'Thủ công (MANUAL)'}
            </div>
            <div>
              <strong>Nguồn quyết định FinTrust:</strong>{' '}
              {app.decisions?.fintrust
                ? `${DECISION_SOURCE_LABELS[app.decisions.fintrust.source]} (${app.decisions.fintrust.decision})`
                : '—'}
            </div>
            <div>
              <strong>Nguồn quyết định Tổ chức:</strong>{' '}
              {app.decisions?.bank
                ? `${DECISION_SOURCE_LABELS[app.decisions.bank.source]} (${app.decisions.bank.decision})`
                : 'Chưa có'}
            </div>
            {app.payout && (
              <div>
                <strong>Giải ngân thực tế:</strong>{' '}
                {app.payout.disbursedAmountVnd != null
                  ? formatVnd(app.payout.disbursedAmountVnd)
                  : app.payout.status}
              </div>
            )}
          </div>
        )}
      </section>

      {/* AUTO-01 Progress, Decision Source & Durable History */}
      <AutoDisbursementProgress
        app={app}
        receipt={receipt}
        inboxEvents={inboxEvents}
      />

      {/* BE-05 Bằng chứng Stellar (tách biệt với trạng thái xét duyệt hồ sơ) */}
      <StellarProofSection proof={app.blockchainProof} />

      {/* AUTO Mode Read-Only Banner */}
      {isAutoDisbursement && (
        <div className="ft-alert ft-alert-info" role="note">
          <Info size={16} aria-hidden="true" />
          <span>
            <strong>Chế độ giải ngân tự động (AUTO):</strong> Chấp thuận đã
            được ủy quyền tự động (<code>BANK_DELEGATION</code>) theo chính sách
            gói vay. Nhân sự tổ chức chỉ theo dõi tiến độ, không cần thao tác
            duyệt thủ công.
          </span>
        </div>
      )}

      {/* Bank Decision Section (Manual cases: Owner / Manager / Assigned Staff) */}
      {canDecideManual && (
          <section
            className="ft-card ft-card-pad ft-stack-md"
            aria-label="Quyết định của ngân hàng"
          >
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
              {isStaff
                ? 'Quyết định hồ sơ thủ công được phân công'
                : 'Quyết định của tổ chức cho vay'}
            </h2>
            {!report?.viewedAt && (
              <div className="ft-alert ft-alert-warning" role="status">
                <span>
                  Hãy mở báo cáo PDF và đánh dấu đã xem trước khi quyết định.
                </span>
              </div>
            )}
            <FormField label="Lý do quyết định" required>
              {(props) => (
                <textarea
                  {...props}
                  id="bank-decision-reason"
                  rows={3}
                  maxLength={1000}
                  className="ft-input"
                  disabled={!report?.viewedAt || deciding}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Nhập lý do đồng ý hoặc từ chối giải ngân..."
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
                disabled={!report?.viewedAt || !reason.trim() || deciding}
                onClick={() => void handleDecision('AGREE')}
              >
                Đồng ý giải ngân
              </Button>
              <Button
                variant="outline"
                disabled={!report?.viewedAt || !reason.trim() || deciding}
                onClick={() => void handleDecision('DECLINE')}
              >
                Từ chối giải ngân
              </Button>
            </div>
          </section>
        )}

      {/* Simulated Disbursement Receipt */}
      {receipt && (
        <section
          className="ft-card ft-card-pad ft-stack-sm"
          aria-label="Biên nhận giải ngân"
        >
          <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
            Biên nhận giải ngân
          </h2>
          <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '1.0625rem' }}>
            {formatVnd(receipt.amountVnd)} · {receipt.accountMask}
          </div>
          <div style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
            Mã biên nhận: <code>{receipt.reference}</code>
            {receipt.confirmedAt && (
              <> · Xác nhận lúc: {formatDateTime(receipt.confirmedAt)}</>
            )}
          </div>
        </section>
      )}

      {/* Floating PDF Report Dialog */}
      {reportPanelOpen && (
        <ReportPdfPanel
          scope="lender"
          applicationId={app.id}
          onClose={() => setReportPanelOpen(false)}
          onReportUpdated={setReport}
        />
      )}

      {/* Staff Assignment (Owner / Manager only, hidden on AUTO cases so Staff is never assigned AUTO) */}
      {canAssign && !isAutoDisbursement && (
        <section
          className="ft-card ft-card-pad ft-stack-md"
          aria-label="Phân công nhân viên xử lý hồ sơ"
        >
          <div className="ft-row" style={{ gap: 8 }}>
            <UserCheck size={18} color="var(--ft-primary)" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
              Phân công Nhân viên (Staff) trong tổ chức
            </h2>
          </div>

          <form onSubmit={handleAssign} className="ft-stack-md" noValidate>
            <FormField label="Chọn Nhân viên đang hoạt động">
              {(props) => (
                <select
                  {...props}
                  className="ft-select"
                  value={selectedStaffId}
                  onChange={(e) => setSelectedStaffId(e.target.value)}
                >
                  <option value="">-- Chưa phân công (gỡ phân công) --</option>
                  {staffOptions.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.displayName ?? member.userId} ({member.id})
                    </option>
                  ))}
                </select>
              )}
            </FormField>

            {assignError && (
              <div className="ft-alert ft-alert-danger" role="alert">
                {assignError}
              </div>
            )}

            <div className="ft-row">
              <Button type="submit" size="sm" disabled={assigning}>
                {assigning ? 'Đang phân công...' : 'Lưu phân công Staff'}
              </Button>
            </div>
          </form>
        </section>
      )}

      {/* Scope Note */}
      <div className="ft-alert ft-alert-info" role="note">
        <Info size={16} aria-hidden="true" />
        <span>
          Chủ tổ chức và Quản lý cần tự xem báo cáo PDF phiên bản hiện hành và
          bấm <strong>Đánh dấu đã xem</strong> trước khi thực hiện Đồng ý hoặc
          Từ chối giải ngân.
        </span>
      </div>
    </div>
  );
}
