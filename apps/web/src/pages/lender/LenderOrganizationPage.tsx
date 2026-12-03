import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Building2, CheckCircle2, Send } from 'lucide-react';
import { PortalGuard } from '../../components/PortalGuard';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { apiClient } from '../../services/apiClient';
import type { Organization } from '../../types/contracts';
import { labelOrgKind } from '../../utils/format';
import { validateOrgSummary } from '../../utils/validation';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { OrgStatusBadge } from '../../components/StatusBadge';
import { ErrorState, LoadingState } from '../../components/StateBlocks';

export function LenderOrganizationPage() {
  const { session } = useSession();
  const { pushToast } = useToast();
  const [org, setOrg] = useState<Organization | null>(null);
  const [summary, setSummary] = useState('');
  const [summaryError, setSummaryError] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOrg = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiClient.lender.getOrganization();
    if (!res.ok) {
      setError(res.error.message);
    } else {
      setOrg(res.data);
      setSummary(res.data.summary);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadOrg();
  }, [loadOrg]);

  const isOwner = session?.role === 'LENDER_OWNER';
  const canSubmit =
    Boolean(org) &&
    isOwner &&
    (org?.status === 'DRAFT' || org?.status === 'REJECTED');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const err = validateOrgSummary(summary);
    if (err) {
      setSummaryError(err);
      return;
    }
    setSummaryError(undefined);
    setSubmitting(true);
    const res = await apiClient.lender.submitOrganization({ summary });
    setSubmitting(false);

    if (!res.ok) {
      setSummaryError(res.error.fieldErrors?.summary);
      pushToast(res.error.message, 'error');
      return;
    }

    setOrg(res.data);
    pushToast(
      'Đã gửi hồ sơ xác minh mẫu. Vui lòng chuyển sang Admin để phê duyệt.',
      'success',
    );
  };

  return (
    <PortalGuard
      requiredPortal="lender"
      breadcrumbs={[
        { label: 'Lender Portal', to: '/lender' },
        { label: 'Tổ chức & Xác minh' },
      ]}
    >
      {loading ? (
        <LoadingState label="Đang tải thông tin tổ chức..." />
      ) : error || !org ? (
        <ErrorState
          description={error ?? 'Không tìm thấy tổ chức.'}
          onRetry={loadOrg}
        />
      ) : (
        <div className="ft-stack-lg" style={{ maxWidth: 820 }}>
          <div className="ft-row-between">
            <div className="ft-row">
              <Building2
                size={22}
                color="var(--ft-primary)"
                aria-hidden="true"
              />
              <h1 style={{ margin: 0, fontSize: '1.5rem' }}>{org.name}</h1>
            </div>
            <OrgStatusBadge status={org.status} />
          </div>

          {/* Organization Overview */}
          <section className="ft-card ft-card-pad ft-stack-md">
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
              Thông tin định danh giả lập
            </h2>
            <dl
              style={{
                margin: 0,
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: 16,
              }}
            >
              <div>
                <dt
                  style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}
                >
                  Mã tổ chức
                </dt>
                <dd style={{ margin: 0, fontWeight: 600 }}>
                  <code>{org.id}</code>
                </dd>
              </div>
              <div>
                <dt
                  style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}
                >
                  Loại hình
                </dt>
                <dd style={{ margin: 0, fontWeight: 600 }}>
                  {labelOrgKind(org.kind)}
                </dd>
              </div>
              <div>
                <dt
                  style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}
                >
                  Mã tham chiếu xác minh
                </dt>
                <dd style={{ margin: 0, fontWeight: 600 }}>
                  <code>{org.verificationRef}</code>
                </dd>
              </div>
            </dl>

            <div className="ft-stack-sm">
              <strong style={{ fontSize: '0.875rem' }}>
                Tiến trình xác minh mẫu
              </strong>
              <div className="ft-row" style={{ gap: 12 }}>
                {[
                  { label: '1. Khởi tạo nháp', active: true },
                  {
                    label: '2. Đã gửi chờ duyệt',
                    active: org.status !== 'DRAFT',
                  },
                  {
                    label:
                      org.status === 'REJECTED'
                        ? '3. Bị từ chối (cần gửi lại)'
                        : org.status === 'SUSPENDED'
                          ? '3. Đang tạm khóa'
                          : '3. Đang hoạt động',
                    active:
                      org.status === 'ACTIVE' ||
                      org.status === 'REJECTED' ||
                      org.status === 'SUSPENDED',
                  },
                ].map((step) => (
                  <span
                    key={step.label}
                    className={`ft-badge ${
                      step.active ? 'ft-badge-success' : 'ft-badge-neutral'
                    }`}
                  >
                    <CheckCircle2 size={14} aria-hidden="true" />
                    {step.label}
                  </span>
                ))}
              </div>
            </div>
          </section>

          {/* Verification Submission Form */}
          <section className="ft-card ft-card-pad ft-stack-md">
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
              Nộp hồ sơ xác minh tổ chức (Mẫu)
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: '0.9375rem',
                color: 'var(--ft-text-secondary)',
              }}
            >
              Bản demo không dùng upload tài liệu thật; chỉ cần xác nhận tóm tắt
              năng lực tổ chức mẫu và gửi yêu cầu tới Quản trị nền tảng.
            </p>

            {!isOwner && (
              <div className="ft-alert ft-alert-warning">
                <span>
                  Chỉ <strong>Chủ tổ chức (Owner)</strong> mới có quyền gửi hồ
                  sơ xác minh tổ chức.
                </span>
              </div>
            )}

            {isOwner && org.status === 'PENDING_VERIFICATION' && (
              <div className="ft-alert ft-alert-info">
                <span>
                  Hồ sơ đã được gửi và đang chờ Platform Admin phê duyệt.
                </span>
              </div>
            )}

            {isOwner && org.status === 'ACTIVE' && (
              <div className="ft-alert ft-alert-success">
                <span>
                  Tổ chức đã được xác minh và đang hoạt động. Bạn có thể công bố
                  gói vay lên Marketplace.
                </span>
              </div>
            )}

            {isOwner && org.status === 'SUSPENDED' && (
              <div className="ft-alert ft-alert-danger">
                <span>
                  Tổ chức đang bị tạm khóa. Chỉ Platform Admin mới có thể mở lại
                  tổ chức.
                </span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="ft-stack-md" noValidate>
              <FormField
                label="Tóm tắt hồ sơ tổ chức mẫu"
                required
                helpText="Tối đa 500 ký tự. Dữ liệu giả lập."
                error={summaryError}
              >
                {(props) => (
                  <textarea
                    {...props}
                    className="ft-textarea"
                    value={summary}
                    disabled={!canSubmit || submitting}
                    maxLength={500}
                    onChange={(e) => setSummary(e.target.value)}
                  />
                )}
              </FormField>

              <div className="ft-row" style={{ justifyContent: 'flex-end' }}>
                <Button
                  type="submit"
                  loading={submitting}
                  disabled={!canSubmit}
                >
                  <Send size={16} aria-hidden="true" />
                  {org.status === 'REJECTED'
                    ? 'Gửi lại hồ sơ xác minh'
                    : 'Gửi hồ sơ xác minh mẫu'}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </PortalGuard>
  );
}
