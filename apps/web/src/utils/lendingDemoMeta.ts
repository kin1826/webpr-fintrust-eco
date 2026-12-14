import type {
  V2AdjudicationOutcome,
  V2ApplicationStatus,
  V2DecisionSource,
  V2DomainReasonCode,
  V2ReportSource,
} from '../types/v2Phase06';

export const APP_STATUS_META: Record<
  V2ApplicationStatus,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }
> = {
  DRAFT: { label: 'Bản nháp', tone: 'neutral' },
  SUBMITTED: { label: 'Đã nộp', tone: 'info' },
  ANALYZING: { label: 'Đang phân tích', tone: 'info' },
  WAITING_FINTRUST_ADMIN: { label: 'Chờ FinTrust Admin', tone: 'warning' },
  FINTRUST_DECLINED: { label: 'FinTrust từ chối', tone: 'danger' },
  PENDING_BANK_CONFIRMATION: {
    label: 'Chờ tổ chức xác nhận',
    tone: 'warning',
  },
  BANK_DECLINED: { label: 'Tổ chức từ chối', tone: 'danger' },
  AWAITING_TERMS_ACCEPTANCE: {
    label: 'Chờ người vay chấp thuận',
    tone: 'info',
  },
  TERMS_EXPIRED: { label: 'Điều khoản hết hạn', tone: 'danger' },
  PAYOUT_PENDING: { label: 'Đang giải ngân', tone: 'info' },
  PAYOUT_UNKNOWN: { label: 'Đang đối soát', tone: 'warning' },
  PAYOUT_FAILED: { label: 'Giải ngân thất bại', tone: 'danger' },
  DISBURSED: { label: 'Đã giải ngân', tone: 'success' },
  SETTLED: { label: 'Đã tất toán', tone: 'success' },
};

export const DOMAIN_REASON_LABELS: Record<V2DomainReasonCode, string> = {
  FTS_FLOOR: 'Dưới điểm sàn FTS',
  CASH_FLOW: 'Dòng tiền chưa đạt ngưỡng',
  REPAYMENT_CAPACITY: 'Khả năng trả nợ chưa đạt',
  SAVINGS: 'Mức tiết kiệm chưa đạt',
  RESERVE: 'Quỹ dự phòng chưa đạt',
  INCOME_STABILITY: 'Độ ổn định thu nhập chưa đạt',
  PROJECTED_DTI: 'DTI dự kiến vượt ngưỡng của gói vay',
  PROJECTED_OBLIGATION: 'Nghĩa vụ trả nợ vượt trần tháng',
  ACTIVE_OVERDUE: 'Đang có nợ quá hạn',
  LATE_HISTORY: 'Lịch sử trễ hạn vượt ngưỡng',
  AMOUNT: 'Số tiền vay ngoài hạn mức gói',
  TERM: 'Kỳ hạn vay ngoài phạm vi gói',
};

export const ADJUDICATION_OUTCOME_META: Record<
  V2AdjudicationOutcome,
  {
    code: string;
    label: string;
    tone: 'success' | 'warning' | 'danger';
  }
> = {
  CONTRACT_PASS: {
    code: 'TH1',
    label: 'FinTrust tự động duyệt',
    tone: 'success',
  },
  CONTRACT_FAIL: {
    code: 'TH2',
    label: 'TH2 · Ngoại lệ quy tắc Contract',
    tone: 'warning',
  },
  DATA_REQUIRED: { code: 'DATA_REQUIRED', label: 'Thiếu dữ liệu xác minh', tone: 'warning' },
  FLOOR_NOT_MET: {
    code: 'TH3',
    label: 'TH3 · Dưới điểm sàn FTS',
    tone: 'danger',
  },
};

export const DECISION_SOURCE_LABELS: Record<V2DecisionSource, string> = {
  CONTRACT_AUTOMATION: 'Contract (tự động)',
  FINTRUST_ADMIN: 'FinTrust Admin thẩm định',
  BANK_MEMBER: 'Nhân sự tổ chức duyệt thủ công',
  BANK_DELEGATION: 'Ủy quyền giải ngân tự động',
};

export const REPORT_SOURCE_META: Record<
  V2ReportSource,
  { label: string; tone: 'info' | 'neutral' }
> = {
  GEMINI: { label: 'Phân tích Gemini AI', tone: 'info' },
  AI_PROVIDER: { label: 'Diễn giải FinTrustAI', tone: 'info' },
  TEMPLATE_FALLBACK: { label: 'Mẫu chuẩn (Fallback)', tone: 'neutral' },
};

export const INBOX_EVENT_META: Record<
  string,
  {
    title: string;
    badge: string;
    tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger';
  }
> = {
  APPLICATION_ANALYZING: {
    title: 'FinTrust đang phân tích hồ sơ.',
    badge: 'Đang phân tích',
    tone: 'warning',
  },
  CONTRACT_AUTO_APPROVED: {
    title: 'FinTrust tự động duyệt hồ sơ qua Contract',
    badge: 'FinTrust tự động duyệt',
    tone: 'success',
  },
  FINTRUST_AUTO_APPROVED: {
    title: 'FinTrust tự động duyệt hồ sơ qua Contract',
    badge: 'FinTrust tự động duyệt',
    tone: 'success',
  },
  FINTRUST_APPROVED: {
    title: 'FinTrust đã phê duyệt và bàn giao hồ sơ',
    badge: 'Đã bàn giao',
    tone: 'success',
  },
  REPORT_READY: {
    title: 'Báo cáo thẩm định đã sẵn sàng',
    badge: 'Đã bàn giao PDF',
    tone: 'success',
  },
  LOAN_DISBURSED: {
    title: 'Giải ngân thành công',
    badge: 'Đã giải ngân',
    tone: 'success',
  },
  PAYOUT_DISBURSED: {
    title: 'Giải ngân thành công',
    badge: 'Đã giải ngân',
    tone: 'success',
  },
  DISBURSED: {
    title: 'Giải ngân thành công',
    badge: 'Đã giải ngân',
    tone: 'success',
  },
  PAYOUT_UNKNOWN: {
    title: 'Giải ngân đang chờ đối soát',
    badge: 'Đang đối soát',
    tone: 'warning',
  },
  PAYOUT_FAILED: {
    title: 'Giải ngân thất bại',
    badge: 'Thất bại',
    tone: 'danger',
  },
  FINTRUST_DECLINED: {
    title: 'FinTrust đã từ chối hồ sơ',
    badge: 'Từ chối',
    tone: 'danger',
  },
};

export function formatDomainReasonCode(code: string): string {
  return DOMAIN_REASON_LABELS[code as V2DomainReasonCode] ?? code;
}

export function getInboxEventMeta(event: string) {
  return (
    INBOX_EVENT_META[event] ?? {
      title: event,
      badge: event,
      tone: 'info' as const,
    }
  );
}
