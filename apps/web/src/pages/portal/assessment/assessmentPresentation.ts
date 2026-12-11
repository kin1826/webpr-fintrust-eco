import { APP_STATUS_META } from '../../../utils/lendingDemoMeta';
import type { V2ApplicationStatus } from '../../../types/v2Phase06';

type Meta = { label: string; tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' };

export function assessmentStatus(status: string): Meta {
  switch (status) {
    case 'SUBMITTED': case 'ANALYZING': case 'EVALUATING': case 'REPORT_PENDING': case 'RPC_RETRY':
      return { label: 'Đang thẩm định', tone: 'info' };
    case 'WAITING_FINTRUST_ADMIN':
      return { label: 'Chờ FinTrust duyệt', tone: 'warning' };
    case 'PENDING_BANK_CONFIRMATION':
      return { label: 'Chờ ngân hàng duyệt', tone: 'warning' };
    case 'AWAITING_TERMS_ACCEPTANCE': case 'PAYOUT_PENDING': case 'PAYOUT_UNKNOWN':
      return { label: 'Đã duyệt · Chờ giải ngân', tone: 'info' };
    case 'BANK_DECLINED': case 'FINTRUST_DECLINED':
      return { label: 'Đã từ chối', tone: 'danger' };
    case 'PAYOUT_FAILED':
      return { label: 'Cần xử lý', tone: 'danger' };
    case 'CANCELLED':
      return { label: 'Đã hủy', tone: 'neutral' };
    default:
      return APP_STATUS_META[status as V2ApplicationStatus] ?? { label: 'Đang cập nhật', tone: 'neutral' };
  }
}

export function contractStatus(status?: string | null): Meta {
  switch (status) {
    case 'PASS': return { label: 'Đạt · PASS', tone: 'success' };
    case 'FAIL': return { label: 'Không đạt · FAIL', tone: 'danger' };
    case 'PENDING': case 'EVALUATING': case 'QUEUED': return { label: 'Đang kiểm tra', tone: 'info' };
    case 'NOT_EXECUTED': case 'NOT_RUN': return { label: 'Chưa chạy', tone: 'neutral' };
    case 'SKIPPED': return { label: 'Không áp dụng', tone: 'neutral' };
    case 'ERROR': case 'RPC_RETRY': return { label: 'Lỗi kiểm tra', tone: 'warning' };
    default: return { label: 'Chưa có kết quả', tone: 'neutral' };
  }
}

export function preparationStatus(status: string | null | undefined, kind: 'report' | 'ai'): Meta {
  switch (status) {
    case 'READY': return { label: 'Đã có', tone: 'success' };
    case 'PENDING': return { label: kind === 'report' ? 'Đang tạo báo cáo' : 'Đang tạo diễn giải AI', tone: 'info' };
    case 'FALLBACK': return { label: 'Dùng diễn giải theo quy tắc', tone: 'info' };
    case 'FAILED': return { label: 'Chưa tạo được', tone: 'warning' };
    default: return { label: 'Chưa có', tone: 'neutral' };
  }
}

export const phaseLabels: Record<string, string> = {
  SUBMITTED: 'Tiếp nhận',
  CONTRACT: 'Thẩm định',
  REPORT: 'Báo cáo',
  AI: 'Diễn giải AI',
  FINTRUST: 'FinTrust',
  HANDOFF: 'Bàn giao',
  LENDER: 'Ngân hàng',
  TERMS: 'Điều khoản',
  PAYOUT: 'Giải ngân',
  SETTLEMENT: 'Theo dõi',
};
