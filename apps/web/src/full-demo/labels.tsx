import { Badge } from '../components/StatusBadge';
import type {
  BorrowerReadinessStatus,
  DemoDisbursementStatus,
  FinTrustDecisionType,
} from '../types/contracts';

export function labelDisbursementStatus(status: DemoDisbursementStatus): string {
  switch (status) {
    case 'PENDING_BANK_CONFIRMATION':
      return 'Chờ ngân hàng xác nhận giải ngân';
    case 'DISBURSED':
      return 'Đã giải ngân mô phỏng';
    case 'BANK_DECLINED':
      return 'Ngân hàng từ chối giải ngân';
  }
}

export function DisbursementStatusBadge({
  status,
}: {
  status: DemoDisbursementStatus;
}) {
  const toneMap: Record<DemoDisbursementStatus, 'warning' | 'success' | 'danger'> =
    {
      PENDING_BANK_CONFIRMATION: 'warning',
      DISBURSED: 'success',
      BANK_DECLINED: 'danger',
    };
  return (
    <Badge tone={toneMap[status]}>{labelDisbursementStatus(status)}</Badge>
  );
}

export function FinTrustDecisionBadge({
  decision,
}: {
  decision: FinTrustDecisionType;
}) {
  const map: Record<
    FinTrustDecisionType,
    { label: string; tone: 'success' | 'danger' | 'warning' }
  > = {
    APPROVE: { label: 'FinTrust Duyệt (APPROVE)', tone: 'success' },
    DECLINE: { label: 'FinTrust Từ chối (DECLINE)', tone: 'danger' },
    NEEDS_MORE_INFO: { label: 'Yêu cầu bổ sung', tone: 'warning' },
  };
  return <Badge tone={map[decision].tone}>{map[decision].label}</Badge>;
}

export function ReadinessBadge({
  status,
}: {
  status: BorrowerReadinessStatus;
}) {
  const map: Record<
    BorrowerReadinessStatus,
    { label: string; tone: 'success' | 'warning' | 'danger' }
  > = {
    READY: { label: 'Dữ liệu sẵn sàng', tone: 'success' },
    INCOMPLETE: { label: 'Chưa đầy đủ', tone: 'warning' },
    INSUFFICIENT_DATA: { label: 'Thiếu dữ liệu', tone: 'danger' },
  };
  return <Badge tone={map[status].tone}>{map[status].label}</Badge>;
}
