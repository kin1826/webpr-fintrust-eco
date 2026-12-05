import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  MessageSquareWarning,
  RotateCcw,
  ShieldCheck,
  Unlock,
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
  OrgStatusBadge,
} from '../../components/StatusBadge';
import { useLegacySession as useSession } from '../../services/LegacySessionContext';
import { useToast } from '../../context/ToastContext';
import { apiClient } from '../../services/apiClient';
import type {
  AdminAssessmentReportView,
  AdminReviewQueueItem,
  DemoDisbursement,
  FinTrustDecisionType,
  Organization,
} from '../../types/contracts';
import { formatDateTime, formatVnd } from '../../utils/format';
import { AiReportCard } from '../components/AiReportCard';
import { FullDemoShell } from '../FullDemoShell';
import { DisbursementStatusBadge, FinTrustDecisionBadge } from '../labels';

export function FullDemoAdminOrganizationsPage() {
  const { session } = useSession();
  const { pushToast } = useToast();

  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);

  const loadOrgs = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiClient.admin.listOrganizations();
    if (!res.ok) {
      setError(res.error.message);
    } else {
      setOrgs(res.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (session?.role === 'PLATFORM_ADMIN') {
      void loadOrgs();
    } else {
      setLoading(false);
    }
  }, [session?.role, loadOrgs]);

  if (session?.role !== 'PLATFORM_ADMIN') {
    return (
      <FullDemoShell title="Admin FinTrust — Xác minh tổ chức">
        <ForbiddenState
          title="Chỉ dành cho Quản trị nền tảng (Admin FinTrust)"
          description="Chọn tài khoản FinTrust Platform Admin để duyệt, từ chối, tạm khóa hoặc mở lại tổ chức."
        />
      </FullDemoShell>
    );
  }

  const handleAction = async (
    orgId: string,
    action: 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REACTIVATE',
  ) => {
    setActingId(orgId);
    const res = await apiClient.admin.changeOrganizationStatus(orgId, action);
    setActingId(null);
    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }
    pushToast(`Đã cập nhật "${res.data.name}" → ${res.data.status}`, 'success');
    await loadOrgs();
  };

  return (
    <FullDemoShell title="Phase 03: Admin FinTrust xác minh tổ chức (API)">
      {loading ? (
        <LoadingState label="Đang tải danh sách tổ chức..." />
      ) : error ? (
        <ErrorState description={error} onRetry={loadOrgs} />
      ) : (
        <div className="ft-table-wrap" tabIndex={0}>
          <table className="ft-table">
            <thead>
              <tr>
                <th>Tổ chức</th>
                <th>Mã tham chiếu</th>
                <th>Trạng thái</th>
                <th style={{ textAlign: 'right' }}>Hành động Admin</th>
              </tr>
            </thead>
            <tbody>
              {orgs.map((org) => (
                <tr key={org.id}>
                  <td>
                    <div className="ft-row">
                      <ShieldCheck
                        size={16}
                        color="var(--ft-primary)"
                        aria-hidden="true"
                      />
                      <strong>{org.name}</strong>
                    </div>
                    <div
                      style={{
                        fontSize: '0.8125rem',
                        color: 'var(--ft-text-secondary)',
                      }}
                    >
                      {org.summary}
                    </div>
                  </td>
                  <td>
                    <code>{org.verificationRef}</code>
                  </td>
                  <td>
                    <OrgStatusBadge status={org.status} />
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div
                      className="ft-row"
                      style={{ justifyContent: 'flex-end' }}
                    >
                      {org.status === 'PENDING_VERIFICATION' && (
                        <>
                          <Button
                            size="sm"
                            loading={actingId === org.id}
                            onClick={() => void handleAction(org.id, 'APPROVE')}
                          >
                            Phê duyệt
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            loading={actingId === org.id}
                            onClick={() => void handleAction(org.id, 'REJECT')}
                          >
                            Từ chối
                          </Button>
                        </>
                      )}
                      {org.status === 'ACTIVE' && (
                        <Button
                          size="sm"
                          variant="danger"
                          loading={actingId === org.id}
                          onClick={() => void handleAction(org.id, 'SUSPEND')}
                        >
                          <Lock size={14} aria-hidden="true" />
                          Tạm khóa
                        </Button>
                      )}
                      {org.status === 'SUSPENDED' && (
                        <Button
                          size="sm"
                          loading={actingId === org.id}
                          onClick={() =>
                            void handleAction(org.id, 'REACTIVATE')
                          }
                        >
                          <Unlock size={14} aria-hidden="true" />
                          Mở lại
                        </Button>
                      )}
                      {org.status === 'DRAFT' && (
                        <span
                          style={{
                            fontSize: '0.8125rem',
                            color: 'var(--ft-text-muted)',
                          }}
                        >
                          Chờ Owner gửi hồ sơ
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </FullDemoShell>
  );
}

export function FullDemoAdminQueuePage() {
  const { session } = useSession();
  const navigate = useNavigate();

  const [queue, setQueue] = useState<AdminReviewQueueItem[]>([]);
  const [lookupId, setLookupId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiClient.admin.listReviewQueue();
    if (!res.ok) {
      setError(res.error.message);
    } else {
      setQueue(res.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (session?.role === 'PLATFORM_ADMIN') {
      void loadQueue();
    } else {
      setLoading(false);
    }
  }, [session?.role, loadQueue]);

  if (session?.role !== 'PLATFORM_ADMIN') {
    return (
      <FullDemoShell title="Admin FinTrust — Hàng đợi duyệt">
        <ForbiddenState
          title="Chỉ dành cho Admin FinTrust"
          description="Ngân hàng/tổ chức cho vay không có quyền truy cập hàng đợi phê duyệt của FinTrust Admin."
        />
      </FullDemoShell>
    );
  }

  return (
    <FullDemoShell title="Phase 10–12: Hàng đợi hồ sơ FinTrust Admin (API)">
      <div className="ft-stack-lg">
        <div className="ft-row-between">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (lookupId.trim()) {
                navigate(
                  `/full-demo/admin/applications/${encodeURIComponent(lookupId.trim())}`,
                );
              }
            }}
            className="ft-row"
            style={{ alignItems: 'flex-end' }}
          >
            <FormField label="Mở nhanh hồ sơ theo mã (kể cả đã quyết định)">
              {(props) => (
                <input
                  {...props}
                  className="ft-input"
                  placeholder="Vd: app-..."
                  value={lookupId}
                  onChange={(e) => setLookupId(e.target.value)}
                />
              )}
            </FormField>
            <Button type="submit" variant="outline" size="md">
              Mở hồ sơ
            </Button>
          </form>

          <Button variant="outline" size="sm" onClick={loadQueue}>
            <RotateCcw size={15} aria-hidden="true" />
            Làm mới hàng đợi
          </Button>
        </div>

        {loading ? (
          <LoadingState label="Đang tải hàng đợi Admin Review..." />
        ) : error ? (
          <ErrorState description={error} onRetry={loadQueue} />
        ) : queue.length === 0 ? (
          <EmptyState
            title="Hiện không có hồ sơ đang chờ Admin FinTrust duyệt"
            description="Khi có hồ sơ mới nộp từ iOS hoặc API và tạo báo cáo AI, hồ sơ sẽ xuất hiện tại hàng đợi này."
          />
        ) : (
          <div className="ft-table-wrap" tabIndex={0}>
            <table className="ft-table">
              <thead>
                <tr>
                  <th>Mã hồ sơ</th>
                  <th>Gói &amp; Người vay</th>
                  <th>Số tiền &amp; Kỳ hạn</th>
                  <th>Báo cáo AI</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {queue.map(({ application, report }) => (
                  <tr key={application.id}>
                    <td>
                      <Link
                        to={`/full-demo/admin/applications/${application.id}`}
                        style={{ fontWeight: 700 }}
                      >
                        <code>{application.id}</code>
                      </Link>
                    </td>
                    <td>
                      <strong>{application.borrowerLabel}</strong>
                      <div
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        {application.packageName ?? application.packageId}
                      </div>
                    </td>
                    <td className="tabular-nums">
                      <strong>
                        {formatVnd(application.requestedAmountVnd)}
                      </strong>
                      <div
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        {application.termMonths} tháng
                      </div>
                    </td>
                    <td>
                      {report ? (
                        <span>
                          <code>{report.version}</code> (
                          {formatDateTime(report.generatedAt)})
                        </span>
                      ) : (
                        'Chưa có báo cáo'
                      )}
                    </td>
                    <td>
                      <ApplicationStatusBadge status={application.status} />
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

export function FullDemoAdminApplicationDetailPage() {
  const { applicationId } = useParams<{ applicationId: string }>();
  const { session } = useSession();
  const { pushToast } = useToast();

  const [reportView, setReportView] =
    useState<AdminAssessmentReportView | null>(null);
  const [disbursement, setDisbursement] = useState<DemoDisbursement | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const loadAdminDetail = useCallback(async () => {
    if (!applicationId) return;
    setLoading(true);
    setError(null);

    const [repRes, decRes] = await Promise.all([
      apiClient.admin.getAssessmentReport(applicationId),
      apiClient.admin.getFinTrustDecision(applicationId),
    ]);

    if (!repRes.ok) {
      setError(repRes.error.message);
      setLoading(false);
      return;
    }

    setReportView(repRes.data);
    setDisbursement(decRes.ok ? decRes.data.disbursement : null);
    setLoading(false);
  }, [applicationId]);

  useEffect(() => {
    if (session?.role === 'PLATFORM_ADMIN') {
      void loadAdminDetail();
    } else {
      setLoading(false);
    }
  }, [session?.role, loadAdminDetail]);

  if (session?.role !== 'PLATFORM_ADMIN') {
    return (
      <FullDemoShell title="Admin FinTrust — Quyết định hồ sơ">
        <ForbiddenState
          title="Chỉ Admin FinTrust mới có quyền duyệt khoản vay"
          description="AI chỉ cung cấp báo cáo; ngân hàng chỉ xem báo cáo và giải ngân sau khi Admin FinTrust đã duyệt."
        />
      </FullDemoShell>
    );
  }

  const submitDecision = async (
    e: FormEvent,
    decision: FinTrustDecisionType,
  ) => {
    e.preventDefault();
    if (!reportView) return;
    setReasonError(undefined);
    setSubmitting(true);
    const res = await apiClient.admin.recordFinTrustAdminDecision({
      applicationId: reportView.application.id,
      decision,
      reason,
      requestId: `admin-decision-${reportView.application.id}-${Date.now()}`,
    });
    setSubmitting(false);

    if (!res.ok) {
      setReasonError(res.error.fieldErrors?.reason);
      pushToast(res.error.message, 'error');
      return;
    }

    setReason('');
    pushToast(
      `Admin FinTrust đã ghi quyết định ${decision} cho ${reportView.application.id}.`,
      'success',
    );
    await loadAdminDetail();
  };

  const app = reportView?.application;
  const report = reportView?.report ?? null;
  const decision = reportView?.decision ?? null;

  return (
    <FullDemoShell title={`Admin: Xét duyệt ${applicationId} (API)`}>
      <div className="ft-stack-lg">
        <div className="ft-row-between">
          <Link
            to="/full-demo/admin/queue"
            className="ft-btn ft-btn-ghost ft-btn-sm"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Quay lại hàng đợi Admin
          </Link>
          <Button variant="outline" size="sm" onClick={loadAdminDetail}>
            <RotateCcw size={15} aria-hidden="true" />
            Làm mới
          </Button>
        </div>

        {loading ? (
          <LoadingState label="Đang tải báo cáo và trạng thái hồ sơ..." />
        ) : error || !app ? (
          <ErrorState
            description={error ?? 'Không tìm thấy hồ sơ hoặc báo cáo.'}
            onRetry={loadAdminDetail}
          />
        ) : (
          <>
            <section className="ft-card ft-card-pad ft-row-between">
              <div>
                <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
                  <code>{app.id}</code> — {app.borrowerLabel}
                </h1>
                <div
                  className="tabular-nums"
                  style={{ color: 'var(--ft-text-secondary)' }}
                >
                  {app.packageName ?? app.packageId} •{' '}
                  {formatVnd(app.requestedAmountVnd)} / {app.termMonths} tháng
                </div>
              </div>
              <div className="ft-row">
                <ApplicationStatusBadge status={app.status} />
                {disbursement && (
                  <DisbursementStatusBadge status={disbursement.status} />
                )}
              </div>
            </section>

            <div className="ft-grid ft-grid-2" style={{ alignItems: 'start' }}>
              <AiReportCard
                report={report}
                viewerLabel="Admin FinTrust • Cùng báo cáo với Ngân hàng"
              />

              <div className="ft-stack-md">
                <section className="ft-card ft-card-pad ft-stack-md">
                  <div className="ft-row">
                    <ClipboardCheck
                      size={20}
                      color="var(--ft-primary)"
                      aria-hidden="true"
                    />
                    <h2 style={{ margin: 0, fontSize: '1.1875rem' }}>
                      Quyết định thủ công của Admin FinTrust (Phase 12)
                    </h2>
                  </div>

                  {app.status !== 'WAITING_FINTRUST_ADMIN' ? (
                    <div className="ft-alert ft-alert-info">
                      <span>
                        Hồ sơ hiện ở trạng thái <code>{app.status}</code> (chỉ
                        ra quyết định khi đang ở{' '}
                        <code>WAITING_FINTRUST_ADMIN</code>).
                      </span>
                    </div>
                  ) : (
                    <form className="ft-stack-md" noValidate>
                      <FormField
                        label="Lý do quyết định của Admin FinTrust"
                        required
                        error={reasonError}
                      >
                        {(props) => (
                          <textarea
                            {...props}
                            className="ft-textarea"
                            placeholder="Nhập lý do duyệt, từ chối hoặc yêu cầu bổ sung..."
                            value={reason}
                            disabled={submitting}
                            onChange={(e) => setReason(e.target.value)}
                          />
                        )}
                      </FormField>

                      <div className="ft-row">
                        <Button
                          variant="primary"
                          loading={submitting}
                          onClick={(e) => void submitDecision(e, 'APPROVE')}
                        >
                          <CheckCircle2 size={16} aria-hidden="true" />
                          Duyệt hồ sơ
                        </Button>
                        <Button
                          variant="outline"
                          loading={submitting}
                          onClick={(e) =>
                            void submitDecision(e, 'NEEDS_MORE_INFO')
                          }
                        >
                          <MessageSquareWarning size={16} aria-hidden="true" />
                          Yêu cầu bổ sung
                        </Button>
                        <Button
                          variant="danger"
                          loading={submitting}
                          onClick={(e) => void submitDecision(e, 'DECLINE')}
                        >
                          <XCircle size={16} aria-hidden="true" />
                          Từ chối
                        </Button>
                      </div>
                    </form>
                  )}
                </section>

                <section className="ft-card ft-card-pad ft-stack-sm">
                  <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                    Quyết định đã ghi nhận
                  </h2>
                  {!decision ? (
                    <p style={{ margin: 0, color: 'var(--ft-text-muted)' }}>
                      Chưa có quyết định FinTrust nào cho hồ sơ này.
                    </p>
                  ) : (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 'var(--ft-radius-sm)',
                        backgroundColor: 'var(--ft-bg)',
                        border: '1px solid var(--ft-border)',
                      }}
                      className="ft-stack-sm"
                    >
                      <div className="ft-row-between">
                        <FinTrustDecisionBadge decision={decision.decision} />
                        <span
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--ft-text-muted)',
                          }}
                        >
                          {formatDateTime(decision.decidedAt)}
                        </span>
                      </div>
                      <p style={{ margin: 0 }}>{decision.reason}</p>
                      <span
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Actor: <code>{decision.actorId}</code> • Report:{' '}
                        <code>{decision.reportId}</code>
                      </span>
                    </div>
                  )}
                </section>
              </div>
            </div>
          </>
        )}
      </div>
    </FullDemoShell>
  );
}
