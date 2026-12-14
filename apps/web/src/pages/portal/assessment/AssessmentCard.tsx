import { ArrowLeftRight, ArrowRight, Building2, CalendarDays, ChartNoAxesColumnIncreasing, Cuboid, ExternalLink, Package2, UserRound, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/StatusBadge';
import type { AssessmentListItem } from '../../../types/assessmentRemake';
import { formatDateTime, formatVnd } from '../../../utils/format';
import { assessmentStatus, bankApplicationStatus, contractStatus } from './assessmentPresentation';

export function AssessmentCard({ item, to, returnState, assignment, mode, showFts = true, scope = 'admin' }: {
  item: Omit<AssessmentListItem, 'submittedAt'> & { submittedAt: string | null };
  to: string;
  returnState?: { returnTo: string; previousCursors?: string[] };
  assignment?: string;
  mode?: 'AUTO' | 'MANUAL';
  showFts?: boolean;
  scope?: 'admin' | 'lender';
}) {
  const status = (scope === 'lender' ? bankApplicationStatus : assessmentStatus)(item.status);
  const contract = contractStatus(item.contract.status);
  return (
    <Link
      className="ft-card ft-remake-card"
      data-lender-card-tone={scope === 'lender' ? status.tone : undefined}
      to={to}
      state={returnState}
      aria-label={`Mở hồ sơ ${item.id}, người vay ${item.borrower.displayName ?? 'chưa rõ tên'}, số tiền ${formatVnd(item.amountVnd)}`}
    >
      <div className="ft-remake-card-top">
        <div className="ft-remake-card-identity">
          <span className="ft-remake-card-code"><span className="ft-brand-mark" aria-hidden="true">F</span><strong>{item.id}</strong></span>
          {item.submittedAt && <span>Nộp ngày: {formatDateTime(item.submittedAt)}</span>}
          {item.updatedAt && item.updatedAt !== item.submittedAt && <span>Cập nhật: {formatDateTime(item.updatedAt)}</span>}
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <div className="ft-remake-card-parties">
        <div className="ft-remake-party">
          <span className="ft-remake-party-icon"><UserRound aria-hidden="true" /></span>
          <span className="ft-remake-party-copy"><strong>{item.borrower.displayName ?? 'Người vay'}</strong><span>Người vay</span></span>
        </div>
        <ArrowLeftRight className="ft-remake-party-transfer" aria-hidden="true" />
        <div className="ft-remake-party">
          <span className="ft-remake-party-icon"><Building2 aria-hidden="true" /></span>
          <span className="ft-remake-party-copy"><strong>{item.lender.name ?? 'Tổ chức cho vay'}</strong><span>{assignment ?? 'Tổ chức cho vay'}</span></span>
        </div>
      </div>
      <dl className="ft-remake-card-metrics">
        <div className="ft-remake-card-metric"><dt><Package2 aria-hidden="true" />Gói vay</dt><dd>{item.package.name ?? '—'}</dd></div>
        <div className="ft-remake-card-metric"><dt><Wallet aria-hidden="true" />Số tiền đề nghị</dt><dd className="ft-remake-emphasis">{formatVnd(item.amountVnd)}</dd></div>
        <div className="ft-remake-card-metric"><dt><CalendarDays aria-hidden="true" />Kỳ hạn</dt><dd>{item.termMonths} tháng</dd></div>
        {showFts ? (
          <div className="ft-remake-card-metric ft-remake-card-fts"><dt><ChartNoAxesColumnIncreasing aria-hidden="true" />FTS</dt><dd>{item.ftsAtSubmission == null ? 'Chưa có' : <>{item.ftsAtSubmission}<span>/100</span></>}</dd></div>
        ) : <div className="ft-remake-card-metric"><dt>Giải ngân</dt><dd>{mode === 'AUTO' ? 'Tự động' : mode === 'MANUAL' ? 'Thủ công' : '—'}</dd></div>}
      </dl>
      <div className="ft-remake-card-bottom">
        <div className="ft-remake-contract">
          <Cuboid aria-hidden="true" />
          {showFts ? <>
            <strong>Smart Contract</strong><Badge tone={contract.tone}>{contract.label}</Badge>
            {mode && <Badge tone={mode === 'AUTO' ? 'info' : 'neutral'}>{mode === 'AUTO' ? 'Giải ngân tự động' : 'Giải ngân thủ công'}</Badge>}
            <span className="ft-remake-contract-meta">Policy {item.contract.policyVersion == null ? 'chưa có' : `v${item.contract.policyVersion}`}</span>
          </> : <strong>Báo cáo thẩm định rút gọn</strong>}
          {item.contract.txHashShort && <span className="ft-remake-tx">Tx: {item.contract.txHashShort}<ExternalLink aria-hidden="true" /></span>}
        </div>
        <span className="ft-btn ft-btn-outline ft-remake-detail-button" aria-hidden="true">Chi tiết <ArrowRight size={17} /></span>
      </div>
    </Link>
  );
}
