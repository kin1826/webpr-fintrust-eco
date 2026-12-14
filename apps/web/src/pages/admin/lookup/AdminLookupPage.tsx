import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Search } from 'lucide-react';
import { Button } from '../../../components/Button';
import { EmptyState, ErrorState, LoadingState } from '../../../components/StateBlocks';
import { useSession } from '../../../context/SessionContext';
import { adminLookupClient, lookupScopes, type LookupRequest, type LookupSource } from '../../../services/adminLookupClient';
import { formatDateTime } from '../../../utils/format';
import { LookupRequestDetail, LookupStatusBadge } from './LookupRequestDetail';

type Scope = keyof typeof lookupScopes;

export function AdminLookupPage() {
  const { authMode } = useSession();
  if (authMode !== 'api') return <div className="ft-lookup"><EmptyState
    title="Tra cứu cần kết nối Backend"
    description="Mở FinTrust ở chế độ API để xem hồ sơ và gửi yêu cầu theo quyền đã cấp."
  /></div>;
  return <LookupWorkspace />;
}

function LookupWorkspace() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [revision, setRevision] = useState(0);
  const [requests, setRequests] = useState<LookupRequest[]>([]);
  const [selection, setSelection] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const selected = requests.find(request => request.id === selection) ?? requests[0];
  const splitView = creating || Boolean(selected);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const hasPending = requests.some(request => ['AWAITING_CONSENT', 'QUEUED'].includes(request.status));

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setRequests([]);
    void adminLookupClient.list(query, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (result.ok) setRequests(result.data);
      else setError(result.error.message);
      setLoading(false);
    });
    return () => controller.abort();
  }, [query, revision]);

  useEffect(() => {
    if (!hasPending) return;
    const controller = new AbortController();
    let inFlight = false;
    const timer = window.setInterval(async () => {
      if (document.hidden || inFlight) return;
      inFlight = true;
      const result = await adminLookupClient.list(query, controller.signal);
      inFlight = false;
      if (controller.signal.aborted) return;
      if (result.ok) setRequests(result.data);
      else {
        setRequests([]);
        setError(result.error.message);
      }
    }, 8000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [hasPending, query, revision]);

  function refresh() {
    setRevision(value => value + 1);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = search.trim();
    setSelection(null);
    if (next === query) refresh();
    else setQuery(next);
  }

  function onCreated(request: LookupRequest) {
    setSearch('');
    setQuery('');
    setSelection(request.id);
    setCreating(false);
    refresh();
  }

  return <div className="ft-lookup ft-stack-lg">
    <section className="ft-card ft-card-pad ft-lookup-toolbar" aria-label="Công cụ tra cứu">
      <form className="ft-lookup-search" onSubmit={submitSearch}>
        <label htmlFor="lookup-query">Tìm yêu cầu tra cứu</label>
        <div className="ft-lookup-field-action">
          <input id="lookup-query" className="ft-input" type="search" value={search} maxLength={150}
            placeholder="Tên khách hàng, mã hồ sơ hoặc khoản vay" onChange={event => setSearch(event.target.value)} />
          <Button type="submit" variant="outline"><Search size={17} aria-hidden="true" /> Tìm</Button>
        </div>
      </form>
      <div className="ft-lookup-actions">
        <Button variant="outline" onClick={refresh} disabled={loading}>
          <RefreshCw size={16} aria-hidden="true" /> Làm mới
        </Button>
        <Button onClick={() => setCreating(true)} disabled={creating} aria-expanded={creating} aria-controls={creating ? 'lookup-create' : undefined}>
          <Plus size={18} aria-hidden="true" /> Tạo yêu cầu
        </Button>
      </div>
    </section>

    <div className={splitView ? "ft-lookup-workspace" : undefined}>
      <section className="ft-card ft-card-pad ft-stack-md ft-lookup-queue" aria-labelledby="lookup-queue-heading">
        <div className="ft-lookup-record-title">
          <h2 id="lookup-queue-heading">Danh sách yêu cầu</h2>
          {!loading && !error && <small role="status">{requests.length} yêu cầu</small>}
        </div>
        {loading ? <LoadingState label="Đang tải yêu cầu tra cứu…" /> : error ?
          <ErrorState title="Chưa thể tải yêu cầu" description={error} onRetry={refresh} /> : !requests.length ?
          <EmptyState title={query ? 'Không tìm thấy yêu cầu' : 'Chưa có yêu cầu tra cứu'}
            description={query ? 'Thử tên khách hàng hoặc mã khác.' : 'Yêu cầu tự động và yêu cầu do Admin tạo sẽ xuất hiện tại đây.'} /> :
          <ul className="ft-lookup-queue-list">
            {requests.map(request => <li key={request.id}>
              <button type="button" className="ft-lookup-item" aria-pressed={selected?.id === request.id} disabled={creating}
                onClick={() => { setSelection(request.id); resultHeading.current?.focus(); }}>
                <span className="ft-lookup-item-name"><strong>{request.borrowerName || 'Khách hàng'}</strong>
                  <LookupStatusBadge status={request.status} />
                </span>
                <span>{request.bankName ?? 'Chưa có nguồn'} · {request.mode === 'AUTOMATIC' ? 'Tự động' : 'Thủ công'}</span>
                <time dateTime={request.createdAt}>{formatDateTime(request.createdAt)}</time>
              </button>
            </li>)}
          </ul>}
      </section>

      {creating ? <ManualLookupForm onCancel={() => setCreating(false)} onCreated={onCreated} /> :
        selected && <section className="ft-lookup-result ft-stack-sm" aria-labelledby="lookup-result-heading">
          <h2 id="lookup-result-heading" ref={resultHeading} tabIndex={-1}>Chi tiết yêu cầu</h2>
          <LookupRequestDetail request={selected} />
        </section>}
    </div>
  </div>;
}

function ManualLookupForm({ onCancel, onCreated }: {
  onCancel: () => void;
  onCreated: (request: LookupRequest) => void;
}) {
  const [term, setTerm] = useState('');
  const [sources, setSources] = useState<LookupSource[] | null>(null);
  const [finding, setFinding] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [borrowerId, setBorrowerId] = useState('');
  const [bankId, setBankId] = useState('');
  const [scopes, setScopes] = useState<Scope[]>([]);
  const [purpose, setPurpose] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const borrower = sources?.find(item => item.borrowerId === borrowerId);
  const selectedBank = borrower?.banks.find(bank => bank.id === bankId && bank.supportsLookup);
  const searchRequest = useRef<AbortController | null>(null);
  const createRequest = useRef<{ fingerprint: string; key: string } | null>(null);
  const sending = useRef(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const canCreate = Boolean(selectedBank && scopes.length && purpose.trim());

  useEffect(() => {
    searchInput.current?.focus();
    return () => searchRequest.current?.abort();
  }, []);

  async function findSources(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = term.trim();
    if (!query || sending.current) return;
    searchRequest.current?.abort();
    const controller = new AbortController();
    searchRequest.current = controller;
    setFinding(true);
    setSearchError('');
    setSources(null);
    setBorrowerId('');
    setBankId('');
    const result = await adminLookupClient.sources(query, controller.signal);
    if (controller.signal.aborted) return;
    setFinding(false);
    if (!result.ok) {
      setSearchError(result.error.message);
      return;
    }
    setSources(result.data);
    if (result.data.length === 1) setBorrowerId(result.data[0].borrowerId);
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedBank || !canCreate || sending.current) return;
    const payload = { borrowerId, bankId: selectedBank.id, scopes: [...scopes].sort(), purpose: purpose.trim() };
    const fingerprint = JSON.stringify(payload);
    if (createRequest.current?.fingerprint !== fingerprint) {
      createRequest.current = { fingerprint, key: globalThis.crypto?.randomUUID?.() ??
        `lookup-${Date.now()}-${Math.random().toString(16).slice(2)}` };
    }
    sending.current = true;
    setCreating(true);
    setError('');
    const result = await adminLookupClient.create(payload, createRequest.current.key);
    sending.current = false;
    setCreating(false);
    if (result.ok) onCreated(result.data);
    else setError(result.error.message);
  }

  return <section id="lookup-create" className="ft-card ft-card-pad ft-stack-md ft-lookup-create" aria-labelledby="lookup-create-title">
    <div className="ft-lookup-record-title">
      <div className="ft-stack-xs">
        <h2 id="lookup-create-title">Tạo yêu cầu tra cứu</h2>
        <p>Khách hàng xác nhận quyền chia sẻ trước khi FinTrust lấy dữ liệu từ ngân hàng.</p>
      </div>
      <Button variant="ghost" onClick={onCancel} disabled={creating}>Hủy</Button>
    </div>
    <form className="ft-lookup-search" onSubmit={findSources}>
      <label htmlFor="lookup-borrower-query">Khách hàng đã có khoản vay</label>
      <div className="ft-lookup-field-action">
        <input ref={searchInput} id="lookup-borrower-query" className="ft-input" type="search" value={term}
          placeholder="Tên khách hàng, mã hồ sơ hoặc khoản vay" maxLength={150} disabled={creating} required
          onChange={event => {
            searchRequest.current?.abort();
            setTerm(event.target.value);
            setFinding(false);
            setSearchError('');
            setSources(null);
            setBorrowerId('');
            setBankId('');
          }} />
        <Button type="submit" variant="outline" loading={finding} disabled={creating || !term.trim()}>
          <Search size={17} aria-hidden="true" /> Tìm nguồn
        </Button>
      </div>
    </form>
    {searchError && <p className="ft-lookup-error" role="alert">{searchError}</p>}
    {sources?.length === 0 && <p role="status" className="ft-lookup-note">Không tìm thấy khách hàng có khoản vay phù hợp.</p>}

    {!!sources?.length && <form className="ft-stack-md" onSubmit={create}>
      <fieldset className="ft-lookup-form-fields ft-stack-md" disabled={creating}>
        <label className="ft-lookup-field">Khách hàng
          <select className="ft-select" value={borrowerId} required onChange={event => { setBorrowerId(event.target.value); setBankId(''); }}>
            <option value="">Chọn khách hàng</option>
            {sources.map(item => <option key={item.borrowerId} value={item.borrowerId}>{item.borrowerName}</option>)}
          </select>
        </label>
        {borrower && <label className="ft-lookup-field">Ngân hàng nguồn
          <select className="ft-select" value={bankId} required onChange={event => setBankId(event.target.value)}>
            <option value="">Chọn ngân hàng</option>
            {borrower.banks.map(bank => <option key={bank.id} value={bank.id} disabled={!bank.supportsLookup}>
              {bank.name}{bank.supportsLookup ? '' : ' · Chưa hỗ trợ tra cứu'}
            </option>)}
          </select>
        </label>}
        {borrower && !borrower.banks.some(bank => bank.supportsLookup) &&
          <p className="ft-lookup-note" role="status">Khách hàng chưa có nguồn hỗ trợ tra cứu.</p>}
        {selectedBank && <>
          <fieldset className="ft-lookup-fieldset">
            <legend>Nhóm dữ liệu yêu cầu</legend>
            <div className="ft-lookup-checkboxes">
              {(Object.keys(lookupScopes) as Scope[]).map(scope => <label key={scope}>
                <input type="checkbox" checked={scopes.includes(scope)} onChange={event => setScopes(values =>
                  event.target.checked ? [...values, scope] : values.filter(value => value !== scope))} />
                {lookupScopes[scope]}
              </label>)}
            </div>
          </fieldset>
          <label className="ft-lookup-field">Mục đích tra cứu
            <textarea className="ft-textarea" rows={3} value={purpose} maxLength={300} required
              onChange={event => setPurpose(event.target.value)} />
          </label>
        </>}
      </fieldset>
      {error && <p className="ft-lookup-error" role="alert">{error}</p>}
      <div className="ft-lookup-actions">
        <Button type="submit" loading={creating} disabled={!canCreate}>Gửi yêu cầu</Button>
      </div>
    </form>}
  </section>;
}
