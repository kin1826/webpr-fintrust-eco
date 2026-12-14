import { usePageScroll, usePageSnapshot, useBackgroundRefresh } from '../../hooks/usePageSnapshot';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Info,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { FtsFloorAssessmentBanner } from '../../components/FtsFloorBadge';
import { ReportPdfPanel } from '../../components/ReportPdfPanel';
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
import { normalizeVietnamese } from '../../utils/format';
import { cleanDisplayText } from '../../utils/displayText';
import {
  DECISION_SOURCE_LABELS,
  getInboxEventMeta,
} from '../../utils/lendingDemoMeta';
import type { AssessmentEvent } from '../../types/assessmentRemake';
import { AssessmentCard } from './assessment/AssessmentCard';
import { AssessmentDetailTabs } from './assessment/AssessmentDetailTabs';
import { applicationContractStatus, bankApplicationStatus } from './assessment/assessmentPresentation';

export function LenderApplicationsPanel() {
  const { applicationId } = useParams();
  if (applicationId) {
    return <LenderApplicationDetailView key={applicationId} applicationId={applicationId} />;
  }
  return <LenderApplicationsList />;
}

const waitingPayoutStatuses = new Set(['AWAITING_TERMS_ACCEPTANCE', 'PAYOUT_PENDING', 'PAYOUT_UNKNOWN']);
const approvedStatuses = new Set(['APPROVED', 'DISBURSED', 'SETTLED']);

const lenderFilters = [
  ['', 'Tất cả'],
  ['ANALYZING', 'Chờ FinTrust bàn giao'],
  ['PENDING_BANK_CONFIRMATION', 'Chờ ngân hàng duyệt'],
  ['WAITING_PAYOUT', 'Chờ giải ngân'],
  ['APPROVED', 'Đã duyệt / Hoàn tất'],
  ['BANK_DECLINED', 'Từ chối giải ngân'],
  ['FINTRUST_DECLINED', 'FinTrust từ chối'],
  ['PAYOUT_FAILED', 'Giải ngân thất bại'],
  ['TERMS_EXPIRED', 'Điều khoản hết hạn'],
  ['CANCELLED', 'Đã hủy'],
] as const;

function lenderStatus(app: V2Application | V2LenderAnalysisNotice) {
  if (isLenderAnalysisNotice(app) || app.lenderHandedOffAt === null) return 'ANALYZING';
  return app.status;
}

function matchesStatus(status: string, filter: string) {
  if (filter === 'WAITING_PAYOUT') return waitingPayoutStatuses.has(status);
  if (filter === 'APPROVED') return approvedStatuses.has(status);
  if (filter === 'DECLINED') return status === 'BANK_DECLINED' || status === 'FINTRUST_DECLINED';
  return !filter || status === filter;
}

function LenderApplicationsList() {
  const { session } = useSession();
  const [params, setParams] = useSearchParams();
  const isStaff = session?.role === 'LENDER_STAFF';
  const [cachedItems, setItems] = usePageSnapshot<Array<V2Application | V2LenderAnalysisNotice> | null>('lender-applications', null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const query = params.get('q') ?? '';
  const status = params.get('status') ?? '';
  const mode = params.get('mode') ?? '';
  const unassigned = params.get('assignment') === 'unassigned';
  const items = (cachedItems ?? []).filter(app => !isStaff ||
    (!isLenderAnalysisNotice(app) && app.lenderHandedOffAt !== null && (app.disbursementMode !== 'AUTO' || app.adjudication?.outcome === 'CONTRACT_FAIL')));
  const matchingItems = items.filter(app => {
    const notice = isLenderAnalysisNotice(app) || app.lenderHandedOffAt === null;
    const searchable = notice ? app.id : [app.id, app.packageName, isStaff ? null : app.borrowerName].filter(Boolean).join(' ');
    return normalizeVietnamese(searchable).includes(normalizeVietnamese(query)) &&
      (!mode || (!notice && app.disbursementMode === mode)) &&
      (!unassigned || (!isStaff && !notice && (app.disbursementMode !== 'AUTO' || app.adjudication?.outcome === 'CONTRACT_FAIL') && !app.assignedMemberId));
  });
  const shown = matchingItems.filter(app => matchesStatus(lenderStatus(app), status));
  const filters = lenderFilters.filter(([value]) => !isStaff || value !== 'ANALYZING');
  const returnTo = `/lender/applications${params.size ? '?' + params.toString() : ''}`;
  usePageScroll('lender-list:' + params.toString(), cachedItems !== null);

  const refreshList = useCallback(async () => {
    const res = await v2Phase06Client.lender.listApplications();
    if (res.ok) {
      setItems(res.data);
      setError('');
    } else {
      if (['UNAUTHENTICATED', 'FORBIDDEN'].includes(res.error.code)) setItems(null);
      setError(res.error.message);
    }
  }, [setItems]);
  useBackgroundRefresh(refreshList);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = new URLSearchParams(params);
    for (const name of ['q', 'status', 'mode', 'assignment']) {
      const value = String(data.get(name) ?? '').trim();
      if (value) next.set(name, value);
      else next.delete(name);
    }
    setParams(next);
  }

  const counts = [
    ['Tổng hồ sơ', items.length],
    ['Chờ ngân hàng duyệt', items.filter(app => lenderStatus(app) === 'PENDING_BANK_CONFIRMATION').length],
    ['Chờ giải ngân', items.filter(app => waitingPayoutStatuses.has(lenderStatus(app))).length],
    ['Đã giải ngân', items.filter(app => lenderStatus(app) === 'DISBURSED').length],
  ] as const;
  return (
    <section className="ft-remake ft-stack-md" aria-label="Danh sách hồ sơ vay của tổ chức">
      <div className="ft-row-between ft-remake-wrap">
        <div className="ft-stack-xs">
          <h2>Hồ sơ vay</h2>
          {isStaff && <small>Hồ sơ xét duyệt thủ công được phân công cho bạn.</small>}
        </div>
        <Button variant="outline" loading={refreshing} onClick={async () => {
          setRefreshing(true);
          try { await refreshList(); } finally { setRefreshing(false); }
        }}><RefreshCw size={16} aria-hidden="true" /> Làm mới</Button>
      </div>
      <dl className="ft-remake-stats">
        {counts.map(([label, total]) => <div className="ft-card ft-card-pad" key={label}><dt>{label}</dt><dd>{cachedItems ? total : '—'}</dd></div>)}
      </dl>
      <form key={JSON.stringify([query, status, mode, unassigned])} className="ft-card ft-card-pad ft-remake-filters" onSubmit={filter}>
        <label>Tìm hồ sơ<input name="q" type="search" className="ft-input" defaultValue={query}
          placeholder={isStaff ? 'Mã hồ sơ hoặc tên gói' : 'Mã hồ sơ, người vay hoặc gói vay'} /></label>
        <label>Trạng thái<select className="ft-select" name="status" defaultValue={status}>
          {filters.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          {status && !filters.some(([value]) => value === status) &&
            <option value={status}>{status === 'DECLINED' ? 'Đã từ chối' : bankApplicationStatus(status).label}</option>}
        </select></label>
        {!isStaff && <>
          <label>Giải ngân<select className="ft-select" name="mode" defaultValue={mode}>
            <option value="">Tất cả chế độ</option><option value="MANUAL">Thủ công</option><option value="AUTO">Tự động</option>
          </select></label>
          <label>Phân công<select className="ft-select" name="assignment" defaultValue={unassigned ? 'unassigned' : ''}>
            <option value="">Tất cả hồ sơ</option><option value="unassigned">Chưa phân công</option>
          </select></label>
        </>}
        <div className="ft-row ft-remake-wrap"><Button type="submit">Áp dụng</Button>
          <Button variant="ghost" onClick={() => setParams(new URLSearchParams())}>Xóa lọc</Button></div>
      </form>
      {error && <div className="ft-alert ft-alert-danger" role="alert">{error}</div>}
      {!cachedItems && !error && <p role="status">Đang tải danh sách hồ sơ vay…</p>}
      {cachedItems && shown.length === 0 && <p className="ft-card ft-card-pad">Chưa có hồ sơ phù hợp.</p>}
      {shown.map(app => {
        const to = `/lender/applications/${encodeURIComponent(app.id)}`;
        const returnState = { returnTo };
        if (isLenderAnalysisNotice(app) || app.lenderHandedOffAt === null) return (
          <Link key={app.id} className="ft-card ft-remake-card" data-lender-card-tone="info" to={to} state={returnState}>
            <div className="ft-remake-card-top">
              <div className="ft-remake-card-code"><strong>{app.id}</strong></div>
              <Badge tone={bankApplicationStatus('ANALYZING').tone}>Chờ FinTrust bàn giao</Badge>
            </div>
            <div className="ft-remake-card-bottom">
              <p>{isLenderAnalysisNotice(app) ? app.message : 'FinTrust đang phân tích hồ sơ.'}</p>
              <span className="ft-btn ft-btn-outline ft-remake-detail-button" aria-hidden="true">Chi tiết <ArrowRight size={17} /></span>
            </div>
          </Link>
        );
        return <AssessmentCard scope="lender" key={app.id} to={to} returnState={returnState}
          mode={app.disbursementMode} showFts={!isStaff}
          assignment={(app.disbursementMode === 'AUTO' && app.adjudication?.outcome !== 'CONTRACT_FAIL') ? 'Xử lý tự động' :
            isStaff ? 'Phân công cho bạn' : app.assignedMemberName ?? (app.assignedMemberId ? 'Đã phân công' : 'Chưa phân công')}
          item={{
            id: app.id, status: app.status, submittedAt: app.submittedAt, updatedAt: app.updatedAt ?? null,
            borrower: { displayName: isStaff ? null : app.borrowerName ?? null },
            lender: { id: app.organizationId, name: app.organizationName ?? null },
            package: { name: cleanDisplayText(app.packageName) || null, version: app.packageVersionNumber ?? null },
            amountVnd: app.amountVnd, termMonths: app.termMonths, ftsAtSubmission: app.ftsFloorAssessment?.score ?? null,
            contract: { status: app.lenderContractStatus ?? applicationContractStatus(app) ?? '',
              policyVersion: app.adjudication?.policyVersion ?? null, txHashShort: null },
          }}
        />;
      })}
    </section>
  );
}

function LenderApplicationDetailView({
  applicationId,
}: {
  applicationId: string;
}) {
  const { session } = useSession();
  const location = useLocation();
  const returnTo = (location.state as { returnTo?: string } | null)?.returnTo;
  const listPath = returnTo?.startsWith('/lender/applications?') ? returnTo : '/lender/applications';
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
    setApp(current => current && { ...current, ...res.data,
      assignedMemberName: staffOptions.find(member => member.id === selectedStaffId)?.displayName ?? null });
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
    setApp(current => current && { ...current, ...result.data });
    setReason('');
    void loadDetail();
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
            to={listPath}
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
            <Badge tone={bankApplicationStatus('ANALYZING').tone}>Chờ FinTrust bàn giao</Badge>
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
        <Link to={listPath} className="ft-btn ft-btn-ghost ft-btn-sm">
          <ArrowLeft size={15} aria-hidden="true" />
          Quay lại danh sách hồ sơ
        </Link>
        <div className="ft-alert ft-alert-danger" role="alert">
          {error || 'Không tìm thấy hồ sơ trong phạm vi của bạn.'}
        </div>
      </section>
    );
  }

  const isAutoDisbursement = (app.disbursementMode === 'AUTO' && app.adjudication?.outcome !== 'CONTRACT_FAIL');
  const canDecideManual = !isAutoDisbursement && app.status === 'PENDING_BANK_CONFIRMATION' &&
    (canAssign || (isStaff && Boolean(app.assignedMemberId)));
  const timeline = buildLenderHistory(app, inboxEvents, receipt?.confirmedAt);
  const reviewAction = canDecideManual && (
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
  );

  const assignment = canAssign && !isAutoDisbursement && app.status === 'PENDING_BANK_CONFIRMATION' && (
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
  );

  return (
    <div className="ft-remake ft-stack-md">
      <div className="ft-row-between ft-remake-wrap">
        <Link to={listPath} className="ft-btn ft-btn-ghost ft-btn-sm">
          <ArrowLeft size={15} aria-hidden="true" /> Quay lại danh sách hồ sơ
        </Link>
        <Button variant="outline" size="sm" onClick={() => void loadDetail()}>
          <RefreshCw size={14} aria-hidden="true" /> Làm mới
        </Button>
      </div>
      {error && <p role="status">Chưa đồng bộ: {error}</p>}
      <AssessmentDetailTabs
        scope="lender"
        app={app}
        report={report}
        lender={{ isStaff, timeline, receipt }}
        onOpenReport={() => setReportPanelOpen(true)}
        reviewAction={(
          <>
            <FtsFloorAssessmentBanner assessment={isStaff ? null : app.ftsFloorAssessment} />
            {reviewAction}
          </>
        )}
        nextActions={(
          <>
            {canDecideManual && reviewAction}
            {assignment}
          </>
        )}
      />
      {reportPanelOpen && (
        <ReportPdfPanel scope="lender" applicationId={app.id} onClose={() => setReportPanelOpen(false)} onReportUpdated={setReport} />
      )}
    </div>
  );
}

function buildLenderHistory(app: V2Application, inbox: V2InboxItem[], receiptAt?: string): AssessmentEvent[] {
  const events: AssessmentEvent[] = inbox.map(event => ({
    id: event.id, status: 'Đã ghi nhận', occurredAt: event.createdAt,
    message: event.title ?? getInboxEventMeta(event.event).title,
  }));
  if (app.submittedAt) events.push({ id: 'submitted', phase: 'SUBMITTED', status: 'Đã tiếp nhận',
    occurredAt: app.submittedAt, from: 'BORROWER', to: 'FINTRUST', message: 'Người vay nộp hồ sơ' });
  if (app.adjudication?.assessedAt) events.push({ id: 'contract', phase: 'CONTRACT',
    status: app.adjudication.outcome ?? 'Đã ghi nhận', occurredAt: app.adjudication.assessedAt,
    actor: app.adjudication.source === 'CONTRACT' ? 'CONTRACT' : 'FINTRUST', message: 'FinTrust ghi nhận kết quả thẩm định' });
  if (app.lenderHandedOffAt) events.push({ id: 'handoff', phase: 'HANDOFF', status: 'Đã bàn giao',
    occurredAt: app.lenderHandedOffAt, from: 'FINTRUST', to: 'LENDER', message: 'FinTrust chuyển hồ sơ vay và báo cáo thẩm định sang ngân hàng' });
  for (const decision of [app.decisions?.fintrust, app.decisions?.bank]) {
    if (!decision) continue;
    events.push({ id: decision.stage, phase: decision.stage === 'BANK' ? 'LENDER' : 'FINTRUST',
      status: decision.decision === 'DECLINE' ? 'Từ chối' : 'Chấp thuận', occurredAt: decision.decidedAt, actor: decision.source,
      message: `${decision.stage === 'BANK' ? 'Ngân hàng' : 'FinTrust'} · ${DECISION_SOURCE_LABELS[decision.source]}` });
  }
  const confirmedAt = receiptAt ?? app.payout?.confirmedAt;
  if (confirmedAt && ['DISBURSED', 'SETTLED'].includes(app.status)) events.push({ id: 'payout', phase: 'PAYOUT',
    status: 'Đã giải ngân', occurredAt: confirmedAt, from: 'LENDER', to: 'BORROWER', message: 'Xác nhận giải ngân' });
  return events.sort((left, right) => (left.occurredAt ?? '').localeCompare(right.occurredAt ?? ''));
}
