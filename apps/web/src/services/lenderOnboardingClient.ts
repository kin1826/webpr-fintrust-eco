import { httpRequestV2 } from './v2AuthClient';
import { readStoredAuthToken } from './v2SessionCache';

export const documentLabels = {
  LICENSE: 'Giấy phép hoạt động',
  REGISTRATION: 'Giấy chứng nhận đăng ký doanh nghiệp',
  REPRESENTATIVE_ID: 'Giấy tờ định danh người đại diện',
  AUTHORIZATION: 'Giấy ủy quyền',
};

export const onboardingLabels: Record<string, string> = {
  EMAIL_UNVERIFIED: 'Chưa xác thực email',
  DRAFT: 'Bản nháp',
  PENDING_VERIFICATION: 'Chờ FinTrust xác minh',
  NEEDS_REVISION: 'Cần bổ sung',
  REJECTED: 'Không được chấp thuận',
  ACTIVE: 'Đã kích hoạt',
  SUSPENDED: 'Tạm khóa',
  CLOSED: 'Đã ngừng hoạt động',
};

export const organizationFields = {
  name: 'Tên tổ chức',
  shortName: 'Tên viết tắt',
  kind: 'Loại tổ chức',
  registrationNumber: 'Mã số doanh nghiệp',
  taxNumber: 'Mã số thuế (nếu áp dụng)',
  supportEmail: 'Email hỗ trợ',
  phone: 'Số điện thoại',
  website: 'Website (tùy chọn)',
  province: 'Tỉnh/thành phố',
  address: 'Địa chỉ trụ sở',
};

export const representativeFields = {
  name: 'Họ và tên',
  title: 'Chức vụ',
  email: 'Email công việc',
  phone: 'Số điện thoại',
  identityNumber: 'CCCD hoặc hộ chiếu',
};

export type DocumentKind = keyof typeof documentLabels;
export type OnboardingDocument = { id: string; kind: DocumentKind; name: string; size: number; mime: string };
export type OnboardingSummary = {
  id: string; name: string; email: string; emailVerified: boolean; status: string; kind?: string;
  submittedAt: string | null; version: number;
};
type Draft = { profile: Record<string, string>; representative: Record<string, string | boolean> };
export type OnboardingDetail = OnboardingSummary & Draft & {
  step: number; decisionNote: string | null; documents: OnboardingDocument[];
  otp: { expiresAt: string; resendAt: string } | null;
  history: Array<{ action: string; actorId: string; reason: string | null; createdAt: string }>;
  versions: Array<{ version: number; snapshot: Draft & { documents: OnboardingDocument[] }; submittedAt: string }>;
};

const owner = '/lender/onboarding';
const admin = '/admin/lender-onboarding';
type RequestOptions = NonNullable<Parameters<typeof httpRequestV2>[1]>;

async function request<T>(path: string, options?: RequestOptions) {
  const { result } = await httpRequestV2<T>(path, { ...options, token: readStoredAuthToken()?.token });
  if (!result.ok) {
    const detail = Object.values(result.error.fieldErrors ?? {}).join(' ');
    throw new Error([result.error.message, detail].filter(Boolean).join(' '));
  }
  return result.data;
}

async function documentRequest(path: string, method: string, file?: File) {
  const token = readStoredAuthToken()?.token;
  try {
    return await fetch('/api/v2' + path, {
      method, body: file, cache: 'no-store', headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
  } catch {
    throw new Error('Không kết nối được FinTrust. Vui lòng thử lại.');
  }
}

export const lenderOnboardingClient = {
  register: (body: { email: string; password: string; confirmPassword: string; acceptedTerms: boolean }) =>
    request<{ otpSent: boolean }>(owner + '/register', { method: 'POST', body }),
  current: () => request<OnboardingDetail>(owner),
  save: (body: Draft & { step: number }) => request<OnboardingDetail>(owner, { method: 'PUT', body }),
  sendOtp: () => request<OnboardingDetail['otp']>(owner + '/otp/send', { method: 'POST' }),
  verify: (code: string) => request(owner + '/otp/verify', { method: 'POST', body: { code } }),
  submit: (version: number, confirmAccuracy: boolean, acceptVerification: boolean) =>
    request<OnboardingDetail>(owner + '/submit', { method: 'POST', body: { version, confirmAccuracy, acceptVerification } }),
  adminList: () => request<OnboardingSummary[]>(admin),
  adminDetail: (id: string) => request<OnboardingDetail>(admin + '/' + id),
  decide: (id: string, action: string, reason: string, version: number) =>
    request<OnboardingSummary>(admin + '/' + id + '/decision', { method: 'POST', body: { action, reason, version } }),
  async saveDocument(kind: DocumentKind, file?: File): Promise<OnboardingDocument[]> {
    const query = file ? '?name=' + encodeURIComponent(file.name) : '';
    const response = await documentRequest(owner + '/documents/' + kind + query, file ? 'PUT' : 'DELETE', file);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error?.message ?? 'Không thể lưu tài liệu.');
    return payload.data;
  },
  async document(id: string, docId: string, asAdmin = false) {
    const response = await documentRequest((asAdmin ? admin : owner) + '/' + id + '/document/' + docId, 'GET');
    if (!response.ok) throw new Error('Không thể tải tài liệu này.');
    return response.blob();
  },
};
