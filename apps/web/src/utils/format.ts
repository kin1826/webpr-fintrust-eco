import type {
  ApplicationStatus,
  CheckOutcome,
  EffectivePackageStatus,
  MockTransactionStatus,
  OrganizationKind,
  OrganizationStatus,
  SessionRole,
  WorkProgress,
} from '../types/contracts';

const vndFormatter = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeZone: 'Asia/Ho_Chi_Minh',
});

const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function formatVnd(amount: number): string {
  return `${vndFormatter.format(Math.round(amount))} VND`;
}

export function formatCompactVnd(amount: number): string {
  if (amount >= 1_000_000_000) {
    const ty = amount / 1_000_000_000;
    return `${Number.isInteger(ty) ? ty : ty.toFixed(1).replace('.', ',')} tỷ VND`;
  }
  if (amount >= 1_000_000) {
    const tr = amount / 1_000_000;
    return `${Number.isInteger(tr) ? tr : tr.toFixed(1).replace('.', ',')} triệu VND`;
  }
  return formatVnd(amount);
}

export function formatAnnualRate(bps: number): string {
  const percent = bps / 100;
  const formatted = percent.toLocaleString('vi-VN', {
    minimumFractionDigits: Number.isInteger(percent) ? 0 : 1,
    maximumFractionDigits: 2,
  });
  return `${formatted}%/năm`;
}

export function formatDate(iso: string | null): string {
  if (!iso) return 'Không giới hạn';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Không xác định';
  return dateFormatter.format(parsed);
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return dateTimeFormatter.format(parsed);
}

/**
 * Chuẩn hóa chuỗi tiếng Việt (bỏ dấu, chuyển đ/Đ, lowercase, gọn khoảng trắng)
 * phục vụ tìm kiếm từ khóa không dấu.
 */
export function normalizeVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function labelOrgKind(kind: OrganizationKind | 'OTHER_CREDIT_INSTITUTION'): string {
  if (kind === 'BANK') return 'Ngân hàng';
  if (kind === 'FINANCE_COMPANY') return 'Công ty tài chính';
  return 'Tổ chức tín dụng khác';
}

export function labelOrgStatus(status: OrganizationStatus | 'CLOSED'): string {
  switch (status) {
    case 'DRAFT':
      return 'Bản nháp';
    case 'PENDING_VERIFICATION':
      return 'Chờ xác minh';
    case 'ACTIVE':
      return 'Đang hoạt động';
    case 'REJECTED':
      return 'Bị từ chối';
    case 'SUSPENDED':
      return 'Đang tạm khóa';
    case 'CLOSED':
      return 'Đã đóng';
  }
}

export function labelPackageStatus(status: EffectivePackageStatus): string {
  switch (status) {
    case 'DRAFT':
      return 'Bản nháp';
    case 'OPEN':
      return 'Đang mở';
    case 'PAUSED':
      return 'Tạm dừng';
    case 'CLOSED':
      return 'Đã đóng';
    case 'EXPIRED':
      return 'Hết hạn';
  }
}

export function labelRole(role: SessionRole): string {
  switch (role) {
    case 'LENDER_OWNER':
      return 'Chủ tổ chức';
    case 'LENDER_MANAGER':
      return 'Quản lý tổ chức';
    case 'LENDER_STAFF':
      return 'Chuyên viên';
    case 'PLATFORM_ADMIN':
      return 'Quản trị FinTrust';
    case 'BORROWER':
      return 'Khách hàng cá nhân';
  }
}

export function labelApplicationStatus(status: ApplicationStatus): string {
  switch (status) {
    case 'SUBMITTED':
      return 'Mới gửi';
    case 'ANALYZING':
      return 'Đang phân tích AI';
    case 'WAITING_FINTRUST_ADMIN':
      return 'Chờ FinTrust Admin';
    case 'FINTRUST_APPROVED':
      return 'FinTrust đã duyệt';
    case 'FINTRUST_DECLINED':
      return 'FinTrust từ chối';
    case 'NEEDS_MORE_INFO':
      return 'Cần bổ sung';
    case 'ASSESSING':
      return 'Đang thẩm định';
    case 'DECISION_PENDING':
      return 'Chờ quyết định';
    case 'APPROVED':
      return 'Đã duyệt';
    case 'REJECTED':
      return 'Từ chối';
    case 'CANCELLED':
      return 'Đã hủy';
  }
}

export function labelWorkProgress(progress: WorkProgress): string {
  switch (progress) {
    case 'NEW':
      return 'Mới tiếp nhận';
    case 'IN_PROGRESS':
      return 'Đang xử lý';
    case 'NEEDS_MANAGER':
      return 'Cần quản lý xem';
  }
}

export function labelCheckOutcome(outcome: CheckOutcome): string {
  switch (outcome) {
    case 'PASS':
      return 'Đạt';
    case 'FAIL':
      return 'Chưa đạt';
    case 'UNKNOWN':
      return 'Thiếu / Chưa rõ';
  }
}

export function labelTransactionStatus(status: MockTransactionStatus): string {
  switch (status) {
    case 'PENDING':
      return 'Đang chờ xử lý';
    case 'CONFIRMED':
      return 'Đã xác nhận';
    case 'FAILED':
      return 'Chưa thành công';
  }
}
