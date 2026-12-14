import { useBackgroundRefresh, usePageScroll, usePageSnapshot } from '../../hooks/usePageSnapshot';
import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/Button';
import { Badge, OrgStatusBadge } from '../../components/StatusBadge';
import { OnboardingReview } from './OnboardingReview';
import { useSession } from '../../context/SessionContext';
import { cleanDisplayText } from '../../utils/displayText';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import { OrganizationBrandProfilePanel } from './OrganizationBrandProfilePanel';
import type { V2OrganizationStatus } from '../../types/v2Auth';
import type {
  V2OrganizationDetail,
  V2OrganizationLendingStatus,
  V2OrganizationReviewAction,
} from '../../types/v2Phase04';

const LENDING_STATUS_META: Record<
  V2OrganizationLendingStatus,
  { label: string; tone: 'success' | 'warning' | 'danger' }
> = {
  ACTIVE: { label: 'Đang nhận hồ sơ vay', tone: 'success' },
  PAUSED: { label: 'Tạm dừng nhận hồ sơ mới', tone: 'warning' },
  STOPPED: { label: 'Đã ngừng nhận hồ sơ', tone: 'danger' },
};

const reviewActions: Partial<
  Record<
    V2OrganizationStatus,
    Array<{ action: V2OrganizationReviewAction; label: string }>
  >
> = {
  PENDING_VERIFICATION: [
    { action: 'APPROVE', label: 'Duyệt tổ chức' },
    { action: 'DECLINE', label: 'Từ chối xác minh' },
  ],
  ACTIVE: [{ action: 'SUSPEND', label: 'Tạm khóa tổ chức' }],
  SUSPENDED: [{ action: 'REACTIVATE', label: 'Mở lại tổ chức' }],
};

export function OrganizationReview({ scope }: { scope: 'lender' | 'admin' }) {
  const { session, refreshSession, authMode } = useSession();
  const { orgId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const onboardingId = searchParams.get('onboarding');
  const showOnboarding = authMode === 'api' && scope === 'admin' && !orgId;
  const [cached, setItems] = usePageSnapshot<V2OrganizationDetail[] | null>(scope+'-organizations', null);
  const items = cached ?? [];
  usePageScroll(scope+'-organizations', cached !== null);
  const [requestVersion, setRequestVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    const result = await (scope === 'admin' ? v2Phase04Client.admin.listOrganizations() : v2Phase04Client.lender.getOrganization());
    if (result.ok) {
      setItems(Array.isArray(result.data) ? result.data : [result.data]);
      setError('');
    } else {
      if (['UNAUTHENTICATED', 'FORBIDDEN'].includes(result.error.code)) setItems(null);
      setError(result.error.message);
    }
    setLoading(false);
  }, [setItems, scope]);
  const refreshOnChange = useCallback(() => refresh(), [refresh, requestVersion]);
  useBackgroundRefresh(refreshOnChange);

  function reload() {
    setLoading(true);
    setError('');
    setRequestVersion((version) => version + 1);
  }

  const selected =
    scope === 'admin' ? items.find((item) => item.id === orgId) : items[0];
  const options = selected
    ? scope === 'admin'
      ? reviewActions[selected.status]
      : session?.role === 'LENDER_OWNER' && selected.status === 'DRAFT'
        ? [{ action: 'SUBMIT' as const, label: 'Gửi xác minh' }]
        : undefined
    : undefined;

  return (
    <div className="ft-stack-md">
      {showOnboarding && <OnboardingReview selected={onboardingId}
        onClose={() => setSearchParams({})} onChanged={reload} />}
      {(!showOnboarding || !onboardingId) && <section
      className="ft-card ft-card-pad ft-stack-md"
      aria-label="Hồ sơ xác minh tổ chức"
    >
      <div className="ft-row-between">
        <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
          {scope === 'admin' ? 'Hồ sơ tổ chức' : 'Tổ chức của bạn'}
        </h2>
        <Button variant="outline" size="sm" onClick={reload} disabled={loading}>
          Làm mới
        </Button>
      </div>
      {notice && (
        <p className="ft-alert ft-alert-success" role="status">
          {notice}
        </p>
      )}
      {error && cached && <p role="status">Chưa đồng bộ: {error}</p>}
      {loading && !cached ? (
        <p role="status">Đang tải hồ sơ…</p>
      ) : error && !cached ? (
        <p className="ft-alert ft-alert-danger" role="alert">
          {error}
        </p>
      ) : selected ? (
        <div className="ft-stack-md">
          <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <strong>{cleanDisplayText(selected.name) || selected.name}</strong>
            <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <OrgStatusBadge status={selected.status} />
              <Badge
                tone={
                  LENDING_STATUS_META[selected.lendingStatus ?? 'ACTIVE'].tone
                }
              >
                {LENDING_STATUS_META[selected.lendingStatus ?? 'ACTIVE'].label}
              </Badge>
            </div>
          </div>
          {selected.submissionSummary && (
            <p style={{ margin: 0, overflowWrap: 'anywhere' }}>
              {selected.submissionSummary}
            </p>
          )}
          {options && (
            <ReviewForm
              key={`${selected.id}:${selected.status}`}
              organizationId={selected.id}
              scope={scope}
              options={options}
              onSaved={() => {
                setNotice(
                  scope === 'lender'
                    ? 'Đã gửi hồ sơ xác minh.'
                    : 'Đã lưu quyết định.',
                );
                reload();
                if (scope === 'lender') void refreshSession();
              }}
            />
          )}
          {scope === 'lender' && (
            <OrganizationBrandProfilePanel
              key={selected.id}
              organizationId={selected.id}
              organizationName={cleanDisplayText(selected.name) || selected.name}
              isPublic={selected.status === 'ACTIVE'}
              canEdit={
                session?.role === 'LENDER_OWNER' ||
                session?.role === 'LENDER_MANAGER'
              }
            />
          )}
          {scope === 'admin' && (
            <LendingIntakeControlForm
              organizationId={selected.id}
              currentLendingStatus={selected.lendingStatus ?? 'ACTIVE'}
              onSaved={(nextStatus) => {
                setNotice(
                  `Đã cập nhật trạng thái nhận hồ sơ vay → ${LENDING_STATUS_META[nextStatus].label}. Dữ liệu gói cũ và khoản vay đang mở vẫn đọc bình thường.`,
                );
                reload();
              }}
            />
          )}
          {scope === 'admin' && (
            <Link to="/admin/organizations">Về danh sách tổ chức</Link>
          )}
        </div>
      ) : scope === 'admin' && !orgId && items.length ? (
        <ul
          className="ft-stack-sm"
          style={{ listStyle: 'none', margin: 0, padding: 0 }}
        >
          {items.map((item) => (
            <li
              className="ft-row-between"
              key={item.id}
              style={{ flexWrap: 'wrap', gap: 8 }}
            >
              <Link to={`/admin/organizations/${item.id}`}>
                {cleanDisplayText(item.name) || item.name}
              </Link>
              <div className="ft-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <OrgStatusBadge status={item.status} />
                {item.lendingStatus && item.lendingStatus !== 'ACTIVE' && (
                  <Badge tone={LENDING_STATUS_META[item.lendingStatus].tone}>
                    {LENDING_STATUS_META[item.lendingStatus].label}
                  </Badge>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p style={{ margin: 0 }}>
          {orgId ? 'Không tìm thấy tổ chức.' : 'Chưa có tổ chức.'}
        </p>
      )}
    </section>}
    </div>
  );
}

function ReviewForm({
  organizationId,
  scope,
  options,
  onSaved,
}: {
  organizationId: string;
  scope: 'lender' | 'admin';
  options: Array<{
    action: V2OrganizationReviewAction | 'SUBMIT';
    label: string;
  }>;
  onSaved: () => void;
}) {
  const [note, setNote] = useState('');
  const [action, setAction] = useState<V2OrganizationReviewAction | 'SUBMIT'>(
    options[0].action,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const previous = useRef<{ fingerprint: string; key: string } | null>(null);
  const isAdmin = scope === 'admin';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !note.trim()) return;
    setBusy(true);
    setError('');
    const fingerprint = JSON.stringify([action, note.trim()]);
    if (previous.current?.fingerprint !== fingerprint) {
      previous.current = { fingerprint, key: crypto.randomUUID() };
    }
    const result =
      isAdmin && action !== 'SUBMIT'
        ? await v2Phase04Client.admin.decideOrganization(
            organizationId,
            action,
            note.trim(),
            previous.current.key,
          )
        : await v2Phase04Client.lender.submitOrganization(note.trim());
    setBusy(false);
    if (result.ok) onSaved();
    else setError(result.error.message);
  }

  return (
    <form className="ft-stack-sm" onSubmit={submit}>
      {isAdmin && options.length > 1 && (
        <label className="ft-stack-sm">
          Quyết định
          <select
            className="ft-select"
            value={action}
            onChange={(event) =>
              setAction(
                event.target.value as V2OrganizationReviewAction | 'SUBMIT',
              )
            }
            disabled={busy}
          >
            {options.map((option) => (
              <option key={option.action} value={option.action}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="ft-stack-sm">
        {isAdmin ? 'Lý do quyết định' : 'Nội dung gửi xác minh'}
        <textarea
          className="ft-input"
          name="note"
          rows={3}
          maxLength={1000}
          required
          value={note}
          onChange={(event) => setNote(event.target.value)}
          disabled={busy}
        />
      </label>
      {error && (
        <p className="ft-alert ft-alert-danger" role="alert">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" loading={busy} disabled={!note.trim()}>
          {options.find((option) => option.action === action)?.label}
        </Button>
      </div>
    </form>
  );
}

function LendingIntakeControlForm({
  organizationId,
  currentLendingStatus,
  onSaved,
}: {
  organizationId: string;
  currentLendingStatus: V2OrganizationLendingStatus;
  onSaved: (nextStatus: V2OrganizationLendingStatus) => void;
}) {
  const [targetStatus, setTargetStatus] = useState<V2OrganizationLendingStatus>(
    currentLendingStatus === 'ACTIVE' ? 'PAUSED' : 'ACTIVE',
  );
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [obligationsBlocked, setObligationsBlocked] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || !reason.trim()) return;
    setBusy(true);
    setError('');
    setObligationsBlocked(false);

    const res = await v2Phase04Client.admin.updateOrganizationLendingStatus(
      organizationId,
      targetStatus,
      reason.trim(),
    );
    setBusy(false);

    if (!res.ok) {
      if (res.error.code === 'ORGANIZATION_OBLIGATIONS_OPEN') {
        setObligationsBlocked(true);
      }
      setError(res.error.message);
      return;
    }

    setReason('');
    onSaved(targetStatus);
  }

  return (
    <section
      className="ft-stack-sm"
      aria-label="Kiểm soát nhận hồ sơ vay của tổ chức"
      style={{
        padding: '14px 16px',
        borderRadius: 10,
        border: '1px solid var(--ft-border)',
        background: 'var(--ft-bg-subtle)',
      }}
    >
      <div>
        <strong style={{ fontSize: '0.9375rem' }}>
          Tạm dừng / Ngừng hoạt động nhận hồ sơ vay (tách biệt trạng thái định danh)
        </strong>
        <p
          style={{
            margin: '4px 0 0',
            fontSize: '0.8125rem',
            color: 'var(--ft-text-secondary)',
          }}
        >
          Tạm dừng ngăn nhận hồ sơ mới nhưng vẫn giữ nguyên quyền đọc phiên bản
          gói cũ và tất toán khoản vay đang mở. Ngừng hoàn toàn chỉ thực hiện
          khi không còn nghĩa vụ đang mở.
        </p>
      </div>

      <form className="ft-stack-sm" onSubmit={handleSubmit}>
        <label className="ft-stack-xs" style={{ fontSize: '0.8125rem' }}>
          <span>Trạng thái nhận hồ sơ mới</span>
          <select
            className="ft-select"
            value={targetStatus}
            onChange={(e) =>
              setTargetStatus(e.target.value as V2OrganizationLendingStatus)
            }
            disabled={busy}
          >
            <option value="ACTIVE">Mở lại nhận hồ sơ vay (ACTIVE)</option>
            <option value="PAUSED">Tạm dừng nhận hồ sơ mới (PAUSED)</option>
            <option value="STOPPED">Yêu cầu ngừng hoàn toàn (STOPPED)</option>
          </select>
        </label>

        <label className="ft-stack-xs" style={{ fontSize: '0.8125rem' }}>
          <span>Lý do kiểm toán (bắt buộc)</span>
          <textarea
            className="ft-input"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ví dụ: Tạm dừng để rà soát hạn mức giải ngân Q4."
            disabled={busy}
            required
          />
        </label>

        {error && (
          <div
            className={`ft-alert ${obligationsBlocked ? 'ft-alert-warning' : 'ft-alert-danger'}`}
            role="alert"
          >
            <span>
              {obligationsBlocked && (
                <strong>[409 ORGANIZATION_OBLIGATIONS_OPEN] </strong>
              )}
              {error}
            </span>
          </div>
        )}

        <div className="ft-row" style={{ gap: 8 }}>
          <Button
            type="submit"
            size="sm"
            variant={targetStatus === 'STOPPED' ? 'danger' : 'primary'}
            loading={busy}
            disabled={!reason.trim()}
          >
            Cập nhật trạng thái nhận hồ sơ
          </Button>
          {obligationsBlocked && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setTargetStatus('PAUSED');
                setObligationsBlocked(false);
                setError('');
              }}
            >
              Chuyển sang Tạm dừng (PAUSED)
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
