import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  Landmark,
  Receipt,
  RotateCcw,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from '../../components/StateBlocks';
import {
  ApplicationStatusBadge,
  WorkProgressBadge,
} from '../../components/StatusBadge';
import { useLegacySession as useSession } from '../../services/LegacySessionContext';
import { useToast } from '../../context/ToastContext';
import { apiClient } from '../../services/apiClient';
import type {
  ApplicationDetail,
  LenderAssessmentReportView,
  LoanApplication,
  WorkProgress,
} from '../../types/contracts';
import {
  formatAnnualRate,
  formatDateTime,
  formatVnd,
} from '../../utils/format';
import { AiReportCard } from '../components/AiReportCard';
import { FullDemoShell } from '../FullDemoShell';
import { DisbursementStatusBadge, FinTrustDecisionBadge } from '../labels';

export function FullDemoApplicationsListPage() {
  const { session } = useSession();
  const [applications, setApplications] = useState<LoanApplication[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [qInput, setQInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async (qVal: string, statusVal: string) => {
    setLoading(true);
    setError(null);
    const res = await apiClient.lender.listApplications({
      q: qVal || undefined,
      status: statusVal,
    });
    if (!res.ok) {
      setError(res.error.message);
    } else {
      setApplications(res.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (session && session.role !== 'PLATFORM_ADMIN') {
      void loadList('', 'ALL');
    } else {
      setLoading(false);
    }
  }, [session, loadList]);

  if (!session || session.role === 'PLATFORM_ADMIN') {
    return (
      <FullDemoShell title="Phase 06–13: Hồ sơ phía Ngân hàng / Lender">
        <ForbiddenState
          title="Khu vực dành cho Ngân hàng / Tổ chức cho vay"
          description="Chọn Owner, Manager hoặc Staff của Hải Đăng Demo / Mộc Ánh Demo để xem danh sách hồ sơ theo phân quyền."
        />
      </FullDemoShell>
    );
  }

  return (
    <FullDemoShell title="Phase 06–13: Danh sách hồ sơ Ngân hàng (API)">
      <div className="ft-stack-lg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadList(qInput, statusFilter);
          }}
          className="ft-card ft-card-pad"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            alignItems: 'flex-end',
          }}
        >
          <div style={{ flex: '1 1 220px' }}>
            <FormField label="Tìm mã hồ sơ, người vay hoặc tên gói">
              {(props) => (
                <input
                  {...props}
                  className="ft-input"
                  placeholder="Vd: app-..."
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                />
              )}
            </FormField>
          </div>
          <div style={{ flex: '0 1 260px' }}>
            <FormField label="Trạng thái hồ sơ">
              {(props) => (
                <select
                  {...props}
                  className="ft-select"
                  value={statusFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setStatusFilter(next);
                    void loadList(qInput, next);
                  }}
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  <option value="ANALYZING">Đang phân tích AI</option>
                  <option value="WAITING_FINTRUST_ADMIN">
                    Chờ FinTrust Admin
                  </option>
                  <option value="FINTRUST_APPROVED">FinTrust đã duyệt</option>
                  <option value="FINTRUST_DECLINED">FinTrust từ chối</option>
                  <option value="NEEDS_MORE_INFO">Cần bổ sung</option>
                  <option value="SUBMITTED">Mới gửi (P0)</option>
                  <option value="ASSESSING">Đang thẩm định (P0)</option>
                </select>
              )}
            </FormField>
          </div>
          <Button type="submit">Tìm kiếm</Button>
        </form>

        {loading ? (
          <LoadingState label="Đang tải danh sách hồ sơ từ API..." />
        ) : error ? (
          <ErrorState
            description={error}
            onRetry={() => void loadList(qInput, statusFilter)}
          />
        ) : applications.length === 0 ? (
          <EmptyState
            title="Không có hồ sơ trong phạm vi"
            description="Chỉ hiển thị hồ sơ thuộc tổ chức hiện tại (Staff chỉ thấy hồ sơ được phân công)."
          />
        ) : (
          <div className="ft-table-wrap" tabIndex={0}>
            <table className="ft-table">
              <thead>
                <tr>
                  <th>Mã hồ sơ</th>
                  <th>Người vay &amp; Gói</th>
                  <th>Số tiền &amp; Kỳ hạn</th>
                  <th>Trạng thái</th>
                  <th>Tiến độ</th>
                </tr>
              </thead>
              <tbody>
                {applications.map((app) => (
                  <tr key={app.id}>
                    <td>
                      <Link
                        to={`/full-demo/lender/applications/${app.id}`}
                        style={{ fontWeight: 700 }}
                      >
                        <code>{app.id}</code>
                      </Link>
                    </td>
                    <td>
                      <strong>{app.borrowerLabel}</strong>
                      <div
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        {app.packageName ?? app.packageId}
                      </div>
                    </td>
                    <td className="tabular-nums">
                      <strong>{formatVnd(app.requestedAmountVnd)}</strong>
                      <div
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        {app.termMonths} tháng
                      </div>
                    </td>
                    <td>
                      <ApplicationStatusBadge status={app.status} />
                    </td>
                    <td>
                      <WorkProgressBadge progress={app.workProgress} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </FullDemoShell>
  );
}

export function FullDemoBankApplicationDetailPage() {
  const { applicationId } = useParams<{ applicationId: string }>();
  const { session } = useSession();
  const { pushToast } = useToast();

  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [reportView, setReportView] =
    useState<LenderAssessmentReportView | null>(null);
  const [reportMissingNote, setReportMissingNote] = useState<string | null>(
    null,
  );
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const [eligibleStaff, setEligibleStaff] = useState<Record<string, string>>(
    {},
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingWorkflow, setSavingWorkflow] = useState(false);

  // Disbursement state
  const [confirmAttempt, setConfirmAttempt] = useState(1);
  const [declineReason, setDeclineReason] = useState('');
  const [declineFieldError, setDeclineFieldError] = useState<
    string | undefined
  >();
  const [disbursing, setDisbursing] = useState(false);
  const [receiptInfo, setReceiptInfo] = useState<{
    reference: string;
    amountVnd: number;
    balanceAfterVnd: number;
    duplicate: boolean;
  } | null>(null);

  const canAssign =
    session?.role === 'LENDER_OWNER' || session?.role === 'LENDER_MANAGER';

  const loadData = useCallback(async () => {
    if (!applicationId) return;
    setLoading(true);
    setError(null);
    setReportMissingNote(null);

    const [detailRes, reportRes, namesRes, staffRes] = await Promise.all([
      apiClient.lender.getApplication(applicationId),
      apiClient.lender.getAssessmentReport(applicationId),
      canAssign ? apiClient.lender.getOrgMemberNames() : null,
      canAssign ? apiClient.lender.getApplicationAssignees() : null,
    ]);

    if (!detailRes.ok) {
      setError(detailRes.error.message);
      setLoading(false);
      return;
    }

    setDetail(detailRes.data);
    setMemberNames(namesRes?.ok ? namesRes.data : {});
    setEligibleStaff(staffRes?.ok ? staffRes.data : {});

    if (reportRes.ok) {
      setReportView(reportRes.data);
    } else {
      setReportView(null);
      setReportMissingNote(reportRes.error.message);
    }

    setLoading(false);
  }, [applicationId, canAssign]);

  useEffect(() => {
    if (session && session.role !== 'PLATFORM_ADMIN') {
      void loadData();
    } else {
      setLoading(false);
    }
  }, [session, loadData]);

  if (!session || session.role === 'PLATFORM_ADMIN') {
    return (
      <FullDemoShell title="Chi tiết hồ sơ Ngân hàng">
        <ForbiddenState
          title="Khu vực dành cho Ngân hàng / Tổ chức cho vay"
          description="Chuyển sang Owner, Manager hoặc Staff của tổ chức sở hữu gói vay."
        />
      </FullDemoShell>
    );
  }

  const app = reportView?.application ?? detail?.application;
  const report = reportView?.report ?? null;
  const finTrustDecision = reportView?.finTrustDecision ?? null;
  const disbursement = reportView?.disbursement ?? null;

  const confirmRequestId = `web-disb-${applicationId}-${confirmAttempt}`;

  const handleAssignSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!app) return;
    const form = new FormData(e.currentTarget);
    const userId = String(form.get('assignee') ?? '');
    setSavingWorkflow(true);
    const res = await apiClient.lender.assignApplication(app.id, userId);
    setSavingWorkflow(false);
    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }
    pushToast('Đã phân công nhân viên phụ trách.', 'success');
    await loadData();
  };

  const handleProgressSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!app) return;
    const form = new FormData(e.currentTarget);
    const progress = form.get('progress') as WorkProgress;
    setSavingWorkflow(true);
    const res = await apiClient.lender.updateProgress(app.id, progress);
    setSavingWorkflow(false);
    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }
    pushToast('Đã cập nhật tiến độ nội bộ.', 'success');
    await loadData();
  };

  const handleConfirmDisbursement = async (useNewRequestId = false) => {
    if (!app) return;
    const alreadyDisbursed = disbursement?.status === 'DISBURSED';
    const reqId = useNewRequestId
      ? `web-disb-${app.id}-${confirmAttempt + 1}`
      : confirmRequestId;
    if (useNewRequestId) {
      setConfirmAttempt((c) => c + 1);
    }

    setDisbursing(true);
    const res = await apiClient.lender.confirmDemoDisbursement(app.id, reqId);
    setDisbursing(false);

    if (!res.ok) {
      pushToast(res.error.message, 'error');
      await loadData();
      return;
    }

    if (res.data.receipt) {
      const duplicate = alreadyDisbursed || res.data.duplicate;
      setReceiptInfo({
        reference: res.data.receipt.reference,
        amountVnd: res.data.receipt.amountVnd,
        balanceAfterVnd: res.data.receipt.balanceAfterVnd,
        duplicate,
      });
      pushToast(
        duplicate
          ? `Yêu cầu lặp lại: trả cùng biên nhận ${res.data.receipt.reference}`
          : `Đã giải ngân mô phỏng: ${res.data.receipt.reference}`,
        'success',
      );
    } else if (res.data.disbursement.deferredReason) {
      pushToast(res.data.disbursement.deferredReason, 'error');
    }
    await loadData();
  };

  const handleDeclineDisbursement = async () => {
    if (!app) return;
    setDeclineFieldError(undefined);
    setDisbursing(true);
    const res = await apiClient.lender.declineDemoDisbursement(
      app.id,
      `web-decline-${app.id}-${Date.now()}`,
      declineReason,
    );
    setDisbursing(false);

    if (!res.ok) {
      setDeclineFieldError(res.error.fieldErrors?.reason);
      pushToast(res.error.message, 'error');
      return;
    }

    setDeclineReason('');
    pushToast(
      'Ngân hàng đã từ chối giải ngân. Quyết định Admin FinTrust vẫn giữ nguyên trong lịch sử.',
      'info',
    );
    await loadData();
  };

  return (
    <FullDemoShell title={`Hồ sơ ${applicationId} — Ngân hàng (API)`}>
      <div className="ft-stack-lg">
        <div className="ft-row-between">
          <Link
            to="/full-demo/lender/applications"
            className="ft-btn ft-btn-ghost ft-btn-sm"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Quay lại danh sách hồ sơ
          </Link>
          <Button variant="outline" size="sm" onClick={loadData}>
            <RotateCcw size={15} aria-hidden="true" />
            Làm mới
          </Button>
        </div>

        {loading ? (
          <LoadingState label="Đang tải chi tiết hồ sơ và báo cáo từ API..." />
        ) : error || !app ? (
          <ErrorState
            title="Không tìm thấy hồ sơ trong phạm vi quyền"
            description={
              error ??
              'Hồ sơ thuộc tổ chức khác hoặc chưa được phân công cho tài khoản Staff hiện tại.'
            }
            onRetry={loadData}
          />
        ) : (
          <div className="ft-stack-lg">
            {/* Summary */}
            <section className="ft-card ft-card-pad ft-stack-md">
              <div className="ft-row-between">
                <div>
                  <span
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Mã hồ sơ
                  </span>
                  <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
                    <code>{app.id}</code> — {app.packageName ?? app.packageId}
                  </h1>
                </div>
                <div className="ft-row">
                  <ApplicationStatusBadge status={app.status} />
                  <WorkProgressBadge progress={app.workProgress} />
                  {disbursement && (
                    <DisbursementStatusBadge status={disbursement.status} />
                  )}
                </div>
              </div>

              <dl
                style={{
                  margin: 0,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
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
                      fontSize: '0.75rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Người vay
                  </dt>
                  <dd style={{ margin: 0, fontWeight: 600 }}>
                    {app.borrowerLabel}
                  </dd>
                </div>
                <div>
                  <dt
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Số tiền &amp; Kỳ hạn (Snapshot)
                  </dt>
                  <dd
                    className="tabular-nums"
                    style={{ margin: 0, fontWeight: 700 }}
                  >
                    {formatVnd(app.requestedAmountVnd)} / {app.termMonths} tháng (
                    {formatAnnualRate(app.termsSnapshot.annualRateBps)})
                  </dd>
                </div>
                <div>
                  <dt
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Tài khoản nhận tiền đã khóa
                  </dt>
                  <dd style={{ margin: 0 }}>
                    {app.recipientAccountSnapshot ? (
                      <span>
                        <Landmark
                          size={14}
                          style={{ display: 'inline', marginRight: 4 }}
                          aria-hidden="true"
                        />
                        {app.recipientAccountSnapshot.institutionName} —{' '}
                        {app.recipientAccountSnapshot.label}
                      </span>
                    ) : (
                      <span style={{ color: 'var(--ft-text-muted)' }}>
                        Chưa gắn snapshot tài khoản nhận
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Phân công hiện tại
                  </dt>
                  <dd style={{ margin: 0, fontWeight: 600 }}>
                    {app.assigneeUserId
                      ? memberNames[app.assigneeUserId] ??
                        (app.assigneeUserId === session.userId
                          ? session.displayName
                          : app.assigneeUserId)
                      : 'Chưa phân công'}
                  </dd>
                </div>
              </dl>
            </section>

            {/* AI Report (Read-Only) + FinTrust Decision + Disbursement */}
            <div className="ft-grid ft-grid-2" style={{ alignItems: 'start' }}>
              <div className="ft-stack-md">
                <AiReportCard
                  report={report}
                  viewerLabel="Bản chỉ đọc phía Ngân hàng • Không có nút duyệt khoản vay"
                />
                {reportMissingNote && !report && (
                  <div className="ft-alert ft-alert-info">
                    <span>{reportMissingNote}</span>
                  </div>
                )}

                {/* Internal Assignment & Progress */}
                <section className="ft-card ft-card-pad ft-stack-md">
                  <div className="ft-row">
                    <UserCheck
                      size={18}
                      color="var(--ft-primary)"
                      aria-hidden="true"
                    />
                    <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                      Phân công &amp; Tiến độ nội bộ
                    </h2>
                  </div>

                  {canAssign && (
                    <form
                      onSubmit={handleAssignSubmit}
                      className="ft-row"
                      style={{ alignItems: 'flex-end' }}
                    >
                      <div style={{ flex: '1 1 200px' }}>
                        <FormField label="Phân công cho Staff hoạt động">
                          {(props) => (
                            <select
                              {...props}
                              name="assignee"
                              className="ft-select"
                              defaultValue={app.assigneeUserId ?? ''}
                            >
                              <option value="">-- Chọn Staff --</option>
                              {Object.entries(eligibleStaff).map(
                                ([uid, uname]) => (
                                  <option key={uid} value={uid}>
                                    {uname}
                                  </option>
                                ),
                              )}
                            </select>
                          )}
                        </FormField>
                      </div>
                      <Button type="submit" size="sm" loading={savingWorkflow}>
                        Lưu phân công
                      </Button>
                    </form>
                  )}

                  <form
                    onSubmit={handleProgressSubmit}
                    className="ft-row"
                    style={{ alignItems: 'flex-end' }}
                  >
                    <div style={{ flex: '1 1 200px' }}>
                      <FormField label="Cập nhật tiến độ nội bộ">
                        {(props) => (
                          <select
                            {...props}
                            name="progress"
                            className="ft-select"
                            defaultValue={app.workProgress}
                          >
                            <option value="NEW">Mới tiếp nhận</option>
                            <option value="IN_PROGRESS">Đang xử lý</option>
                            <option value="NEEDS_MANAGER">
                              Cần quản lý xem
                            </option>
                          </select>
                        )}
                      </FormField>
                    </div>
                    <Button
                      type="submit"
                      variant="secondary"
                      size="sm"
                      loading={savingWorkflow}
                    >
                      Lưu tiến độ
                    </Button>
                  </form>
                </section>
              </div>

              <div className="ft-stack-md">
                {/* FinTrust Decision History */}
                <section className="ft-card ft-card-pad ft-stack-sm">
                  <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                    Quyết định từ Admin FinTrust
                  </h2>
                  {finTrustDecision ? (
                    <div className="ft-stack-sm">
                      <FinTrustDecisionBadge
                        decision={finTrustDecision.decision}
                      />
                      <p style={{ margin: 0 }}>
                        <strong>Lý do:</strong> {finTrustDecision.reason}
                      </p>
                      <span
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Actor: <code>{finTrustDecision.actorId}</code> •{' '}
                        {formatDateTime(finTrustDecision.decidedAt)}
                      </span>
                    </div>
                  ) : (
                    <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                      Chưa có quyết định thủ công của Admin FinTrust.
                    </p>
                  )}
                </section>

                {/* Phase 13: Bank Disbursement */}
                <section
                  className="ft-card ft-card-pad ft-stack-md"
                  aria-labelledby="bank-disbursement-heading"
                >
                  <div className="ft-row">
                    <Banknote
                      size={20}
                      color="var(--ft-primary)"
                      aria-hidden="true"
                    />
                    <h2
                      id="bank-disbursement-heading"
                      style={{ margin: 0, fontSize: '1.1875rem' }}
                    >
                      Xác nhận giải ngân mô phỏng (Phase 13)
                    </h2>
                  </div>

                  {app.status !== 'FINTRUST_APPROVED' || !disbursement ? (
                    <div className="ft-alert ft-alert-info">
                      <span>
                        Hai nút giải ngân chỉ mở sau khi{' '}
                        <strong>Admin FinTrust</strong> duyệt hồ sơ (trạng thái
                        hiện tại: <code>{app.status}</code>).
                      </span>
                    </div>
                  ) : !canAssign ? (
                    <ForbiddenState
                      title="Staff không có quyền giải ngân"
                      description="Chỉ Owner hoặc Manager của ngân hàng sở hữu gói vay mới được xác nhận hoặc từ chối giải ngân."
                    />
                  ) : (
                    <div className="ft-stack-md">
                      {disbursement.deferredReason && (
                        <div className="ft-alert ft-alert-warning" role="alert">
                          <div className="ft-stack-sm" style={{ gap: 6 }}>
                            <strong>Giải ngân đang tạm hoãn</strong>
                            <span>{disbursement.deferredReason}</span>
                            <div>
                              <Button
                                size="sm"
                                variant="outline"
                                loading={disbursing}
                                onClick={() =>
                                  void handleConfirmDisbursement(true)
                                }
                              >
                                Thử lại sau khi đã liên kết lại (requestId mới)
                              </Button>
                            </div>
                          </div>
                        </div>
                      )}

                      {disbursement.status === 'BANK_DECLINED' ? (
                        <div className="ft-alert ft-alert-danger" role="status">
                          <XCircle size={18} aria-hidden="true" />
                          <div>
                            <strong>Ngân hàng đã từ chối giải ngân</strong>
                            <div>Lý do: {disbursement.reason}</div>
                            <div style={{ fontSize: '0.8125rem' }}>
                              Không tạo bút toán/khoản vay; quyết định duyệt của
                              FinTrust vẫn giữ nguyên.
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          {receiptInfo && (
                            <div
                              className="ft-alert ft-alert-success"
                              role="status"
                            >
                              <Receipt size={18} aria-hidden="true" />
                              <div className="ft-stack-sm" style={{ gap: 2 }}>
                                <strong>
                                  Biên nhận mô phỏng:{' '}
                                  <code>{receiptInfo.reference}</code>{' '}
                                  {receiptInfo.duplicate ? '(Idempotent)' : ''}
                                </strong>
                                <span className="tabular-nums">
                                  Số tiền: {formatVnd(receiptInfo.amountVnd)} •
                                  Số dư demo sau giải ngân:{' '}
                                  {formatVnd(receiptInfo.balanceAfterVnd)}
                                </span>
                              </div>
                            </div>
                          )}

                          {disbursement.status === 'DISBURSED' &&
                            !receiptInfo && (
                              <div
                                className="ft-alert ft-alert-success"
                                role="status"
                              >
                                <span>
                                  Hồ sơ đã giải ngân mô phỏng lúc{' '}
                                  {formatDateTime(
                                    disbursement.decidedAt ?? null,
                                  )}
                                  .
                                </span>
                              </div>
                            )}

                          {disbursement.status ===
                            'PENDING_BANK_CONFIRMATION' && (
                            <FormField
                              label="Lý do từ chối giải ngân (nếu chọn Từ chối)"
                              error={declineFieldError}
                            >
                              {(props) => (
                                <textarea
                                  {...props}
                                  className="ft-textarea"
                                  placeholder="Nhập lý do từ chối tối đa 500 ký tự..."
                                  value={declineReason}
                                  disabled={disbursing}
                                  onChange={(e) =>
                                    setDeclineReason(e.target.value)
                                  }
                                />
                              )}
                            </FormField>
                          )}

                          <div className="ft-row">
                            <Button
                              variant="primary"
                              loading={disbursing}
                              onClick={() =>
                                void handleConfirmDisbursement(false)
                              }
                            >
                              <CheckCircle2 size={16} aria-hidden="true" />
                              {disbursement.status === 'DISBURSED'
                                ? 'Gửi lại cùng requestId (Kiểm tra idempotent)'
                                : 'Đồng ý giải ngân mô phỏng'}
                            </Button>

                            {disbursement.status ===
                              'PENDING_BANK_CONFIRMATION' && (
                              <Button
                                variant="danger"
                                loading={disbursing}
                                onClick={() => void handleDeclineDisbursement()}
                              >
                                <XCircle size={16} aria-hidden="true" />
                                Từ chối giải ngân
                              </Button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}
      </div>
    </FullDemoShell>
  );
}
