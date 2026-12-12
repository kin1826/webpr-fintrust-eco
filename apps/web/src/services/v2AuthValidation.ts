import type {
  V2OrganizationKind,
  V2RegisterInput,
} from '../types/v2Auth';

export const V2_GMAIL_REGEX = /^[a-z0-9._%+-]+@gmail\.com$/;
export const V2_PASSWORD_MIN_LEN = 12;
export const V2_PASSWORD_MAX_LEN = 128;

export function normalizeGmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateV2Credentials(
  emailRaw: string,
  password: string,
  gmailOnly = true,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const email = normalizeGmail(emailRaw);
  const pattern = gmailOnly ? V2_GMAIL_REGEX : /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
  if (!pattern.test(email)) {
    errors.email = gmailOnly ? 'Vui lòng nhập địa chỉ @gmail.com hợp lệ.' : 'Vui lòng nhập địa chỉ email hợp lệ.';
  }
  if (
    typeof password !== 'string' ||
    password.length < V2_PASSWORD_MIN_LEN ||
    password.length > V2_PASSWORD_MAX_LEN
  ) {
    errors.password = 'Mật khẩu FinTrust cần từ 12 đến 128 ký tự.';
  }
  return errors;
}

export function validateV2LenderRegistrationForm(fields: {
  displayName: string;
  organizationName: string;
  organizationKind: V2OrganizationKind | '';
  email: string;
  password: string;
  confirmPassword: string;
}): Record<string, string> {
  const errors = validateV2Credentials(fields.email, fields.password);
  const displayName = fields.displayName.trim();
  if (displayName.length < 2 || displayName.length > 100) {
    errors.displayName = 'Tên hiển thị phải dài từ 2 đến 100 ký tự.';
  }
  const orgName = fields.organizationName.trim();
  if (orgName.length < 2 || orgName.length > 120) {
    errors.organizationName = 'Tên tổ chức phải dài từ 2 đến 120 ký tự.';
  }
  if (
    fields.organizationKind !== 'BANK' &&
    fields.organizationKind !== 'FINANCE_COMPANY'
  ) {
    errors.organizationKind = 'Vui lòng chọn Ngân hàng hoặc Công ty tài chính.';
  }
  if (
    typeof fields.password === 'string' &&
    fields.password.length >= V2_PASSWORD_MIN_LEN &&
    fields.confirmPassword !== fields.password
  ) {
    errors.confirmPassword = 'Mật khẩu xác nhận chưa khớp.';
  }
  return errors;
}

export function validateV2RegisterPayload(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { _form: 'Dữ liệu đăng ký không hợp lệ.' };
  }
  const raw = input as Partial<V2RegisterInput> & Record<string, unknown>;
  const allowedKeys =
    raw.kind === 'LENDER'
      ? [
          'kind',
          'credentials',
          'displayName',
          'organizationName',
          'organizationKind',
        ]
      : ['kind', 'credentials', 'displayName'];
  if (Object.keys(raw).some((k) => !allowedKeys.includes(k))) {
    return { _form: 'Yêu cầu đăng ký chứa trường không được hỗ trợ.' };
  }
  if (raw.kind !== 'BORROWER' && raw.kind !== 'LENDER') {
    return { kind: 'Không thể tự đăng ký vai trò quản trị hoặc nhân sự nội bộ.' };
  }
  if (
    !raw.credentials ||
    typeof raw.credentials !== 'object' ||
    Array.isArray(raw.credentials) ||
    Object.keys(raw.credentials).some((k) => k !== 'email' && k !== 'password')
  ) {
    return { _form: 'Thông tin đăng nhập chỉ nhận email và password.' };
  }
  const errors = validateV2Credentials(
    typeof raw.credentials.email === 'string' ? raw.credentials.email : '',
    typeof raw.credentials.password === 'string'
      ? raw.credentials.password
      : '',
  );
  const displayName =
    typeof raw.displayName === 'string' ? raw.displayName.trim() : '';
  if (displayName.length < 2 || displayName.length > 100) {
    errors.displayName = 'Tên hiển thị phải dài từ 2 đến 100 ký tự.';
  }
  if (raw.kind === 'LENDER') {
    const lender = raw as Partial<Extract<V2RegisterInput, { kind: 'LENDER' }>>;
    const orgName =
      typeof lender.organizationName === 'string'
        ? lender.organizationName.trim()
        : '';
    if (orgName.length < 2 || orgName.length > 120) {
      errors.organizationName = 'Tên tổ chức phải dài từ 2 đến 120 ký tự.';
    }
    if (
      lender.organizationKind !== 'BANK' &&
      lender.organizationKind !== 'FINANCE_COMPANY'
    ) {
      errors.organizationKind = 'Vui lòng chọn Ngân hàng hoặc Công ty tài chính.';
    }
  }
  return errors;
}
