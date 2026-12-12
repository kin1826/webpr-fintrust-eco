import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button';
import { OnboardingDocuments, OnboardingFieldsSummary } from '../auth/OnboardingDocuments';
import { lenderOnboardingClient as api, onboardingLabels, type OnboardingDetail,
  type OnboardingSummary } from '../../services/lenderOnboardingClient';
import '../auth/organization-onboarding.css';

const actions: Record<string, string> = {
  APPROVE: 'Chấp nhận', REQUEST_REVISION: 'Yêu cầu bổ sung', DECLINE: 'Từ chối',
};
const historyLabels: Record<string, string> = {
  ORGANIZATION_ONBOARDING_SUBMITTED: 'Owner gửi hồ sơ',
  ORGANIZATION_ONBOARDING_APPROVE: 'Admin chấp nhận',
  ORGANIZATION_ONBOARDING_REQUEST_REVISION: 'Admin yêu cầu bổ sung',
  ORGANIZATION_ONBOARDING_DECLINE: 'Admin từ chối',
};
const date = (value: string | null) => value ? new Date(value).toLocaleString('vi-VN') : '—';
const kinds: Record<string, string> = { BANK: 'Ngân hàng', FINANCE_COMPANY: 'Công ty tài chính',
  OTHER_CREDIT_INSTITUTION: 'Tổ chức tín dụng khác' };

export function OnboardingReview({ selected, onClose, onChanged }: {
  selected: string | null; onClose: () => void; onChanged: () => void;
}) {
  const [items, setItems] = useState<OnboardingSummary[]>([]);
  const [detail, setDetail] = useState<OnboardingDetail | null>(null);
  const [filter, setFilter] = useState('');
  const [action, setAction] = useState('APPROVE');
  const [reason, setReason] = useState('');
  const [version, setVersion] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    setError('');
    if (selected) {
      setDetail(null);
      setVersion(null);
      setReason('');
      setAction('APPROVE');
      api.adminDetail(selected).then(result => { if (live) setDetail(result); })
        .catch(issue => { if (live) setError(issue.message); });
    } else {
      api.adminList().then(result => { if (live) setItems(result); })
        .catch(issue => { if (live) setError(issue.message); });
    }
    return () => { live = false; };
  }, [selected, reload]);

  async function decide(event: FormEvent) {
    event.preventDefault();
    if (!detail) return;
    setBusy(true);
    setError('');
    try {
      await api.decide(detail.id, action, reason, detail.version);
      setReload(value => value + 1);
      onChanged();
    } catch (issue) { setError((issue as Error).message); }
    finally { setBusy(false); }
  }

  const shown = version ? detail?.versions.find(entry => entry.version === version)?.snapshot : detail;
  return (
    <section className="ft-card ft-card-pad ft-stack-md">
      <div className="ft-row-between">
        <h2 className="ft-ed-h3">Xác minh đăng ký đối tác</h2>
        {selected ? <Button size="sm" variant="outline" onClick={onClose}>Về danh sách</Button>
          : <Button size="sm" variant="outline" onClick={() => setReload(value => value + 1)}>Làm mới</Button>}
      </div>
      {error && <p className="ft-alert ft-alert-danger" role="alert">{error}</p>}
      {selected ? (detail && shown ? <>
        <div className="ft-stack-xs">
          <strong>{detail.name} · {onboardingLabels[detail.status]}</strong>
          <span>{detail.email} · {detail.emailVerified ? 'Email đã xác thực' : 'Email chưa xác thực'}</span>
          <span>Gửi ngày {date(detail.submittedAt)}</span>
          {detail.decisionNote && <span>Ghi chú FinTrust. {detail.decisionNote}</span>}
        </div>
        {detail.versions.length > 1 && <label>Phiên bản hồ sơ <select className="ft-input" value={version ?? detail.version}
          onChange={e => setVersion(Number(e.target.value))}>
          {detail.versions.map(entry => <option value={entry.version} key={entry.version}>Phiên bản {entry.version} · {date(entry.submittedAt)}</option>)}
        </select></label>}
        <OnboardingFieldsSummary application={shown} />
        <h3>Tài liệu pháp lý</h3>
        <OnboardingDocuments application={{ id: detail.id, documents: shown.documents }} asAdmin />
        <h3>Lịch sử xử lý</h3>
        <ul>{detail.history.map((event, index) => <li key={index}>
          {date(event.createdAt)} · {historyLabels[event.action] ?? event.action} · {event.actorId}
          {event.reason && <> · {event.reason}</>}
        </li>)}</ul>
        {detail.status === 'PENDING_VERIFICATION' && (version === null || version === detail.version) && (
          <form className="ft-stack-sm" onSubmit={decide}>
            <label className="ft-stack-xs">Quyết định<select className="ft-input" value={action} onChange={e => setAction(e.target.value)}>
              {Object.entries(actions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <label className="ft-stack-xs">Lý do<textarea className="ft-input" required maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label>
            <div><Button type="submit" loading={busy} disabled={!reason.trim()}>Lưu quyết định</Button></div>
          </form>
        )}
      </> : !error && <p>Đang tải hồ sơ…</p>) : <>
        <label>Trạng thái <select className="ft-input" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="">Tất cả</option>
          {['PENDING_VERIFICATION', 'NEEDS_REVISION', 'REJECTED', 'ACTIVE'].map(status =>
            <option key={status} value={status}>{onboardingLabels[status]}</option>)}
        </select></label>
        {items.filter(entry => !filter || entry.status === filter).map(entry => (
          <div className="ft-onboarding-doc" key={entry.id}>
            <div><strong>{entry.name}</strong><br />
              <small>{kinds[entry.kind ?? ''] || 'Tổ chức cho vay'} · {entry.email} · {entry.emailVerified ? 'Email đã xác thực' : 'Email chưa xác thực'}</small>
            </div>
            <div>{onboardingLabels[entry.status]} · {date(entry.submittedAt)}</div>
            <Link to={'/admin/organizations?onboarding=' + entry.id}>Xem hồ sơ</Link>
          </div>
        ))}
        {!error && !items.some(entry => !filter || entry.status === filter) && <p>Chưa có hồ sơ phù hợp.</p>}
      </>}
    </section>
  );
}
