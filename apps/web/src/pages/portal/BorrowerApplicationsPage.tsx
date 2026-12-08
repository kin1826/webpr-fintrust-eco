import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  FileText,
  PlusCircle,
  RefreshCw,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { PortalGuard } from '../../components/PortalGuard';
import { StellarProofSection } from '../../components/StellarProofSection';
import { Badge } from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { v2Phase06Client } from '../../services/v2Phase06Client';
import type {
  V2Application,
  V2ApplicationStatus,
  V2BorrowerApplicationDetail,
} from '../../types/v2Phase06';
import { formatDateTime, formatVnd } from '../../utils/format';

const BORROWER_APP_STATUS_LABEL: Record<
  V2ApplicationStatus,
  { label: string; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' }
> = {
  DRAFT: { label: 'Bản nháp', tone: 'neutral' },
  SUBMITTED: { label: 'Đã nộp hồ sơ', tone: 'info' },
  ANALYZING: { label: 'Đang phân tích', tone: 'info' },
  WAITING_FINTRUST_ADMIN: { label: 'Chờ FinTrust thẩm định', tone: 'warning' },
  FINTRUST_DECLINED: { label: 'FinTrust từ chối', tone: 'danger' },
  PENDING_BANK_CONFIRMATION: { label: 'Chờ tổ chức xác nhận', tone: 'info' },
  BANK_DECLINED: { label: 'Tổ chức từ chối', tone: 'danger' },
  AWAITING_TERMS_ACCEPTANCE: { label: 'Chờ xác nhận điều khoản', tone: 'warning' },
  TERMS_EXPIRED: { label: 'Điều khoản hết hạn', tone: 'danger' },
  PAYOUT_PENDING: { label: 'Đang giải ngân', tone: 'warning' },
  PAYOUT_UNKNOWN: { label: 'Đang đối soát giải ngân', tone: 'warning' },
  PAYOUT_FAILED: { label: 'Giải ngân thất bại', tone: 'danger' },
  DISBURSED: { label: 'Đã giải ngân', tone: 'success' },
};

const DEFAULT_PACKAGE_ID = '338324da-1140-5df7-90bb-cd6813217676';

function BorrowerApplicationDetailView({
  applicationId,
}: {
  applicationId: string;
}) {
  const [detail, setDetail] = useState<V2BorrowerApplicationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await v2Phase06Client.borrower.getApplication(applicationId);
    if (!res.ok) {
      setDetail(null);
      setError(res.error.message);
      setLoading(false);
      return;
    }
    setDetail(res.data);
    setLoading(false);
  }, [applicationId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  if (loading) {
    return (
      <section className="ft-card ft-card-pad">
        <p role="status" style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          Đang tải chi tiết hồ sơ {applicationId}...
        </p>
      </section>
    );
  }

  if (error || !detail) {
    return (
      <section className="ft-card ft-card-pad ft-stack-md">
        <Link to="/account/applications" className="ft-btn ft-btn-ghost ft-btn-sm">
          <ArrowLeft size={15} aria-hidden="true" />
          Quay lại danh sách hồ sơ
        </Link>
        <div className="ft-alert ft-alert-danger" role="alert">
          {error || 'Không tìm thấy hồ sơ vay của bạn.'}
        </div>
      </section>
    );
  }

  const app = detail.application;
  const statusMeta = BORROWER_APP_STATUS_LABEL[app.status];

  return (
    <div className="ft-stack-lg">
      <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <Link to="/account/applications" className="ft-btn ft-btn-ghost ft-btn-sm">
          <ArrowLeft size={15} aria-hidden="true" />
          Quay lại danh sách hồ sơ
        </Link>
        <Button variant="outline" size="sm" onClick={() => void loadDetail()}>
          <RefreshCw size={14} aria-hidden="true" />
          Làm mới
        </Button>
      </div>

      {/* Trạng thái xét duyệt hồ sơ (tách biệt với Bằng chứng Stellar) */}
      <section
        className="ft-card ft-card-pad ft-stack-md"
        aria-label="Thông tin chi tiết hồ sơ vay (Người vay)"
      >
        <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
              Hồ sơ <code>{app.id}</code>
            </h2>
            <div style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
              Gói vay: <strong>{app.packageName ?? app.packageId}</strong>
              {app.organizationName ? ` · ${app.organizationName}` : ''}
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
              Phiên bản gói vay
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

        {app.publicReason && (
          <div className="ft-alert ft-alert-info" role="status">
            <span>
              <strong>Ghi chú xét duyệt:</strong> {app.publicReason}
            </span>
          </div>
        )}
      </section>

      {/* Mục riêng: Bằng chứng Stellar đọc từ data.application.blockchainProof */}
      <StellarProofSection proof={app.blockchainProof} />

      {detail.receipt && (
        <section
          className="ft-card ft-card-pad ft-stack-sm"
          aria-label="Biên nhận giải ngân"
        >
          <h3 style={{ margin: 0, fontSize: '1.0625rem' }}>Biên nhận giải ngân</h3>
          <div className="ft-grid ft-grid-3">
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                Mã tham chiếu
              </div>
              <code>{detail.receipt.reference}</code>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                Số tiền giải ngân
              </div>
              <strong className="tabular-nums">
                {formatVnd(detail.receipt.amountVnd)}
              </strong>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                Tài khoản nhận
              </div>
              <span>{detail.receipt.accountMask}</span>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function BorrowerApplicationsListView() {
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const [apps, setApps] = useState<V2Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [amountVnd, setAmountVnd] = useState('25000000');
  const [termMonths, setTermMonths] = useState('12');
  const [submitting, setSubmitting] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await v2Phase06Client.borrower.listApplications();
    if (!res.ok) {
      setError(res.error.message);
      setLoading(false);
      return;
    }
    setApps(res.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(amountVnd);
    const term = Number(termMonths);
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(term) || term <= 0) {
      return;
    }
    setSubmitting(true);
    const res = await v2Phase06Client.borrower.submitApplication({
      packageId: DEFAULT_PACKAGE_ID,
      amountVnd: amount,
      termMonths: term,
    });
    setSubmitting(false);
    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }
    pushToast('Đã nộp hồ sơ vay thành công.', 'success');
    navigate(`/account/applications/${encodeURIComponent(res.data.id)}`);
  };

  return (
    <div className="ft-stack-lg">
      <section className="ft-card ft-card-pad ft-stack-md">
        <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="ft-row" style={{ gap: 8 }}>
            <FileText size={19} color="var(--ft-primary)" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Hồ sơ vay của tôi</h2>
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadList()}>
            <RefreshCw size={14} aria-hidden="true" />
            Làm mới
          </Button>
        </div>

        {loading ? (
          <p role="status" style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Đang tải danh sách hồ sơ...
          </p>
        ) : error ? (
          <div className="ft-alert ft-alert-danger" role="alert">
            {error}
          </div>
        ) : apps.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Bạn chưa có hồ sơ vay nào.
          </p>
        ) : (
          <div className="ft-stack-sm">
            {apps.map((app) => {
              const statusMeta = BORROWER_APP_STATUS_LABEL[app.status];
              return (
                <div
                  key={app.id}
                  className="ft-card ft-card-pad ft-row-between"
                  style={{ flexWrap: 'wrap', gap: 12 }}
                >
                  <div className="ft-stack-sm" style={{ gap: 4 }}>
                    <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <code>{app.id}</code>
                      <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                    </div>
                    <div style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
                      <strong className="tabular-nums">{formatVnd(app.amountVnd)}</strong> ·{' '}
                      {app.termMonths} tháng
                      {app.packageName ? ` · ${app.packageName}` : ''}
                    </div>
                  </div>
                  <Link
                    to={`/account/applications/${encodeURIComponent(app.id)}`}
                    className="ft-btn ft-btn-primary ft-btn-sm"
                  >
                    Xem chi tiết
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="ft-card ft-card-pad ft-stack-md">
        <div className="ft-row" style={{ gap: 8 }}>
          <PlusCircle size={18} color="var(--ft-primary)" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: '1.0625rem' }}>Nộp nhanh hồ sơ vay</h3>
        </div>
        <form onSubmit={handleSubmit} className="ft-grid ft-grid-3" style={{ alignItems: 'end' }}>
          <FormField label="Số tiền vay (VND)" required>
            {(props) => (
              <input
                {...props}
                type="number"
                min={1000000}
                step={1000000}
                className="ft-input"
                value={amountVnd}
                onChange={(e) => setAmountVnd(e.target.value)}
              />
            )}
          </FormField>
          <FormField label="Kỳ hạn (tháng)" required>
            {(props) => (
              <input
                {...props}
                type="number"
                min={3}
                max={60}
                className="ft-input"
                value={termMonths}
                onChange={(e) => setTermMonths(e.target.value)}
              />
            )}
          </FormField>
          <div>
            <Button type="submit" loading={submitting} style={{ width: '100%' }}>
              Nộp hồ sơ &amp; xem chi tiết
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}

export function BorrowerApplicationsPage() {
  const { applicationId } = useParams<{ applicationId?: string }>();
  return (
    <PortalGuard
      requiredPortal="borrower"
      breadcrumbs={
        applicationId
          ? [
              { label: 'Tài khoản Người vay', to: '/account' },
              { label: 'Hồ sơ vay', to: '/account/applications' },
              { label: 'Chi tiết hồ sơ' },
            ]
          : [
              { label: 'Tài khoản Người vay', to: '/account' },
              { label: 'Hồ sơ vay' },
            ]
      }
    >
      <div className="ft-stack-lg">
        <div className="ft-stack-sm" style={{ gap: 4 }}>
          <h1 style={{ margin: 0, fontSize: 'clamp(1.375rem, 2.5vw, 1.75rem)' }}>
            {applicationId ? 'Chi tiết hồ sơ vay' : 'Hồ sơ vay của tôi'}
          </h1>
          <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Theo dõi trạng thái xét duyệt hồ sơ vay và bằng chứng xác thực trên Stellar.
          </p>
        </div>

        {applicationId ? (
          <BorrowerApplicationDetailView applicationId={applicationId} />
        ) : (
          <BorrowerApplicationsListView />
        )}
      </div>
    </PortalGuard>
  );
}
