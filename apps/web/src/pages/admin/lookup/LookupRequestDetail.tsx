import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/StatusBadge';
import { buildStellarExplorerUrl } from '../../../components/StellarProofSection';
import { lookupScopes, type LookupRequest } from '../../../services/adminLookupClient';
import { formatDateTime, formatVnd } from '../../../utils/format';
import './lookup.css';

const statuses = {
  AWAITING_CONSENT: { label: 'Chờ đồng ý', tone: 'warning' },
  QUEUED: { label: 'Đang tra cứu', tone: 'info' },
  COMPLETED: { label: 'Đã bổ sung dữ liệu', tone: 'success' },
  NO_DATA: { label: 'Không có dữ liệu mới', tone: 'neutral' },
  UNSUPPORTED: { label: 'Nguồn chưa hỗ trợ', tone: 'neutral' },
  NO_ELIGIBLE_BANK: { label: 'Không có nguồn phù hợp', tone: 'neutral' },
  DENIED: { label: 'Đã từ chối', tone: 'danger' },
  REVOKED: { label: 'Đã thu hồi quyền', tone: 'danger' },
  EXPIRED: { label: 'Đã hết hạn', tone: 'neutral' },
  FAILED: { label: 'Tra cứu không thành công', tone: 'danger' },
} as const;

const consentLabels: Record<string, string> = {
  PENDING: 'Chờ khách hàng đồng ý',
  GRANTED: 'Khách hàng đã đồng ý',
  DENIED: 'Khách hàng đã từ chối',
  REVOKED: 'Khách hàng đã thu hồi',
  EXPIRED: 'Quyền chia sẻ đã hết hạn',
  NOT_REQUIRED: 'Không phát sinh cấp quyền',
};

const outcomeLabels: Record<string, string> = {
  CONTRACT_PASS: 'Đạt điều kiện',
  PASS: 'Đạt điều kiện',
  CONTRACT_FAIL: 'Chưa đạt điều kiện',
  FAIL: 'Chưa đạt điều kiện',
  FLOOR_NOT_MET: 'Dưới điểm sàn',
  DATA_REQUIRED: 'Thiếu dữ liệu bắt buộc',
  FAILED: 'Xét duyệt không thành công',
  PENDING: 'Đang chờ kết quả',
};

const fieldLabels: Record<string, string> = {
  ...lookupScopes,
  monthlyIncomeVnd: 'Thu nhập tháng',
  monthlyEssentialExpenseVnd: 'Chi tiêu thiết yếu tháng',
  outstandingDebtVnd: 'Dư nợ hiện tại',
  currentMonthlyObligationVnd: 'Nghĩa vụ trả nợ tháng',
  activeOverdueDays: 'Số ngày quá hạn',
  lateInstallments: 'Số kỳ trả chậm',
  remainingDebtMonths: 'Kỳ hạn nợ còn lại',
  income: 'Thu nhập',
  expenses: 'Chi tiêu thiết yếu',
  debt: 'Dư nợ',
  paymentHistory: 'Lịch sử trả nợ',
  savings: 'Tiết kiệm',
  reserve: 'Quỹ dự phòng',
  savingsVnd: 'Tiết kiệm',
  reserveVnd: 'Quỹ dự phòng',
};

export function LookupStatusBadge({ status }: { status: string }) {
  const meta = statuses[status as keyof typeof statuses];
  return <Badge tone={meta?.tone ?? 'neutral'}>{meta?.label ?? status}</Badge>;
}

function FieldTags({ fields }: { fields: string[] }) {
  return <ul className="ft-lookup-tags">{fields.map(field => <li key={field}>{fieldLabels[field] ?? field}</li>)}</ul>;
}

function amount(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? formatVnd(value) : null;
}

function quantity(value: number | null | undefined, unit: string) {
  return typeof value === 'number' && Number.isFinite(value) ? `${value} ${unit}` : null;
}

export function LookupRequestDetail({ request, showApplication = true }: {
  request: LookupRequest;
  showApplication?: boolean;
}) {
  const rounds = [...(request.rounds ?? [])].sort((a, b) => a.round - b.round);
  const first = rounds.find(round => round.round === 1);
  const second = rounds.find(round => round.round === 2);
  const delta = first?.fts != null && second?.fts != null ? second.fts - first.fts : null;
  const data = request.data;
  const values: [string, string | null][] = [
    ['Thu nhập tháng', amount(data?.income?.monthlyIncomeVnd)],
    ['Thu nhập sáu tháng', data?.income?.monthlyIncomeHistoryVnd?.map(amount).join(' · ') ?? null],
    ['Tháng cuối kỳ', data?.income?.windowEndMonth ?? data?.expenses?.windowEndMonth ?? null],
    ['Chi ngoài trả nợ', amount(data?.expenses?.monthlyExpenseExcludingDebtVnd)],
    ['Chi tiêu thiết yếu tháng', amount(data?.expenses?.monthlyEssentialExpenseVnd)],
    ['Tiết kiệm', amount(data?.savings?.availableVnd)],
    ['Quỹ dự phòng', amount(data?.reserve?.reserveBalanceVnd ?? data?.reserve?.availableVnd)],
    ['Dư nợ hiện tại', amount(data?.debt?.outstandingVnd)],
    ['Nghĩa vụ trả nợ tháng', amount(data?.debt?.monthlyObligationVnd)],
    ['Kỳ hạn nợ còn lại', quantity(data?.debt?.remainingMonths, 'tháng')],
    ['Quá hạn đang hiệu lực', quantity(data?.paymentHistory?.activeOverdueDays, 'ngày')],
    ['Số kỳ trả chậm', quantity(data?.paymentHistory?.lateInstallments, 'kỳ')],
  ];

  return (
    <article className="ft-card ft-card-pad ft-stack-md ft-lookup-record">
      <div className="ft-lookup-record-title">
        <div>
          <h3>{request.borrowerName || 'Khách hàng'}</h3>
          <p>{request.mode === 'AUTOMATIC' ? 'Tra cứu tự động khi nộp hồ sơ' : 'Yêu cầu thủ công từ Admin'}</p>
        </div>
        <LookupStatusBadge status={request.status} />
      </div>
      <dl className="ft-lookup-meta">
        <div><dt>Ngân hàng nguồn</dt><dd>{request.bankName ?? 'Chưa có nguồn'}</dd></div>
        <div><dt>Quyền chia sẻ</dt><dd>{consentLabels[request.consentStatus] ?? request.consentStatus}</dd></div>
        <div><dt>Thời điểm tạo</dt><dd>{formatDateTime(request.createdAt)}</dd></div>
        {request.expiresAt && <div><dt>Hạn xử lý</dt><dd>{formatDateTime(request.expiresAt)}</dd></div>}
        <div className="ft-lookup-wide"><dt>Mục đích</dt><dd>{request.purpose}</dd></div>
        <div className="ft-lookup-wide"><dt>Mã yêu cầu</dt><dd className="ft-lookup-code">{request.id}</dd></div>
        {showApplication && request.applicationId && <div className="ft-lookup-wide"><dt>Hồ sơ vay</dt>
          <dd className="ft-lookup-code"><Link to={'/admin/applications/' + encodeURIComponent(request.applicationId)}>{request.applicationId}</Link></dd>
        </div>}
      </dl>
      {request.reason && <p className="ft-lookup-note">{request.reason}</p>}
      {!!request.scopes.length && <div className="ft-stack-xs"><h4>Dữ liệu yêu cầu</h4><FieldTags fields={request.scopes} /></div>}
      {!!request.addedFields.length && <div className="ft-stack-xs">
        <h4>Dữ liệu đã bổ sung</h4>
        <FieldTags fields={request.addedFields} />
        {values.some(([, value]) => value !== null) && <dl className="ft-lookup-meta">
          {values.flatMap(([label, value]) => value === null ? [] : [
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>,
          ])}
        </dl>}
      </div>}

      {!!rounds.length && <section className="ft-stack-sm" aria-label="Kết quả các vòng đánh giá">
        <div className="ft-lookup-record-title">
          <h4>Kết quả xét duyệt</h4>
          {delta != null && <span className="ft-lookup-delta">
            FTS {delta > 0 ? 'tăng' : delta < 0 ? 'giảm' : 'giữ nguyên'}{delta !== 0 && ` ${Math.abs(delta)} điểm`}
          </span>}
        </div>
        <ol className="ft-lookup-rounds">
          {rounds.map(round => {
            const url = round.proofTxHash && round.proofNetwork === 'testnet' ? buildStellarExplorerUrl({
              network: 'testnet', status: 'CONFIRMED', txHash: round.proofTxHash,
            }) : null;
            return <li key={round.round}>
              <strong>Vòng {round.round} · {round.round === 1 ? 'Dữ liệu ban đầu' : 'Dữ liệu sau tra cứu'}</strong>
              <span className="ft-lookup-round-score">{round.fts == null ? 'Chưa có FTS' : `${round.fts}/100 FTS`}</span>
              <span>{outcomeLabels[round.outcome] ?? round.outcome}</span>
              <small>Bản chụp {round.snapshotRevision}</small>
              {url && <a href={url} target="_blank" rel="noreferrer">Xem Stellar Testnet <ExternalLink size={14} aria-hidden="true" /></a>}
            </li>;
          })}
        </ol>
      </section>}
      {!!request.history?.length && <section className="ft-stack-xs">
        <h4>Lịch sử xử lý</h4>
        <ol className="ft-lookup-history">
          {request.history.map((event, index) => <li key={`${event.occurredAt}:${event.status}:${index}`}>
            <LookupStatusBadge status={event.status} /> <time dateTime={event.occurredAt}>{formatDateTime(event.occurredAt)}</time>
            {event.reason && <p>{event.reason}</p>}
          </li>)}
        </ol>
      </section>}
    </article>
  );
}
