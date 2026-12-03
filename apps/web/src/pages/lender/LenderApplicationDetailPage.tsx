import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  FileCheck2,
  FileSpreadsheet,
  Info,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { PortalGuard } from '../../components/PortalGuard';
import { useSession } from '../../context/SessionContext';
import { apiClient } from '../../services/apiClient';
import type { ApplicationDetail, WorkProgress } from '../../types/contracts';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import {
  formatAnnualRate,
  formatDateTime,
  formatVnd,
} from '../../utils/format';
import {
  ApplicationStatusBadge,
  Badge,
  CheckOutcomeBadge,
  DemoDataBadge,
  TransactionStatusBadge,
  WorkProgressBadge,
} from '../../components/StatusBadge';
import { ErrorState, LoadingState } from '../../components/StateBlocks';

const progressOptions: Record<WorkProgress, string> = {
  NEW: 'Mới tiếp nhận',
  IN_PROGRESS: 'Đang xử lý',
  NEEDS_MANAGER: 'Cần quản lý xem',
};

export function LenderApplicationDetailPage() {
  const { applicationId } = useParams<{ applicationId: string }>();
  const location = useLocation();
  const { session } = useSession();
  const canAssign = session?.role === 'LENDER_OWNER' || session?.role === 'LENDER_MANAGER';
  const isStaff = session?.role === 'LENDER_STAFF';

  const statePackageName = (
    location.state as { packageName?: string } | null
  )?.packageName;

  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [packageName, setPackageName] = useState<string | undefined>(
    statePackageName,
  );
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const [eligibleStaff, setEligibleStaff] = useState<Record<string, string>>({});
  const [assigneesError, setAssigneesError] = useState<string | null>(null);
  const [saving, setSaving] = useState<'assignment' | 'progress' | null>(null);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!applicationId) {
      setError('Thiếu mã hồ sơ.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);

    const [detailRes, namesRes, staffRes] = await Promise.all([
      apiClient.lender.getApplication(applicationId),
      canAssign ? apiClient.lender.getOrgMemberNames() : null,
      canAssign ? apiClient.lender.getApplicationAssignees() : null,
    ]);

    if (!detailRes.ok) {
      setDetail(null);
      setError(detailRes.error.message);
      setLoading(false);
      return;
    }

    setDetail(detailRes.data);
    setMemberNames(namesRes?.ok ? namesRes.data : {});
    setEligibleStaff(staffRes?.ok ? staffRes.data : {});
    setAssigneesError(staffRes && !staffRes.ok ? staffRes.error.message : null);

    const app = detailRes.data.application;
    if (app.packageName) {
      setPackageName(app.packageName);
    } else if (!statePackageName && session?.role !== 'LENDER_STAFF') {
      const pkgRes = await apiClient.lender.getPackage(app.packageId);
      if (pkgRes.ok) {
        setPackageName(pkgRes.data.name);
      }
    }

    setLoading(false);
  }, [applicationId, canAssign, session?.role, statePackageName]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const app = detail?.application;
  const assessment = detail?.assessment ?? null;
  const transaction = detail?.transaction ?? null;
  const assigneeName = app?.assigneeUserId
    ? memberNames[app.assigneeUserId] ??
      (app.assigneeUserId === session?.userId ? session.displayName : app.assigneeUserId)
    : 'Chưa phân công';

  async function saveWorkflow(event: FormEvent<HTMLFormElement>, action: 'assignment' | 'progress') {
    event.preventDefault();
    if (!app || saving) return;

    const form = new FormData(event.currentTarget);
    setSaving(action);
    setMessage(null);
    const result = action === 'assignment'
      ? await apiClient.lender.assignApplication(app.id, String(form.get('assignee') ?? ''))
      : await apiClient.lender.updateProgress(app.id, form.get('progress') as WorkProgress);

    setSaving(null);
    if (!result.ok) {
      setMessage({ text: result.error.message, isError: true });
      return;
    }

    setDetail((current) => current?.application.id === app.id
      ? { ...current, application: result.data }
      : current);
    setMessage({
      text: action === 'assignment' ? 'Đã phân công hồ sơ.' : 'Đã cập nhật tiến độ.',
      isError: false,
    });
  }

  return (
    <PortalGuard
      requiredPortal="lender"
      breadcrumbs={[
        { label: 'Lender Portal', to: '/lender' },
        { label: 'Hồ sơ vay', to: '/lender/applications' },
        { label: applicationId ?? 'Chi tiết hồ sơ' },
      ]}
    >
      <div className="ft-stack-lg">
        <div className="ft-row-between">
          <Link
            to="/lender/applications"
            className="ft-btn ft-btn-ghost ft-btn-sm"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Quay lại danh sách hồ sơ
          </Link>
          <DemoDataBadge label="Chi tiết hồ sơ • Dữ liệu giả lập" />
        </div>

        {loading ? (
          <LoadingState label="Đang tải chi tiết hồ sơ từ API..." />
        ) : error || !app ? (
          <ErrorState
            title="Không thể mở chi tiết hồ sơ"
            description={
              error ??
              'Không tìm thấy hồ sơ trong phạm vi tổ chức hoặc phân công của bạn.'
            }
            onRetry={loadDetail}
          />
        ) : (
          <div className="ft-stack-lg">
            {/* Header Summary */}
            <section className="ft-card ft-card-pad ft-stack-md">
              <div className="ft-row-between">
                <div className="ft-stack-sm" style={{ gap: 4 }}>
                  <span
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Mã hồ sơ vay
                  </span>
                  <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
                    <code>{app.id}</code>
                  </h1>
                </div>
                <div className="ft-row">
                  <ApplicationStatusBadge status={app.status} />
                  <WorkProgressBadge progress={app.workProgress} />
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
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Người vay (giả lập)
                  </dt>
                  <dd style={{ margin: 0, fontWeight: 600 }}>
                    {app.borrowerLabel}
                  </dd>
                </div>

                <div>
                  <dt
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Gói vay đã chọn
                  </dt>
                  <dd style={{ margin: 0, fontWeight: 600 }}>
                    {packageName ?? <code>{app.packageId}</code>}
                    {packageName && (
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        <code>{app.packageId}</code>
                      </div>
                    )}
                  </dd>
                </div>

                <div>
                  <dt
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Số tiền đề nghị vay
                  </dt>
                  <dd
                    className="tabular-nums"
                    style={{
                      margin: 0,
                      fontWeight: 700,
                      color: 'var(--ft-primary)',
                    }}
                  >
                    {formatVnd(app.requestedAmountVnd)}
                  </dd>
                </div>

                <div>
                  <dt
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Kỳ hạn đề nghị
                  </dt>
                  <dd
                    className="tabular-nums"
                    style={{ margin: 0, fontWeight: 600 }}
                  >
                    {app.termMonths} tháng
                  </dd>
                </div>

                <div>
                  <dt
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Nhân sự phụ trách
                  </dt>
                  <dd style={{ margin: 0, fontWeight: 600 }}>
                    {app.assigneeUserId ? (
                      assigneeName
                    ) : (
                      <span style={{ color: 'var(--ft-text-muted)' }}>
                        Chưa phân công
                      </span>
                    )}
                  </dd>
                </div>

                <div>
                  <dt
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Thời điểm nộp hồ sơ
                  </dt>
                  <dd
                    className="tabular-nums"
                    style={{ margin: 0, fontWeight: 600 }}
                  >
                    {formatDateTime(app.submittedAt)}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Two-column detail: Terms Snapshot + FHS Assessment */}
            <div className="ft-grid ft-grid-2" style={{ alignItems: 'start' }}>
              {/* Terms Snapshot */}
              <section
                className="ft-card ft-card-pad ft-stack-md"
                aria-labelledby="terms-snapshot-heading"
              >
                <div className="ft-row">
                  <FileSpreadsheet
                    size={20}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                  <h2
                    id="terms-snapshot-heading"
                    style={{ margin: 0, fontSize: '1.1875rem' }}
                  >
                    Điều khoản tại thời điểm nộp (Snapshot)
                  </h2>
                </div>

                <p
                  style={{
                    margin: 0,
                    fontSize: '0.875rem',
                    color: 'var(--ft-text-secondary)',
                  }}
                >
                  Bản chụp điều khoản được lưu bất biến khi người vay gửi đơn,
                  không thay đổi nếu tổ chức cập nhật gói vay về sau.
                </p>

                <dl
                  style={{
                    margin: 0,
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: 14,
                    padding: 14,
                    borderRadius: 'var(--ft-radius-sm)',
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
                      Lãi suất năm
                    </dt>
                    <dd
                      className="tabular-nums"
                      style={{ margin: 0, fontWeight: 700 }}
                    >
                      {formatAnnualRate(app.termsSnapshot.annualRateBps)}
                    </dd>
                  </div>

                  <div>
                    <dt
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--ft-text-muted)',
                      }}
                    >
                      Phương thức trả
                    </dt>
                    <dd style={{ margin: 0, fontWeight: 600 }}>
                      Trả góp đều (dư nợ giảm dần)
                    </dd>
                  </div>

                  <div>
                    <dt
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--ft-text-muted)',
                      }}
                    >
                      Hạn mức gói lúc nộp
                    </dt>
                    <dd
                      className="tabular-nums"
                      style={{ margin: 0, fontWeight: 600 }}
                    >
                      {formatVnd(app.termsSnapshot.minAmountVnd)} –{' '}
                      {formatVnd(app.termsSnapshot.maxAmountVnd)}
                    </dd>
                  </div>

                  <div>
                    <dt
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--ft-text-muted)',
                      }}
                    >
                      Kỳ hạn gói lúc nộp
                    </dt>
                    <dd
                      className="tabular-nums"
                      style={{ margin: 0, fontWeight: 600 }}
                    >
                      {app.termsSnapshot.minTermMonths} –{' '}
                      {app.termsSnapshot.maxTermMonths} tháng
                    </dd>
                  </div>

                  <div style={{ gridColumn: '1 / -1' }}>
                    <dt
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--ft-text-muted)',
                      }}
                    >
                      FHS tối thiểu lúc nộp
                    </dt>
                    <dd
                      className="tabular-nums"
                      style={{ margin: 0, fontWeight: 600 }}
                    >
                      {app.termsSnapshot.minFhs !== null
                        ? `${app.termsSnapshot.minFhs} điểm`
                        : 'Không yêu cầu'}
                    </dd>
                  </div>
                </dl>

                <div className="ft-stack-sm">
                  <strong style={{ fontSize: '0.875rem' }}>
                    Điều kiện gói ghi nhận lúc nộp
                  </strong>
                  {app.termsSnapshot.conditions.length === 0 ? (
                    <span
                      style={{
                        fontSize: '0.875rem',
                        color: 'var(--ft-text-muted)',
                      }}
                    >
                      Không có điều kiện bổ sung.
                    </span>
                  ) : (
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: 0,
                        listStyle: 'none',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      {app.termsSnapshot.conditions.map((cond) => (
                        <li key={cond} className="ft-row">
                          <CheckCircle2
                            size={15}
                            color="var(--ft-primary)"
                            aria-hidden="true"
                          />
                          <span style={{ fontSize: '0.9375rem' }}>{cond}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              {/* Financial Assessment (FHS & Checks) */}
              <section
                className="ft-card ft-card-pad ft-stack-md"
                aria-labelledby="assessment-heading"
              >
                <div className="ft-row-between">
                  <div className="ft-row">
                    <Activity
                      size={20}
                      color="var(--ft-primary)"
                      aria-hidden="true"
                    />
                    <h2
                      id="assessment-heading"
                      style={{ margin: 0, fontSize: '1.1875rem' }}
                    >
                      Kết quả đánh giá giả lập (FHS)
                    </h2>
                  </div>
                  <DemoDataBadge label="Mô phỏng" />
                </div>

                {assessment === null ? (
                  <div className="ft-alert ft-alert-warning" role="status">
                    <Info size={18} aria-hidden="true" />
                    <div className="ft-stack-sm" style={{ gap: 4 }}>
                      <strong>Chưa có dữ liệu đánh giá</strong>
                      <span style={{ fontSize: '0.875rem' }}>
                        Hồ sơ này hiện chưa có bản ghi điểm FHS hoặc kết quả
                        kiểm tra điều kiện (thường gặp với hồ sơ mới gửi từ
                        iOS).
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="ft-stack-md">
                    <div
                      style={{
                        padding: 16,
                        borderRadius: 'var(--ft-radius-md)',
                        backgroundColor:
                          assessment.fhs === null
                            ? 'var(--ft-warning-bg)'
                            : 'var(--ft-mint-soft)',
                        border: `1px solid ${
                          assessment.fhs === null
                            ? 'var(--ft-warning-border)'
                            : 'var(--ft-success-border)'
                        }`,
                      }}
                      className="ft-row-between"
                    >
                      <div className="ft-stack-sm" style={{ gap: 2 }}>
                        <span
                          style={{
                            fontSize: '0.8125rem',
                            color: 'var(--ft-text-secondary)',
                          }}
                        >
                          Điểm sức khỏe tài chính (thang 0–1.000)
                        </span>
                        {assessment.fhs === null ? (
                          <strong style={{ color: 'var(--ft-warning-text)' }}>
                            Chưa có điểm FHS (Thiếu dữ liệu)
                          </strong>
                        ) : (
                          <strong
                            className="tabular-nums"
                            style={{
                              fontSize: '1.75rem',
                              color: 'var(--ft-primary)',
                            }}
                          >
                            {assessment.fhs} / 1.000
                          </strong>
                        )}
                      </div>

                      {app.termsSnapshot.minFhs !== null &&
                        assessment.fhs !== null && (
                          <Badge
                            tone={
                              assessment.fhs >= app.termsSnapshot.minFhs
                                ? 'success'
                                : 'danger'
                            }
                          >
                            {assessment.fhs >= app.termsSnapshot.minFhs
                              ? `Đạt ngưỡng (${app.termsSnapshot.minFhs})`
                              : `Dưới ngưỡng (${app.termsSnapshot.minFhs})`}
                          </Badge>
                        )}
                    </div>

                    <div className="ft-stack-sm" style={{ gap: 4 }}>
                      <strong style={{ fontSize: '0.875rem' }}>
                        Nhận xét minh họa
                      </strong>
                      <p
                        style={{
                          margin: 0,
                          color: 'var(--ft-text-secondary)',
                        }}
                      >
                        {assessment.mockInsight}
                      </p>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Ghi nhận lúc: {formatDateTime(assessment.recordedAt)}
                      </span>
                    </div>

                    <div className="ft-stack-sm">
                      <strong style={{ fontSize: '0.875rem' }}>
                        Chi tiết kiểm tra điều kiện
                      </strong>
                      {assessment.checks.length === 0 ? (
                        <span
                          style={{
                            fontSize: '0.875rem',
                            color: 'var(--ft-text-muted)',
                          }}
                        >
                          Chưa có tiêu chí kiểm tra nào được ghi nhận.
                        </span>
                      ) : (
                        <ul
                          style={{
                            listStyle: 'none',
                            margin: 0,
                            padding: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 10,
                          }}
                        >
                          {assessment.checks.map((chk, idx) => (
                            <li
                              key={`${chk.label}-${idx}`}
                              style={{
                                padding: 12,
                                borderRadius: 'var(--ft-radius-sm)',
                                border: '1px solid var(--ft-border)',
                                backgroundColor: 'var(--ft-bg)',
                              }}
                              className="ft-stack-sm"
                            >
                              <div className="ft-row-between">
                                <strong style={{ fontSize: '0.9375rem' }}>
                                  {chk.label}
                                </strong>
                                <CheckOutcomeBadge outcome={chk.outcome} />
                              </div>
                              <span
                                style={{
                                  fontSize: '0.875rem',
                                  color: 'var(--ft-text-secondary)',
                                }}
                              >
                                {chk.detail}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </section>
            </div>

            {/* Mock Evidence + Pending Assignment/Progress API */}
            <div className="ft-grid ft-grid-2" style={{ alignItems: 'start' }}>
              {/* Mock Transaction Evidence */}
              <section
                className="ft-card ft-card-pad ft-stack-md"
                aria-labelledby="evidence-heading"
              >
                <div className="ft-row-between">
                  <div className="ft-row">
                    <ShieldCheck
                      size={20}
                      color="var(--ft-primary)"
                      aria-hidden="true"
                    />
                    <h2
                      id="evidence-heading"
                      style={{ margin: 0, fontSize: '1.1875rem' }}
                    >
                      Chứng cứ mô phỏng (SIM-*)
                    </h2>
                  </div>
                  <DemoDataBadge label="Tham chiếu giả lập" />
                </div>

                {transaction === null ? (
                  <div className="ft-alert ft-alert-info" role="status">
                    <Info size={18} aria-hidden="true" />
                    <div className="ft-stack-sm" style={{ gap: 4 }}>
                      <strong>Chưa có chứng cứ mô phỏng</strong>
                      <span style={{ fontSize: '0.875rem' }}>
                        Hồ sơ này chưa gắn mã giao dịch hoặc chứng cứ tham chiếu{' '}
                        <code>SIM-*</code>.
                      </span>
                    </div>
                  </div>
                ) : (
                  <dl
                    style={{
                      margin: 0,
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      gap: 14,
                      padding: 14,
                      borderRadius: 'var(--ft-radius-sm)',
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
                        Mã tham chiếu mô phỏng
                      </dt>
                      <dd style={{ margin: 0, fontWeight: 700 }}>
                        <code>{transaction.reference}</code>
                      </dd>
                    </div>
                    <div>
                      <dt
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Trạng thái chứng cứ
                      </dt>
                      <dd style={{ margin: 0 }}>
                        <TransactionStatusBadge status={transaction.status} />
                      </dd>
                    </div>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <dt
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Thời điểm ghi nhận mô phỏng
                      </dt>
                      <dd
                        className="tabular-nums"
                        style={{ margin: 0, fontWeight: 600 }}
                      >
                        {formatDateTime(transaction.createdAt)}
                      </dd>
                    </div>
                  </dl>
                )}

                <p
                  style={{
                    margin: 0,
                    fontSize: '0.8125rem',
                    color: 'var(--ft-text-muted)',
                  }}
                >
                  Trạng thái chứng cứ <code>SIM-*</code> độc lập với trạng thái
                  xét duyệt hồ sơ và không thực hiện giao dịch tài chính thật.
                </p>
              </section>

              <section
                className="ft-card ft-card-pad ft-stack-md"
                aria-labelledby="workflow-heading"
              >
                <div className="ft-row">
                  <FileCheck2
                    size={20}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                  <h2
                    id="workflow-heading"
                    style={{ margin: 0, fontSize: '1.1875rem' }}
                  >
                    Phân công &amp; Tiến độ xử lý nội bộ
                  </h2>
                </div>

                <div
                  style={{
                    padding: 14,
                    borderRadius: 'var(--ft-radius-sm)',
                    backgroundColor: 'var(--ft-bg)',
                    border: '1px solid var(--ft-border)',
                  }}
                  className="ft-stack-sm"
                >
                  <div className="ft-row-between">
                    <span
                      className="ft-row"
                      style={{ color: 'var(--ft-text-secondary)' }}
                    >
                      <UserCheck size={16} aria-hidden="true" />
                      Nhân sự phụ trách hiện tại
                    </span>
                    <strong>
                      {assigneeName}
                    </strong>
                  </div>
                  <div className="ft-row-between">
                    <span style={{ color: 'var(--ft-text-secondary)' }}>
                      Tiến độ nội bộ hiện tại
                    </span>
                    <WorkProgressBadge progress={app.workProgress} />
                  </div>
                </div>

                {canAssign && (
                  <form className="ft-stack-sm" onSubmit={(event) => void saveWorkflow(event, 'assignment')}>
                    <FormField
                      label="Nhân viên xử lý"
                      error={assigneesError ?? undefined}
                      helpText={Object.keys(eligibleStaff).length === 0 && !assigneesError
                        ? 'Tổ chức chưa có nhân viên Staff đang hoạt động.'
                        : undefined}
                    >
                      {(props) => (
                        <select
                          {...props}
                          key={`${app.id}:${app.assigneeUserId}`}
                          name="assignee"
                          className="ft-select"
                          defaultValue={app.assigneeUserId ?? ''}
                          disabled={Boolean(saving) || Object.keys(eligibleStaff).length === 0}
                          required
                        >
                          <option value="" disabled>Chọn nhân viên</option>
                          {Object.entries(eligibleStaff).map(([id, name]) => (
                            <option key={id} value={id}>{name}</option>
                          ))}
                        </select>
                      )}
                    </FormField>
                    <div>
                      <Button type="submit" size="sm" loading={saving === 'assignment'}
                        disabled={Boolean(saving) || Object.keys(eligibleStaff).length === 0}>
                        Lưu phân công
                      </Button>
                    </div>
                  </form>
                )}

                {(canAssign || isStaff) && (
                  <form className="ft-stack-sm" onSubmit={(event) => void saveWorkflow(event, 'progress')}>
                    <FormField label="Tiến độ xử lý">
                      {(props) => (
                        <select
                          {...props}
                          key={`${app.id}:${app.workProgress}`}
                          name="progress"
                          className="ft-select"
                          defaultValue={app.workProgress}
                          disabled={Boolean(saving)}
                        >
                          {Object.entries(progressOptions).map(([value, label]) => (
                            <option key={value} value={value}>{label}</option>
                          ))}
                        </select>
                      )}
                    </FormField>
                    <div>
                      <Button type="submit" size="sm" loading={saving === 'progress'} disabled={Boolean(saving)}>
                        Lưu tiến độ
                      </Button>
                    </div>
                  </form>
                )}

                {message && (
                  <div className={`ft-alert ft-alert-${message.isError ? 'danger' : 'success'}`}
                    role={message.isError ? 'alert' : 'status'}>
                    {message.text}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </PortalGuard>
  );
}

