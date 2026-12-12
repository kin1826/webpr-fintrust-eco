import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeftRight, ArrowRight, Building2, Download, RefreshCw, UserRound } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Button } from '../../../components/Button';
import { EmptyState, ErrorState, LoadingState } from '../../../components/StateBlocks';
import { Badge } from '../../../components/StatusBadge';
import { exportAssessmentApplications, listAssessmentApplications, subscribeAssessmentInvalidations } from '../../../services/assessmentRemakeClient';
import { getAuthV2Mode } from '../../../services/v2AuthClient';
import { v2Phase04Client } from '../../../services/v2Phase04Client';
import type { AssessmentListItem, AssessmentListPage } from '../../../types/assessmentRemake';
import { formatDateTime, formatVnd } from '../../../utils/format';
import { assessmentStatus, contractStatus } from './assessmentPresentation';
import './assessment.css';

const FILTERS = ['q', 'organizationId', 'status', 'from', 'to', 'mode', 'sort'] as const;
const STATUSES = [
  'ANALYZING', 'WAITING_FINTRUST_ADMIN', 'PENDING_BANK_CONFIRMATION', 'AWAITING_TERMS_ACCEPTANCE',
  'PAYOUT_PENDING', 'PAYOUT_UNKNOWN', 'DISBURSED', 'FINTRUST_DECLINED', 'BANK_DECLINED',
  'CANCELLED', 'TERMS_EXPIRED', 'PAYOUT_FAILED', 'CANCELLED', 'SETTLED',
];
type CursorState = { previousCursors?: string[] };
type ReturnState = { returnTo: string; previousCursors: string[] };

export function AdminAssessmentList() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const previous = (location.state as CursorState | null)?.previousCursors ?? [];
  const queryKey = params.toString();
  const [response, setResponse] = useState<{ queryKey: string; page: AssessmentListPage }>();
  const [error, setError] = useState<{ queryKey: string; message: string }>();
  const [version, setVersion] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [organizations, setOrganizations] = useState<{ id: string; name: string }[]>([]);
  const page = response?.queryKey === queryKey ? response.page : undefined;
  const failure = error?.queryKey === queryKey ? error.message : undefined;
  const cursor = params.get('cursor');

  useEffect(() => {
    let active = true;
    void v2Phase04Client.admin.listOrganizations().then((result) => {
      if (active && result.ok) {
        setOrganizations(result.data.map(({ id, name }) => ({ id, name })));
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const query = new URLSearchParams(queryKey);
    query.set('limit', '20');
    let connected = false;
    let running = false;
    let stale = false;

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.hidden) schedule();
        else void refresh();
      }, connected ? 15000 : 2000);
    }

    async function refresh() {
      if (running) { stale = true; return; }
      running = true;
      const result = await listAssessmentApplications(query, controller.signal);
      running = false;
      if (controller.signal.aborted) return;
      if (result.ok) {
        setResponse({ queryKey, page: result.data });
        setError(undefined);
      } else {
        setError({ queryKey, message: result.error.message });
      }
      if (stale) { stale = false; void refresh(); return; }
      if (!cursor && (result.ok || result.error.code !== 'UNAUTHENTICATED' && result.error.code !== 'FORBIDDEN')) schedule();
    }
    void refresh();
    if (!cursor) subscribeAssessmentInvalidations(
      () => { if (!document.hidden) void refresh(); },
      controller.signal,
      (value) => { connected = value; schedule(); },
    );
    return () => { controller.abort(); clearTimeout(timer); };
  }, [cursor, queryKey, version]);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    for (const name of FILTERS) {
      const value = String(data.get(name) ?? '').trim();
      if (value && !(name === 'sort' && value === 'newest')) next.set(name, value);
    }
    setParams(next);
  }

  function changePage(nextCursor: string, prior: string[]) {
    const next = new URLSearchParams(params);
    if (nextCursor) next.set('cursor', nextCursor);
    else next.delete('cursor');
    setParams(next, { state: { previousCursors: prior } satisfies CursorState });
  }

  async function exportExcel() {
    setExporting(true);
    setExportError('');
    try {
      const result = await exportAssessmentApplications(params);
      if (!result.ok) {
        setExportError(result.error.message);
        return;
      }
      const workbookType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      if (!result.data.contentType.toLowerCase().startsWith(workbookType) || !result.data.blob.size) {
        setExportError('Máy chủ chưa trả về tệp Excel hợp lệ.');
        return;
      }
      const url = URL.createObjectURL(result.data.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = result.data.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError('Không thể tải file Excel. Vui lòng thử lại.');
    } finally {
      setExporting(false);
    }
  }

  const byStatus = page?.summary.byStatus ?? {};
  const counts = [
    ['Tổng hồ sơ', page?.summary.total],
    ['Chờ FinTrust', byStatus.WAITING_FINTRUST_ADMIN ?? 0],
    ['Chờ giải ngân', (byStatus.AWAITING_TERMS_ACCEPTANCE ?? 0) + (byStatus.PAYOUT_PENDING ?? 0) + (byStatus.PAYOUT_UNKNOWN ?? 0)],
    ['Đã giải ngân', byStatus.DISBURSED ?? 0],
  ] as const;
  const returnState: ReturnState = {
    returnTo: `/admin/applications${location.search}`,
    previousCursors: previous,
  };

  return (
    <section className="ft-remake ft-stack-md" aria-label="Hồ sơ và thẩm định">
      <div className="ft-row-between ft-remake-wrap">
        <h2>Hồ sơ &amp; Thẩm định</h2>
        <div className="ft-row ft-remake-wrap">
          {getAuthV2Mode() === 'api' && page && (
            <Button variant="outline" loading={exporting} onClick={() => void exportExcel()}>
              <Download size={16} aria-hidden="true" />{exporting ? 'Đang xuất…' : 'Xuất Excel'}
            </Button>
          )}
          <Button variant="outline" onClick={() => setVersion((value) => value + 1)}><RefreshCw size={16} aria-hidden="true" /> Làm mới</Button>
        </div>
      </div>
      {exportError && <div className="ft-alert ft-alert-warning" role="alert">{exportError}</div>}
      <dl className="ft-remake-stats">
        {counts.map(([label, value]) => <div key={label} className="ft-card ft-card-pad"><dt>{label}</dt><dd>{page ? value ?? '—' : '—'}</dd></div>)}
      </dl>
      <form key={FILTERS.map((key) => params.get(key) ?? '').join('|')} className="ft-card ft-card-pad ft-remake-filters" onSubmit={filter}>
        <label>Tìm hồ sơ<input className="ft-input" type="search" name="q" defaultValue={params.get('q') ?? ''} placeholder="Mã hồ sơ hoặc tên người vay" /></label>
        <label>Tổ chức<select className="ft-select" name="organizationId" defaultValue={params.get('organizationId') ?? ''}><option value="">Tất cả tổ chức</option>
          {params.get('organizationId') && !organizations.some(({ id }) => id === params.get('organizationId')) && <option value={params.get('organizationId') ?? ''}>{params.get('organizationId')}</option>}
          {organizations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Trạng thái<select className="ft-select" name="status" defaultValue={params.get('status') ?? ''}><option value="">Tất cả trạng thái</option>
          {STATUSES.map((status) => <option key={status} value={status}>{filterStatusLabel(status)}</option>)}
        </select></label>
        <label>Từ ngày<input className="ft-input" type="date" name="from" defaultValue={params.get('from') ?? ''} /></label>
        <label>Đến ngày<input className="ft-input" type="date" name="to" defaultValue={params.get('to') ?? ''} /></label>
        <label>Giải ngân<select className="ft-select" name="mode" defaultValue={params.get('mode') ?? ''}><option value="">Tất cả chế độ</option><option value="AUTO">Tự động (AUTO)</option><option value="MANUAL">Thủ công (MANUAL)</option></select></label>
        <label>Sắp xếp<select className="ft-select" name="sort" defaultValue={params.get('sort') ?? 'newest'}><option value="newest">Mới nhất</option><option value="oldest">Cũ nhất</option></select></label>
        <div className="ft-row ft-remake-wrap"><Button type="submit">Áp dụng</Button><Button variant="ghost" onClick={() => setParams(new URLSearchParams())}>Xóa lọc</Button></div>
      </form>
      {failure && <ErrorState title="Chưa thể cập nhật danh sách hồ sơ" description={failure} onRetry={() => setVersion((value) => value + 1)} />}
      {!page && !failure && <LoadingState label="Đang tải danh sách hồ sơ…" />}
      {page && (page.items.length ? (
        <div className="ft-stack-sm">{page.items.map((item) => <AssessmentCard key={item.id} item={item} returnState={returnState} />)}</div>
      ) : <EmptyState title="Chưa có hồ sơ phù hợp" description="Thay đổi từ khóa hoặc bộ lọc để tìm thêm hồ sơ." />)}
      {(cursor || page?.nextCursor) && (
        <nav className="ft-row-between ft-remake-wrap" aria-label="Trang hồ sơ">
          <Button variant="outline" disabled={!cursor} onClick={() => changePage(previous.at(-1) ?? '', previous.slice(0, -1))}>Trang trước</Button>
          <span>{previous.length ? `Trang ${previous.length + 1}` : cursor ? 'Trang hiện tại' : 'Trang 1'}</span>
          <Button variant="outline" disabled={!page?.nextCursor} onClick={() => page?.nextCursor && changePage(page.nextCursor, [...previous, cursor ?? ''])}>Trang sau</Button>
        </nav>
      )}
    </section>
  );
}

function filterStatusLabel(status: string) {
  switch (status) {
    case 'AWAITING_TERMS_ACCEPTANCE': return 'Chờ người vay xác nhận điều khoản';
    case 'PAYOUT_PENDING': return 'Đang giải ngân';
    case 'PAYOUT_UNKNOWN': return 'Chờ đối soát giải ngân';
    case 'FINTRUST_DECLINED': return 'FinTrust đã từ chối';
    case 'BANK_DECLINED': return 'Ngân hàng đã từ chối';
    default: return assessmentStatus(status).label;
  }
}

function AssessmentCard({ item, returnState }: { item: AssessmentListItem; returnState: ReturnState }) {
  const status = assessmentStatus(item.status);
  const contract = contractStatus(item.contract.status);
  return (
    <article className="ft-card ft-card-pad ft-stack-sm ft-remake-card">
      <div className="ft-row-between ft-remake-wrap">
        <div className="ft-row ft-remake-wrap">
          <strong className="ft-remake-code">{item.id}</strong>
          <small>Nộp {formatDateTime(item.submittedAt)}</small>
          {item.updatedAt && item.updatedAt !== item.submittedAt && <small>Cập nhật {formatDateTime(item.updatedAt)}</small>}
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <div className="ft-remake-parties">
        <span><UserRound aria-hidden="true" size={18} /> {item.borrower.displayName ?? 'Người vay'}</span>
        <ArrowLeftRight size={16} aria-hidden="true" />
        <span><Building2 aria-hidden="true" size={18} /> {item.lender.name ?? 'Tổ chức cho vay'}</span>
      </div>
      <dl className="ft-remake-metrics">
        <div><dt>Gói vay</dt><dd>{item.package.name ?? '—'}</dd></div>
        <div><dt>Số tiền đề nghị</dt><dd className="ft-remake-emphasis">{formatVnd(item.amountVnd)}</dd></div>
        <div><dt>Kỳ hạn</dt><dd>{item.termMonths} tháng</dd></div>
        <div><dt>FHS lúc nộp</dt><dd>{item.fhsAtSubmission == null ? 'Chưa có' : `${item.fhsAtSubmission}/100`}</dd></div>
      </dl>
      <div className="ft-row-between ft-remake-card-footer ft-remake-wrap">
        <div className="ft-row ft-remake-wrap">
          <small>Smart Contract</small><Badge tone={contract.tone}>{contract.label}</Badge>
          {item.contract.policyVersion != null && <small>Policy v{item.contract.policyVersion}</small>}
          {item.contract.txHashShort && <code>{item.contract.txHashShort}</code>}
        </div>
        <Link className="ft-btn ft-btn-outline ft-btn-sm" to={`/admin/applications/${encodeURIComponent(item.id)}`} state={returnState}>Chi tiết <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
    </article>
  );
}
