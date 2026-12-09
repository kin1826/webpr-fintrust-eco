import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../../components/Button';
import { OrgStatusBadge } from '../../components/StatusBadge';
import { useSession } from '../../context/SessionContext';
import { cleanDisplayText } from '../../utils/displayText';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import { OrganizationBrandProfilePanel } from './OrganizationBrandProfilePanel';
import type { V2OrganizationStatus } from '../../types/v2Auth';
import type {
  V2OrganizationDetail,
  V2OrganizationReviewAction,
} from '../../types/v2Phase04';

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
  const { session, refreshSession } = useSession();
  const { orgId } = useParams();
  const [items, setItems] = useState<V2OrganizationDetail[]>([]);
  const [requestVersion, setRequestVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    const req =
      scope === 'admin'
        ? v2Phase04Client.admin.listOrganizations()
        : v2Phase04Client.lender.getOrganization();
    void req.then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setItems(Array.isArray(result.data) ? result.data : [result.data]);
        setError('');
      } else {
        setError(result.error.message);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [requestVersion, scope]);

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
    <section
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
      {loading ? (
        <p role="status">Đang tải hồ sơ…</p>
      ) : error ? (
        <p className="ft-alert ft-alert-danger" role="alert">
          {error}
        </p>
      ) : selected ? (
        <div className="ft-stack-md">
          <div className="ft-row-between">
            <strong>{cleanDisplayText(selected.name) || selected.name}</strong>
            <OrgStatusBadge status={selected.status} />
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
              organizationName={cleanDisplayText(selected.name) || selected.name}
              canEdit={
                session?.role === 'LENDER_OWNER' ||
                session?.role === 'LENDER_MANAGER'
              }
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
            <li className="ft-row-between" key={item.id}>
              <Link to={`/admin/organizations/${item.id}`}>
                {cleanDisplayText(item.name) || item.name}
              </Link>
              <OrgStatusBadge status={item.status} />
            </li>
          ))}
        </ul>
      ) : (
        <p style={{ margin: 0 }}>
          {orgId ? 'Không tìm thấy tổ chức.' : 'Chưa có tổ chức.'}
        </p>
      )}
    </section>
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
