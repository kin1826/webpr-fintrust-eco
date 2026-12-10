import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  FileText,
  Info,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { FhsFloorAssessmentBanner, FhsFloorBadge } from '../../components/FhsFloorBadge';
import { ReportPdfPanel } from '../../components/ReportPdfPanel';
import { StellarProofSection } from '../../components/StellarProofSection';
import { Badge } from '../../components/StatusBadge';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import { v2Phase06Client } from '../../services/v2Phase06Client';
import type { V2Membership } from '../../types/v2Phase04';
import type {
  V2Application,
  V2ApplicationStatus,
  V2Report,
} from '../../types/v2Phase06';
import { formatDateTime, formatVnd } from '../../utils/format';
import { cleanDisplayText } from '../../utils/displayText';

const APP_STATUS_LABEL: Record<
  V2ApplicationStatus,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }
> = {
  DRAFT: { label: 'Bản nháp', tone: 'neutral' },
  SUBMITTED: { label: 'Đã nộp', tone: 'info' },
  ANALYZING: { label: 'Đang phân tích', tone: 'info' },
  WAITING_FINTRUST_ADMIN: { label: 'Chờ FinTrust Admin', tone: 'warning' },
  FINTRUST_DECLINED: { label: 'FinTrust từ chối', tone: 'danger' },
  PENDING_BANK_CONFIRMATION: { label: 'Chờ ngân hàng xác nhận', tone: 'success' },
  BANK_DECLINED: { label: 'Ngân hàng từ chối', tone: 'danger' },
  AWAITING_TERMS_ACCEPTANCE: { label: 'Chờ ký điều khoản', tone: 'info' },
  TERMS_EXPIRED: { label: 'Điều khoản hết hạn', tone: 'danger' },
  PAYOUT_PENDING: { label: 'Đang giải ngân', tone: 'info' },
  PAYOUT_UNKNOWN: { label: 'Chờ đối soát giải ngân', tone: 'warning' },
  PAYOUT_FAILED: { label: 'Giải ngân thất bại', tone: 'danger' },
  DISBURSED: { label: 'Đã giải ngân', tone: 'success' },
};

export function LenderApplicationsPanel() {
  const { applicationId } = useParams();
  if (applicationId) {
    return <LenderApplicationDetailView applicationId={applicationId} />;
  }
  return <LenderApplicationsList />;
}

function LenderApplicationsList() {
  const { session } = useSession();
  const isStaff = session?.role === 'LENDER_STAFF';
  const [items, setItems] = useState<V2Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    void v2Phase06Client.lender.listApplications().then((res) => {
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

      {loading ? (
        <p role="status" style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          Đang tải danh sách hồ sơ vay...
        </p>
      ) : error ? (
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
                const statusMeta = APP_STATUS_LABEL[app.status];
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
                        {cleanDisplayText(app.packageName) || app.packageId}
                      </div>
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--ft-text-muted)',
                        }}
                      >
                        Ver: <code>{app.packageVersionId}</code>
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
                      {app.assignedMemberName ??
                        (app.assignedMemberId ? (
                          <code>{app.assignedMemberId}</code>
                        ) : (
                          <span style={{ color: 'var(--ft-text-muted)' }}>
                            Chưa phân công
                          </span>
                        ))}
                    </td>
                    <td>
                      <div className="ft-stack-sm" style={{ gap: 6 }}>
                        <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                        <FhsFloorBadge assessment={app.fhsFloorAssessment} />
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

  const [app, setApp] = useState<V2Application | null>(null);
  const [report, setReport] = useState<V2Report | null>(null);
  const [staffOptions, setStaffOptions] = useState<V2Membership[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState('');
  const [reason, setReason] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [deciding, setDeciding] = useState(false);
  const [receipt, setReceipt] = useState<{
    reference: string;
    amountVnd: number;
    accountMask: string;
    confirmedAt?: string;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reportPanelOpen, setReportPanelOpen] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    const [appRes, repRes, memRes] = await Promise.all([
      v2Phase06Client.lender.getApplication(applicationId),
      v2Phase06Client.reports.getReport('lender', applicationId),
      canAssign
        ? v2Phase04Client.lender.listMembers()
        : Promise.resolve({ ok: true as const, data: [] as V2Membership[] }),
    ]);

    if (!appRes.ok) {
      setApp(null);
      setError(appRes.error.message);
      setLoading(false);
      return;
    }
    setApp(appRes.data);
    setReceipt(null);
    if (appRes.data.status === 'DISBURSED') {
      const receiptRes = await v2Phase06Client.lender.getReceipt(applicationId);
      if (receiptRes.ok) {
        setReceipt(receiptRes.data);
      }
    }
    setSelectedStaffId(appRes.data.assignedMemberId ?? '');
    setReport(repRes.ok ? repRes.data : null);
    if (memRes.ok) {
      setStaffOptions(
        memRes.data.filter(
          (m) => m.role === 'LENDER_STAFF' && m.status === 'ACTIVE',
        ),
      );
    }
    setLoading(false);
  }, [applicationId, canAssign]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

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

  const statusMeta = APP_STATUS_LABEL[app.status];

  return (
    <div className="ft-stack-lg">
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
            Xem báo cáo
          </Button>
          {report && (
            <Badge tone={report.viewedAt ? 'success' : 'warning'}>
              {report.viewedAt
                ? `Bạn đã xác nhận xem báo cáo v${report.pdfVersion}`
                : `Chưa xác nhận xem báo cáo v${report.pdfVersion}`}
            </Badge>
          )}
        </div>
      </section>

      {/* BE-05 Bằng chứng Stellar (tách biệt với trạng thái xét duyệt hồ sơ) */}
      <StellarProofSection proof={app.blockchainProof} />

      {/* Bank Decision Section (Owner / Manager after FinTrust Admin approval) */}
      {v2Phase06Client.mode === 'api' &&
        canAssign &&
        app.status === 'PENDING_BANK_CONFIRMATION' && (
          <section
            className="ft-card ft-card-pad ft-stack-md"
            aria-label="Quyết định của ngân hàng"
          >
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
              Quyết định của ngân hàng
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

      {/* Staff Assignment (Owner / Manager only) */}
      {canAssign && (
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
