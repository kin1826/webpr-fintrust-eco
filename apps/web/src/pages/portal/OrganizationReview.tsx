import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../../components/Button';
import { OrgStatusBadge } from '../../components/StatusBadge';
import { useSession } from '../../context/SessionContext';
import { httpRequestV2 } from '../../services/v2AuthClient';
import { readStoredAuthToken } from '../../services/v2SessionCache';
import type { V2Organization, V2OrganizationStatus } from '../../types/v2Auth';

type Organization = V2Organization & { submissionSummary?: string };

const reviewActions: Partial<Record<V2OrganizationStatus, Array<{ action: string; label: string }>>> = {
  PENDING_VERIFICATION: [
    { action: 'APPROVE', label: 'Duyệt tổ chức' },
    { action: 'DECLINE', label: 'Từ chối xác minh' },
  ],
  ACTIVE: [{ action: 'SUSPEND', label: 'Tạm khóa tổ chức' }],
  SUSPENDED: [{ action: 'REACTIVATE', label: 'Mở lại tổ chức' }],
};

export function OrganizationReview({ scope }: { scope: 'lender' | 'admin' }) {
  const { authMode, session, refreshSession } = useSession();
  const { orgId } = useParams();
  const [items, setItems] = useState<Organization[]>([]);
  const [requestVersion, setRequestVersion] = useState(0);
  const [loading, setLoading] = useState(authMode === 'api');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const token = readStoredAuthToken()?.token;

  useEffect(() => {
    if (authMode !== 'api' || !token) return;
    let cancelled = false;
    const path = scope === 'admin' ? '/admin/organizations' : '/lender/organization';
    void httpRequestV2<Organization | Organization[]>(path, { token }).then(({ result }) => {
      if (cancelled) return;
      if (result.ok) setItems(Array.isArray(result.data) ? result.data : [result.data]);
      else setError(result.error.message);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [authMode, requestVersion, scope, token]);

  function reload() {
    setLoading(true);
    setError('');
    setRequestVersion((version) => version + 1);
  }

  if (authMode !== 'api') {
    return <p className="ft-alert ft-alert-info">Chạy Web ở chế độ API để dùng dữ liệu tổ chức trong PostgreSQL.</p>;
  }

  const selected = scope === 'admin' ? items.find((item) => item.id === orgId) : items[0];
  const options = selected
    ? scope === 'admin'
      ? reviewActions[selected.status]
      : session?.role === 'LENDER_OWNER' && selected.status === 'DRAFT'
        ? [{ action: 'SUBMIT', label: 'Gửi xác minh' }]
        : undefined
    : undefined;

  return (
    <section className="ft-card ft-card-pad ft-stack-md" aria-label="Hồ sơ xác minh tổ chức">
      <div className="ft-row-between">
        <h2>{scope === 'admin' ? 'Hồ sơ tổ chức' : 'Tổ chức của bạn'}</h2>
        <Button variant="outline" onClick={reload} disabled={loading}>Làm mới</Button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {loading ? <p role="status">Đang tải hồ sơ…</p> : error ? (
        <p className="ft-alert" role="alert">{error}</p>
      ) : selected ? (
        <div className="ft-stack-md">
          <div className="ft-row-between">
            <strong>{selected.name}</strong>
            <OrgStatusBadge status={selected.status} />
          </div>
          {selected.submissionSummary && <p style={{ overflowWrap: 'anywhere' }}>{selected.submissionSummary}</p>}
          {options && token && (
            <ReviewForm
              key={`${selected.id}:${selected.status}`}
              organizationId={selected.id}
              token={token}
              scope={scope}
              options={options}
              onSaved={() => {
                setNotice(scope === 'lender' ? 'Đã gửi hồ sơ xác minh.' : 'Đã lưu quyết định.');
                reload();
                if (scope === 'lender') void refreshSession();
              }}
            />
          )}
          {scope === 'admin' && <Link to="/admin/organizations">Về danh sách tổ chức</Link>}
        </div>
      ) : scope === 'admin' && !orgId && items.length ? (
        <ul className="ft-stack-sm">
          {items.map((item) => (
            <li className="ft-row-between" key={item.id}>
              <Link to={`/admin/organizations/${item.id}`}>{item.name}</Link>
              <OrgStatusBadge status={item.status} />
            </li>
          ))}
        </ul>
      ) : (
        <p>{orgId ? 'Không tìm thấy tổ chức.' : 'Chưa có tổ chức.'}</p>
      )}
    </section>
  );
}

function ReviewForm({ organizationId, token, scope, options, onSaved }: {
  organizationId: string;
  token: string;
  scope: 'lender' | 'admin';
  options: Array<{ action: string; label: string }>;
  onSaved: () => void;
}) {
  const [note, setNote] = useState('');
  const [action, setAction] = useState(options[0].action);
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
    const { result } = await httpRequestV2<Organization>(
      isAdmin ? `/admin/organizations/${organizationId}/decision` : '/lender/organization/submit',
      {
        method: 'POST',
        token,
        body: isAdmin ? { action, reason: note.trim() } : { summary: note.trim() },
        idempotencyKey: isAdmin ? previous.current.key : undefined,
      },
    );
    setBusy(false);
    if (result.ok) onSaved();
    else setError(result.error.message);
  }

  return (
    <form className="ft-stack-sm" onSubmit={submit}>
      {isAdmin && options.length > 1 && (
        <label className="ft-stack-sm">
          Quyết định
          <select className="ft-input" value={action} onChange={(event) => setAction(event.target.value)} disabled={busy}>
            {options.map((option) => <option key={option.action} value={option.action}>{option.label}</option>)}
          </select>
        </label>
      )}
      <label className="ft-stack-sm">
        {isAdmin ? 'Lý do quyết định' : 'Nội dung gửi xác minh'}
        <textarea className="ft-input" name="note" rows={3} maxLength={1000} required
          value={note} onChange={(event) => setNote(event.target.value)} disabled={busy} />
      </label>
      {error && <p className="ft-alert" role="alert">{error}</p>}
      <div>
        <Button type="submit" loading={busy} disabled={!note.trim()}>
          {options.find((option) => option.action === action)?.label}
        </Button>
      </div>
    </form>
  );
}
