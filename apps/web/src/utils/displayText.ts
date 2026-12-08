import type { V2RepaymentMethod } from '../types/v2Phase04';

export const REPAYMENT_SHORT_LABEL: Record<V2RepaymentMethod, string> = {
  AMORTIZED_FIXED: 'Trả góp đều',
  EQUAL_PRINCIPAL: 'Trả gốc đều',
};

export const REPAYMENT_LONG_LABEL: Record<V2RepaymentMethod, string> = {
  AMORTIZED_FIXED: 'Trả góp đều hàng tháng',
  EQUAL_PRINCIPAL: 'Trả gốc đều, lãi giảm dần',
};

export const REPAYMENT_EXPLANATION: Record<V2RepaymentMethod, string> = {
  AMORTIZED_FIXED:
    'Tổng số tiền gốc và lãi thanh toán mỗi tháng được giữ ổn định xuyên suốt kỳ hạn, thuận tiện lên kế hoạch chi tiêu cố định.',
  EQUAL_PRINCIPAL:
    'Tiền gốc chia đều mỗi tháng, tiền lãi tính trên dư nợ thực tế còn lại nên khoản trả giảm dần theo thời gian.',
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TECH_SLUG_PATTERN = /^(?:org|pkg|ver|usr|user|app|mem)-[a-z0-9-]+$/i;
const INLINE_TECH_SLUG_PATTERN = /\borg-[a-z0-9-]+\b/gi;
const DEMO_WORDS_PATTERN =
  /(?<![\p{L}\p{N}])(?:demo|mô phỏng|giả lập|dữ liệu mẫu|dữ liệu giả lập|bản trình diễn|fixture)(?![\p{L}\p{N}])/giu;

const rateFormatter = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 2,
});

export function formatRateValue(annualInterestPct: number): string {
  return rateFormatter.format(annualInterestPct);
}

/**
 * Làm sạch văn bản hiển thị cho khách hàng và người dùng:
 * loại bỏ từ khóa Demo / Mô phỏng / Giả lập / Dữ liệu mẫu mà không chạm tới dữ liệu hay ID gốc.
 */
export function cleanDisplayText(value?: string | null): string {
  if (!value) return '';
  return value
    .replace(
      /[[(]\s*(?:demo|mô phỏng|giả lập|dữ liệu mẫu|dữ liệu giả lập|fixture)\s*[\])]/giu,
      ' ',
    )
    .replace(DEMO_WORDS_PATTERN, ' ')
    .replace(/\s*[-·|:]\s*$/g, '')
    .replace(/^\s*[-·|:]\s*/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function formatCleanOrgName(
  organizationName?: string | null,
): string | null {
  const cleaned = cleanDisplayText(organizationName);
  if (
    !cleaned ||
    UUID_PATTERN.test(cleaned) ||
    TECH_SLUG_PATTERN.test(cleaned)
  ) {
    return null;
  }
  return cleaned;
}

export function formatCleanPackageName(
  name: string,
  cleanedOrgName?: string | null,
): string {
  let cleaned = cleanDisplayText(name);
  if (UUID_PATTERN.test(cleaned)) return 'Gói vay tiêu chuẩn';
  if (INLINE_TECH_SLUG_PATTERN.test(cleaned)) {
    cleaned = cleaned
      .replace(INLINE_TECH_SLUG_PATTERN, cleanedOrgName ?? '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  return cleaned || 'Gói vay tiêu chuẩn';
}

export function formatCleanPersonName(displayName?: string | null): string {
  const cleaned = cleanDisplayText(displayName);
  if (!cleaned || UUID_PATTERN.test(cleaned) || TECH_SLUG_PATTERN.test(cleaned)) {
    return 'Thành viên FinTrust';
  }
  return cleaned;
}

const TECHNICAL_ERROR_HINT =
  /(?:INTERNAL_ERROR|STORAGE_ERROR|SQL|ECONNREFUSED|Failed to fetch|NetworkError|TypeError|SyntaxError|500|502|503|504|timeout|máy chủ demo|fixture|postgres|supabase)/i;

export function formatCleanErrorMessage(
  rawMessage?: string | null,
  fallback = 'Chưa thể tải dữ liệu lúc này. Bạn có thể bấm Thử lại sau ít giây.',
): string {
  if (!rawMessage) return fallback;
  if (TECHNICAL_ERROR_HINT.test(rawMessage)) {
    return fallback;
  }
  const cleaned = cleanDisplayText(rawMessage);
  return cleaned || fallback;
}
