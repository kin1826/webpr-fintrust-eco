import type { V2Result } from '../types/v2Auth';
import type {
  V2AcceptInvitationInput,
  V2FtsFloorSuggestion,
  V2FtsFloorSuggestionInput,
  V2InvitationCreated,
  V2InviteMemberInput,
  V2ManagedPackageVersion,
  V2MemberPatchInput,
  V2Membership,
  V2OrganizationDetail,
  V2OrganizationBrandProfile,
  V2OrganizationBrandUpdate,
  V2PublicOrganizationBrand,
  V2OrganizationLendingStatus,
  V2OrganizationReviewAction,
  V2PackagePolicy,
  V2PackageComparison,
  V2PackageVersionInput,
  V2PackageVersionStatus,
  V2PublicCatalogQuery,
  V2PublicPackage,
  V2PublishPackageInput,
} from '../types/v2Phase04';
import { normalizeVietnamese } from '../utils/format';
import { v2AuthFixture } from './v2AuthFixture';
import { normalizeGmail, validateV2Credentials } from './v2AuthValidation';

const FIXTURE_P04_STORAGE_KEY = 'fintrust.v2.fixture.phase04.v1';
const FIXTURE_USERS_STORAGE_KEY = 'fintrust.v2.fixture.users.v1';

interface StoredInvitation {
  id: string;
  organizationId: string;
  email: string;
  role: 'LENDER_MANAGER' | 'LENDER_STAFF';
  invitationToken: string;
  expiresAt: string;
  consumedAt: string | null;
}

interface StoredPackageVersion extends V2PackageVersionInput {
  packageVersionId: string;
  resolvedPackageId: string;
  organizationId: string;
  versionNumber: number;
  status: V2PackageVersionStatus;
  publishedAt: string | null;
  policySyncStatus?: 'PENDING' | 'SYNCED' | 'RETRY' | null;
  policy?: V2PackagePolicy | null;
}

interface Phase04FixtureState {
  organizations: V2OrganizationDetail[];
  brandProfiles?: Record<string, V2OrganizationBrandProfile>;
  members: V2Membership[];
  invitations: StoredInvitation[];
  packageVersions: StoredPackageVersion[];
  idempotency: Record<string, unknown>;
}

function defaultState(): Phase04FixtureState {
  return {
    organizations: [
      {
        id: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
        name: 'Hải Đăng Demo',
        kind: 'BANK',
        status: 'ACTIVE',
      },
      {
        id: '9c0c6aeb-23ce-5189-8530-f87d1ea6485f',
        name: 'Mộc Ánh Demo',
        kind: 'FINANCE_COMPANY',
        status: 'ACTIVE',
      },
      {
        id: '722578bd-5203-5279-9b21-726dec7400d8',
        name: 'Vườn Sáng Demo',
        kind: 'FINANCE_COMPANY',
        status: 'DRAFT',
      },
      {
        id: '00925313-11d1-51c6-8223-e03f18289685',
        name: 'Bến Mây Demo',
        kind: 'BANK',
        status: 'PENDING_VERIFICATION',
        submissionSummary: 'Hồ sơ xác minh tổ chức Bến Mây Demo chờ duyệt.',
      },
      {
        id: '36f2b801-29c0-52a4-924d-9a0206d21f92',
        name: 'Đồi Gió Demo',
        kind: 'FINANCE_COMPANY',
        status: 'SUSPENDED',
      },
    ],
    members: [
      {
        id: '5a3ee0d2-2e36-540f-8c83-89460c7f60fa',
        organizationId: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
        userId: '78286032-a7a6-50a7-89e7-641596aa095d',
        role: 'LENDER_OWNER',
        status: 'ACTIVE',
        displayName: 'Hải Đăng Demo Owner',
        email: 'user-hd-owner+demo@gmail.com',
      },
      {
        id: 'bcd1cdfe-5f2e-519f-880c-9bef5130060e',
        organizationId: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
        userId: '5d4d9410-305e-5dcb-90ca-277e7f6f5a7b',
        role: 'LENDER_MANAGER',
        status: 'ACTIVE',
        displayName: 'Hải Đăng Demo Manager',
        email: 'user-hd-manager+demo@gmail.com',
      },
      {
        id: '30207c86-9e6c-53b4-a8e5-134209517589',
        organizationId: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
        userId: 'ea8afba7-d672-58ff-b84a-f29cb96f3c51',
        role: 'LENDER_STAFF',
        status: 'ACTIVE',
        displayName: 'Hải Đăng Demo Staff',
        email: 'user-hd-staff+demo@gmail.com',
      },
      {
        id: '72ca61ed-7a11-56bf-9330-0521f4321988',
        organizationId: '9c0c6aeb-23ce-5189-8530-f87d1ea6485f',
        userId: '58fffec9-f288-590d-ac06-512b4ae8caba',
        role: 'LENDER_OWNER',
        status: 'ACTIVE',
        displayName: 'Mộc Ánh Demo Owner',
        email: 'user-ma-owner+demo@gmail.com',
      },
      {
        id: '7612cb85-0dc2-516c-9c33-256beca1f879',
        organizationId: '722578bd-5203-5279-9b21-726dec7400d8',
        userId: '58b80eed-9a19-5a31-9267-573d452e5f93',
        role: 'LENDER_OWNER',
        status: 'ACTIVE',
        displayName: 'Vườn Sáng Demo Owner',
        email: 'user-vs-owner+demo@gmail.com',
      },
      {
        id: 'ab4db796-a914-51a2-8deb-b5490aca18eb',
        organizationId: '00925313-11d1-51c6-8223-e03f18289685',
        userId: 'cedf8bfa-4ff2-5402-bd40-73be2b5518cc',
        role: 'LENDER_OWNER',
        status: 'ACTIVE',
        displayName: 'Bến Mây Demo Owner',
        email: 'user-bm-owner+demo@gmail.com',
      },
    ],
    invitations: [],
    packageVersions: [
      {
        packageVersionId: '8ff64106-220d-5552-a3fe-007319c0edda',
        resolvedPackageId: '338324da-1140-5df7-90bb-cd6813217676',
        packageId: '338324da-1140-5df7-90bb-cd6813217676',
        organizationId: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
        name: 'Gói vay Hải Đăng Tiêu Dùng',
        minAmountVnd: 10_000_000,
        maxAmountVnd: 100_000_000,
        minTermMonths: 6,
        maxTermMonths: 24,
        annualInterestPct: 12,
        repaymentMethod: 'EQUAL_PRINCIPAL',
        versionNumber: 1,
        status: 'PUBLISHED',
        publishedAt: '2026-12-04T09:00:00Z',
      },
      {
        packageVersionId: '2463f3b9-cdc9-58a3-96cb-af1a3f8ad4cc',
        resolvedPackageId: '0bc3a5d1-f9f9-5abf-add7-0880ed97bc25',
        packageId: '0bc3a5d1-f9f9-5abf-add7-0880ed97bc25',
        organizationId: '9c0c6aeb-23ce-5189-8530-f87d1ea6485f',
        name: 'Gói vay Mộc Ánh Linh Hoạt',
        minAmountVnd: 15_000_000,
        maxAmountVnd: 120_000_000,
        minTermMonths: 6,
        maxTermMonths: 36,
        annualInterestPct: 13.5,
        repaymentMethod: 'AMORTIZED_FIXED',
        versionNumber: 1,
        status: 'PUBLISHED',
        publishedAt: '2026-12-04T09:00:00Z',
      },
      {
        packageVersionId: '02bf3723-a1fb-5d63-a941-f60bf8943fa3',
        resolvedPackageId: '1a12f288-2f20-5abc-a1b7-21481fedcbe4',
        packageId: '1a12f288-2f20-5abc-a1b7-21481fedcbe4',
        organizationId: '36f2b801-29c0-52a4-924d-9a0206d21f92',
        name: 'Gói nháp Đồi Gió (không công khai)',
        minAmountVnd: 10_000_000,
        maxAmountVnd: 80_000_000,
        minTermMonths: 6,
        maxTermMonths: 24,
        annualInterestPct: 11,
        repaymentMethod: 'EQUAL_PRINCIPAL',
        versionNumber: 1,
        status: 'DRAFT',
        publishedAt: null,
      },
    ],
    idempotency: {},
  };
}

function ss(): Storage | null {
  try {
    return typeof globalThis.sessionStorage !== 'undefined'
      ? globalThis.sessionStorage
      : null;
  } catch {
    return null;
  }
}

function loadState(): Phase04FixtureState {
  const storage = ss();
  if (!storage) return defaultState();
  const raw = storage.getItem(FIXTURE_P04_STORAGE_KEY);
  if (!raw) {
    const initial = defaultState();
    storage.setItem(FIXTURE_P04_STORAGE_KEY, JSON.stringify(initial));
    return initial;
  }
  try {
    return JSON.parse(raw) as Phase04FixtureState;
  } catch {
    return defaultState();
  }
}

function saveState(state: Phase04FixtureState): void {
  const storage = ss();
  if (!storage) return;
  try {
    storage.setItem(FIXTURE_P04_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage error
  }
}

function makeId(prefix: string): string {
  const rand =
    globalThis.crypto?.randomUUID?.().slice(0, 8) ??
    Math.random().toString(16).slice(2, 10);
  return `${prefix}-${rand}`;
}

async function digestSecret(value: string): Promise<string> {
  try {
    if (globalThis.crypto?.subtle) {
      const encoded = new TextEncoder().encode(`fintrust-v2-fixture:${value}`);
      const buf = await globalThis.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fall back below
  }
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv-${(h >>> 0).toString(16)}-${value.length}`;
}

async function requireActiveSession() {
  const sessRes = await v2AuthFixture.getSession();
  if (!sessRes.ok) return sessRes;
  if (!sessRes.data) {
    return {
      ok: false as const,
      error: { code: 'UNAUTHENTICATED' as const, message: 'Thiếu phiên đăng nhập.' },
    };
  }
  const state = loadState();
  // Ensure revoked fixture members are blocked immediately
  if (sessRes.data.organizationId) {
    const member = state.members.find(
      (m) =>
        m.userId === sessRes.data!.userId &&
        m.organizationId === sessRes.data!.organizationId,
    );
    if (member && member.status !== 'ACTIVE') {
      return {
        ok: false as const,
        error: {
          code: 'FORBIDDEN' as const,
          message: 'Tài khoản thành viên đã bị thu hồi quyền truy cập.',
        },
      };
    }
  }
  return { ok: true as const, data: sessRes.data };
}

export function filterAndSortPublicPackages(
  items: V2PublicPackage[],
  query?: V2PublicCatalogQuery,
): V2PublicPackage[] {
  let list = [...items];
  if (query?.q?.trim()) {
    const needle = normalizeVietnamese(query.q);
    list = list.filter(
      (pkg) =>
        normalizeVietnamese(pkg.name).includes(needle) ||
        normalizeVietnamese(pkg.organizationName ?? '').includes(needle) ||
        normalizeVietnamese(pkg.id).includes(needle),
    );
  }
  if (query?.amountVnd && query.amountVnd > 0) {
    list = list.filter(
      (pkg) =>
        query.amountVnd! >= pkg.minAmountVnd &&
        query.amountVnd! <= pkg.maxAmountVnd,
    );
  }
  if (query?.termMonths && query.termMonths > 0) {
    list = list.filter(
      (pkg) =>
        query.termMonths! >= pkg.minTermMonths &&
        query.termMonths! <= pkg.maxTermMonths,
    );
  }
  if (
    query?.maxAnnualInterestPct !== undefined &&
    query.maxAnnualInterestPct >= 0
  ) {
    list = list.filter(
      (pkg) => pkg.annualInterestPct <= query.maxAnnualInterestPct!,
    );
  }
  if (query?.repaymentMethod) {
    list = list.filter((pkg) => pkg.repaymentMethod === query.repaymentMethod);
  }
  if (query?.organizationId) {
    list = list.filter((pkg) => pkg.organizationId === query.organizationId);
  }

  switch (query?.sort) {
    case 'AMOUNT_DESC':
      list.sort((a, b) => b.maxAmountVnd - a.maxAmountVnd);
      break;
    case 'NAME_ASC':
      list.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
      break;
    case 'RATE_ASC':
    default:
      list.sort((a, b) => a.annualInterestPct - b.annualInterestPct);
      break;
  }
  return list;
}

function buildFloorSuggestionFingerprint(input: {
  name: string;
  productType?: string | null;
  minAmountVnd: number;
  maxAmountVnd: number;
  minTermMonths: number;
  maxTermMonths: number;
  annualInterestPct: number;
  repaymentMethod: string;
  conditions?: string | null;
  expectations?: string | null;
}): string {
  const canonicalPayload: Record<string, unknown> = {
    name: input.name.trim(),
    productType: input.productType?.trim() || null,
    minAmountVnd: Math.round(input.minAmountVnd),
    maxAmountVnd: Math.round(input.maxAmountVnd),
    minTermMonths: Math.round(input.minTermMonths),
    maxTermMonths: Math.round(input.maxTermMonths),
    annualInterestPct: Number(input.annualInterestPct),
    repaymentMethod: input.repaymentMethod,
    conditions: input.conditions?.trim() || null,
  };
  if (input.expectations?.trim()) {
    canonicalPayload.expectations = input.expectations.trim();
  }
  const canonical = JSON.stringify(canonicalPayload);
  let hash = 2166136261;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fixture-floor-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function toPublicPackage(
  v: StoredPackageVersion,
  orgs: V2OrganizationDetail[],
): V2PublicPackage {
  const org = orgs.find((o) => o.id === v.organizationId);
  return {
    id: v.resolvedPackageId,
    organizationId: v.organizationId,
    packageVersionId: v.packageVersionId,
    name: v.name,
    productType: v.productType ?? null,
    minAmountVnd: v.minAmountVnd,
    maxAmountVnd: v.maxAmountVnd,
    minTermMonths: v.minTermMonths,
    maxTermMonths: v.maxTermMonths,
    annualInterestPct: v.annualInterestPct,
    repaymentMethod: v.repaymentMethod,
    conditions: v.conditions ?? null,
    minFts: v.minFts ?? null,
    organizationName: org?.name,
  };
}

function emptyBrand(org: V2OrganizationDetail): V2OrganizationBrandProfile {
  return {
    id: org.id, name: org.name, kind: org.kind, version: 0,
    shortDescription: '', detailedDescription: '', website: '', publicContact: '',
    avatarUrl: null, coverUrl: null,
  };
}

export const v2Phase04Fixture = {
  async getBrandProfile(): Promise<V2Result<V2OrganizationBrandProfile>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (!['LENDER_OWNER', 'LENDER_MANAGER'].includes(auth.data.role)) {
      return { ok: false, error: { code: 'FORBIDDEN', message: 'Tài khoản không có quyền quản lý hồ sơ thương hiệu.' } };
    }
    const org = await v2Phase04Fixture.getLenderOrganization();
    if (!org.ok) return org;
    return { ok: true, data: loadState().brandProfiles?.[org.data.id] ?? emptyBrand(org.data) };
  },

  async updateBrandProfile(input: V2OrganizationBrandUpdate): Promise<V2Result<V2OrganizationBrandProfile>> {
    const current = await v2Phase04Fixture.getBrandProfile();
    if (!current.ok) return current;
    if (input.version !== current.data.version) {
      return { ok: false, error: { code: 'CONFLICT', message: 'Hồ sơ đã thay đổi. Hãy tải lại trước khi lưu.' } };
    }
    const { version, avatar, cover, ...fields } = input;
    const next = {
      ...current.data, ...fields, version: version + 1,
      avatarUrl: avatar === undefined ? current.data.avatarUrl : avatar,
      coverUrl: cover === undefined ? current.data.coverUrl : cover,
    };
    const state = loadState();
    state.brandProfiles = { ...state.brandProfiles, [next.id]: next };
    try {
      const storage = ss();
      if (!storage) throw new Error();
      storage.setItem(FIXTURE_P04_STORAGE_KEY, JSON.stringify(state));
    } catch {
      return { ok: false, error: { code: 'TEMPORARILY_UNAVAILABLE', message: 'Bản xem thử cục bộ không thể lưu. Hãy thử dùng ảnh nhỏ hơn.' } };
    }
    return { ok: true, data: next };
  },

  async listOrganizationBrands(): Promise<V2Result<V2PublicOrganizationBrand[]>> {
    const state = loadState();
    const data = state.organizations.filter(org => org.status === 'ACTIVE').map(org => {
      const { version: _version, ...brand } = state.brandProfiles?.[org.id] ?? emptyBrand(org);
      return brand;
    });
    return { ok: true, data };
  },

  async getOrganizationBrand(id: string): Promise<V2Result<V2PublicOrganizationBrand>> {
    const result = await v2Phase04Fixture.listOrganizationBrands();
    const data = result.ok && result.data.find(brand => brand.id === id);
    if (data) return { ok: true, data };
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ thương hiệu.' } };
  },
  async getLenderOrganization(): Promise<V2Result<V2OrganizationDetail>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (!auth.data.organizationId) {
      return {
        ok: false,
        error: { code: 'FORBIDDEN', message: 'Không thuộc tổ chức cho vay.' },
      };
    }
    const state = loadState();
    let org = state.organizations.find((o) => o.id === auth.data.organizationId);
    if (!org) {
      // Newly registered fixture org
      org = {
        id: auth.data.organizationId,
        name: `Tổ chức ${auth.data.displayName}`,
        status: 'DRAFT',
      };
      state.organizations.push(org);
      saveState(state);
    }
    return { ok: true, data: { ...org } };
  },

  async submitLenderOrganization(
    summary: string,
  ): Promise<V2Result<V2OrganizationDetail>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'LENDER_OWNER' || !auth.data.organizationId) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Chủ tổ chức mới được gửi hồ sơ xác minh.',
        },
      };
    }
    const trimmed = summary.trim();
    if (!trimmed || trimmed.length > 1000) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION',
          message: 'Nội dung gửi xác minh cần từ 1 đến 1000 ký tự.',
        },
      };
    }
    const state = loadState();
    let org = state.organizations.find((o) => o.id === auth.data.organizationId);
    if (!org) {
      org = {
        id: auth.data.organizationId,
        name: `Tổ chức ${auth.data.displayName}`,
        status: 'DRAFT',
      };
      state.organizations.push(org);
    }
    if (org.status !== 'DRAFT') {
      return {
        ok: false,
        error: {
          code: 'INVALID_STATE',
          message: 'Chỉ tổ chức ở trạng thái DRAFT mới được gửi xác minh.',
        },
      };
    }
    org.status = 'PENDING_VERIFICATION';
    org.submissionSummary = trimmed;
    saveState(state);
    return { ok: true, data: { ...org } };
  },

  async listAdminOrganizations(): Promise<V2Result<V2OrganizationDetail[]>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'PLATFORM_ADMIN') {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Quản trị nền tảng được xem danh sách tổ chức.',
        },
      };
    }
    const state = loadState();
    return { ok: true, data: state.organizations.map((o) => ({ ...o })) };
  },

  async decideOrganization(
    organizationId: string,
    action: V2OrganizationReviewAction,
    reason: string,
    idempotencyKey: string,
  ): Promise<V2Result<V2OrganizationDetail>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'PLATFORM_ADMIN') {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Quản trị nền tảng được quyết định trạng thái tổ chức.',
        },
      };
    }
    if (!reason.trim()) {
      return {
        ok: false,
        error: { code: 'VALIDATION', message: 'Cần nhập lý do quyết định.' },
      };
    }
    const state = loadState();
    const idemKey = `org-decision:${organizationId}:${idempotencyKey}`;
    if (state.idempotency[idemKey]) {
      return { ok: true, data: state.idempotency[idemKey] as V2OrganizationDetail };
    }
    const org = state.organizations.find((o) => o.id === organizationId);
    if (!org) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Không tìm thấy tổ chức.' },
      };
    }
    const nextStatusMap: Record<V2OrganizationReviewAction, V2OrganizationDetail['status']> = {
      APPROVE: 'ACTIVE',
      DECLINE: 'REJECTED',
      SUSPEND: 'SUSPENDED',
      REACTIVATE: 'ACTIVE',
    };
    org.status = nextStatusMap[action];
    state.idempotency[idemKey] = { ...org };
    saveState(state);
    return { ok: true, data: { ...org } };
  },

  async updateOrganizationLendingStatus(
    organizationId: string,
    lendingStatus: V2OrganizationLendingStatus,
    reason: string,
    idempotencyKey: string,
  ): Promise<V2Result<V2OrganizationDetail>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'PLATFORM_ADMIN') {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Quản trị nền tảng được thay đổi trạng thái nhận hồ sơ vay.',
        },
      };
    }
    if (!reason.trim()) {
      return {
        ok: false,
        error: { code: 'VALIDATION', message: 'Cần nhập lý do thay đổi trạng thái nhận hồ sơ.' },
      };
    }
    const state = loadState();
    const idemKey = `org-lending:${organizationId}:${idempotencyKey}`;
    if (state.idempotency[idemKey]) {
      return { ok: true, data: state.idempotency[idemKey] as V2OrganizationDetail };
    }
    const org = state.organizations.find((o) => o.id === organizationId);
    if (!org) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Không tìm thấy tổ chức.' },
      };
    }
    // Hải Đăng Demo has open applications/loans in fixture -> cannot STOP directly
    if (
      lendingStatus === 'STOPPED' &&
      organizationId === '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6'
    ) {
      return {
        ok: false,
        error: {
          code: 'ORGANIZATION_OBLIGATIONS_OPEN',
          message:
            'Tổ chức đang có hồ sơ đang xử lý hoặc khoản vay chưa tất toán nên chưa thể ngừng hoàn toàn. Vui lòng Tạm dừng nhận hồ sơ mới trước.',
        },
      };
    }
    org.lendingStatus = lendingStatus;
    state.idempotency[idemKey] = { ...org };
    saveState(state);
    return { ok: true, data: { ...org } };
  },

  async listMembers(): Promise<V2Result<V2Membership[]>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (
      (auth.data.role !== 'LENDER_OWNER' &&
        auth.data.role !== 'LENDER_MANAGER') ||
      !auth.data.organizationId
    ) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Chủ tổ chức và Quản lý được xem danh sách nhân sự.',
        },
      };
    }
    const state = loadState();
    const members = state.members.filter(
      (m) => m.organizationId === auth.data.organizationId,
    );
    return { ok: true, data: members.map((m) => ({ ...m })) };
  },

  async inviteMember(
    input: V2InviteMemberInput,
    idempotencyKey: string,
  ): Promise<V2Result<V2InvitationCreated>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'LENDER_OWNER' || !auth.data.organizationId) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Chủ tổ chức mới có quyền mời Quản lý hoặc Nhân viên.',
        },
      };
    }
    const state = loadState();
    const org = state.organizations.find((o) => o.id === auth.data.organizationId);
    if (!org || org.status !== 'ACTIVE') {
      return {
        ok: false,
        error: {
          code: 'PRECONDITION_FAILED',
          message: 'Tổ chức cần ở trạng thái ACTIVE trước khi mời nhân sự.',
        },
      };
    }
    const email = normalizeGmail(input.email);
    if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(email)) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION',
          message: 'Chỉ hỗ trợ địa chỉ @gmail.com hợp lệ.',
          fieldErrors: { email: 'Nhập địa chỉ @gmail.com hợp lệ.' },
        },
      };
    }
    const idemKey = `invite:${auth.data.organizationId}:${idempotencyKey}`;
    if (state.idempotency[idemKey]) {
      return { ok: true, data: state.idempotency[idemKey] as V2InvitationCreated };
    }
    const invitation: StoredInvitation = {
      id: makeId('inv-fx'),
      organizationId: auth.data.organizationId,
      email,
      role: input.role,
      invitationToken: makeId('invtok'),
      expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
      consumedAt: null,
    };
    state.invitations.unshift(invitation);
    const response: V2InvitationCreated = {
      id: invitation.id,
      expiresAt: invitation.expiresAt,
      invitationToken: invitation.invitationToken,
    };
    state.idempotency[idemKey] = response;
    saveState(state);
    return { ok: true, data: response };
  },

  async acceptInvitation(
    input: V2AcceptInvitationInput,
    idempotencyKey: string,
  ): Promise<V2Result<V2Membership>> {
    const email = normalizeGmail(input.credentials?.email ?? '');
    const credErrors = validateV2Credentials(email, input.credentials?.password ?? '');
    if (!input.invitationToken?.trim()) {
      credErrors.invitationToken = 'Mã lời mời là bắt buộc.';
    }
    if (!input.displayName?.trim() || input.displayName.trim().length < 2) {
      credErrors.displayName = 'Tên hiển thị phải dài từ 2 đến 100 ký tự.';
    }
    if (Object.keys(credErrors).length > 0) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION',
          message: 'Thông tin nhận lời mời chưa hợp lệ.',
          fieldErrors: credErrors,
        },
      };
    }

    const state = loadState();
    const idemKey = `accept-inv:${idempotencyKey}`;
    if (state.idempotency[idemKey]) {
      return { ok: true, data: state.idempotency[idemKey] as V2Membership };
    }
    const inv = state.invitations.find(
      (i) => i.invitationToken === input.invitationToken.trim(),
    );
    if (!inv || inv.consumedAt || Date.parse(inv.expiresAt) <= Date.now()) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Lời mời không tồn tại, đã được sử dụng hoặc đã hết hạn.',
        },
      };
    }
    if (inv.email !== email) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Địa chỉ Gmail không khớp với lời mời được cấp.',
          fieldErrors: { email: 'Gmail phải trùng đúng email nhận lời mời.' },
        },
      };
    }

    const userId = makeId('user-inv');
    const membership: V2Membership = {
      id: makeId('mem-fx'),
      organizationId: inv.organizationId,
      userId,
      role: inv.role,
      status: 'ACTIVE',
      displayName: input.displayName.trim(),
      email,
    };
    inv.consumedAt = new Date().toISOString();
    state.members.push(membership);
    state.idempotency[idemKey] = membership;
    saveState(state);

    // Register into fixture auth store so the invited member can immediately log in!
    const storage = ss();
    if (storage) {
      const rawUsers = storage.getItem(FIXTURE_USERS_STORAGE_KEY);
      const users = rawUsers ? (JSON.parse(rawUsers) as Array<Record<string, unknown>>) : [];
      const passwordDigest = await digestSecret(`${email}:${input.credentials.password}`);
      const org = state.organizations.find((o) => o.id === inv.organizationId) ?? null;
      users.push({
        userId,
        email,
        passwordDigest,
        session: {
          userId,
          displayName: input.displayName.trim(),
          role: inv.role,
          organizationId: inv.organizationId,
          emailVerified: false,
        },
        organization: org ? { id: org.id, name: org.name, status: org.status } : null,
      });
      storage.setItem(FIXTURE_USERS_STORAGE_KEY, JSON.stringify(users));
    }

    return { ok: true, data: { ...membership } };
  },

  async updateMember(
    memberId: string,
    patch: V2MemberPatchInput,
    idempotencyKey: string,
  ): Promise<V2Result<V2Membership>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'LENDER_OWNER' || !auth.data.organizationId) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Chủ tổ chức mới được đổi vai trò hoặc thu hồi thành viên.',
        },
      };
    }
    const state = loadState();
    const idemKey = `member-patch:${memberId}:${idempotencyKey}`;
    if (state.idempotency[idemKey]) {
      return { ok: true, data: state.idempotency[idemKey] as V2Membership };
    }
    const member = state.members.find(
      (m) => m.id === memberId && m.organizationId === auth.data.organizationId,
    );
    if (!member) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Không tìm thấy thành viên trong tổ chức hiện tại.',
        },
      };
    }
    if (member.role === 'LENDER_OWNER') {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Không thể thu hồi hoặc thay đổi vai trò Chủ tổ chức.',
        },
      };
    }
    if ('role' in patch) {
      member.role = patch.role;
    } else {
      member.status = 'REVOKED';
    }
    state.idempotency[idemKey] = { ...member };
    saveState(state);
    return { ok: true, data: { ...member } };
  },

  async suggestFtsFloor(
    input: V2FtsFloorSuggestionInput,
  ): Promise<V2Result<V2FtsFloorSuggestion>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (
      (auth.data.role !== 'LENDER_OWNER' &&
        auth.data.role !== 'LENDER_MANAGER') ||
      !auth.data.organizationId
    ) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Chủ tổ chức hoặc Quản lý được lấy gợi ý điểm sàn.',
        },
      };
    }
    const state = loadState();
    const org = state.organizations.find((o) => o.id === auth.data.organizationId);
    if (!org || org.status !== 'ACTIVE') {
      return {
        ok: false,
        error: {
          code: 'PRECONDITION_FAILED',
          message: 'Tổ chức cần được duyệt ACTIVE trước khi dùng gợi ý điểm sàn.',
        },
      };
    }
    if (
      !input.name.trim() ||
      input.minAmountVnd <= 0 ||
      input.maxAmountVnd < input.minAmountVnd ||
      input.minTermMonths <= 0 ||
      input.maxTermMonths < input.minTermMonths ||
      input.annualInterestPct < 0 ||
      input.annualInterestPct > 100
    ) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION',
          message: 'Thông số gói vay chưa hợp lệ để gợi ý điểm sàn.',
        },
      };
    }
    let score = 50;
    if (input.maxAmountVnd >= 200_000_000) score += 15;
    else if (input.maxAmountVnd >= 100_000_000) score += 8;
    if (input.maxTermMonths >= 36) score += 5;
    if (input.annualInterestPct <= 10) score += 7;
    else if (input.annualInterestPct >= 18) score -= 5;
    if (input.expectations?.trim()) {
      const exp = normalizeVietnamese(input.expectations);
      if (exp.includes('an toan') || exp.includes('chat') || exp.includes('rui ro thap')) {
        score += 8;
      } else if (exp.includes('thu nhap') || exp.includes('tra dung han') || exp.includes('on dinh')) {
        score += 5;
      }
    }
    const suggestedMinFts = Math.max(0, Math.min(100, Math.round(score)));
    return {
      ok: true,
      data: {
        suggestedMinFts,
        reason: input.expectations?.trim()
          ? 'Gợi ý mô phỏng kết hợp hạn mức, kỳ hạn, lãi suất và kỳ vọng khẩu vị rủi ro của tổ chức.'
          : 'Gợi ý mô phỏng dựa trên hạn mức tối đa, kỳ hạn tối đa và lãi suất của gói.',
        source: 'DEMO_FALLBACK',
        suggestionFingerprint: buildFloorSuggestionFingerprint(input),
      },
    };
  },

  async listPackageVersions(): Promise<V2Result<V2ManagedPackageVersion[]>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (
      (auth.data.role !== 'LENDER_OWNER' &&
        auth.data.role !== 'LENDER_MANAGER') ||
      !auth.data.organizationId
    ) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Chủ tổ chức và Quản lý được xem danh sách phiên bản gói vay.',
        },
      };
    }
    const state = loadState();
    const org = state.organizations.find((o) => o.id === auth.data.organizationId);
    const orgName = org?.name ?? auth.data.organizationId;
    const versions: V2ManagedPackageVersion[] = state.packageVersions
      .filter((v) => v.organizationId === auth.data.organizationId)
      .map((v) => ({
        id: v.resolvedPackageId,
        organizationId: v.organizationId,
        organizationName: orgName,
        packageVersionId: v.packageVersionId,
        name: v.name,
        productType: v.productType ?? null,
        minAmountVnd: v.minAmountVnd,
        maxAmountVnd: v.maxAmountVnd,
        minTermMonths: v.minTermMonths,
        maxTermMonths: v.maxTermMonths,
        annualInterestPct: v.annualInterestPct,
        repaymentMethod: v.repaymentMethod,
        conditions: v.conditions ?? null,
        expectations: v.expectations ?? null,
        minFts: v.minFts ?? null,
        disbursementMode: v.disbursementMode ?? 'MANUAL',
        rules: v.rules,
        policySyncStatus: v.policySyncStatus ?? (v.status === 'PUBLISHED' ? 'SYNCED' : null),
        policy: v.policy ?? null,
        versionNumber: v.versionNumber,
        status: v.status,
      }));
    return { ok: true, data: versions };
  },

  async createPackageVersion(
    input: V2PackageVersionInput,
    idempotencyKey: string,
  ): Promise<V2Result<V2ManagedPackageVersion>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (
      (auth.data.role !== 'LENDER_OWNER' &&
        auth.data.role !== 'LENDER_MANAGER') ||
      !auth.data.organizationId
    ) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Chủ tổ chức hoặc Quản lý được tạo phiên bản gói vay.',
        },
      };
    }
    const state = loadState();
    const org = state.organizations.find((o) => o.id === auth.data.organizationId);
    if (!org || org.status !== 'ACTIVE') {
      return {
        ok: false,
        error: {
          code: 'PRECONDITION_FAILED',
          message: 'Tổ chức cần được duyệt ACTIVE trước khi tạo gói vay.',
        },
      };
    }
    if (
      !input.name.trim() ||
      input.minAmountVnd <= 0 ||
      input.maxAmountVnd < input.minAmountVnd ||
      input.minTermMonths <= 0 ||
      input.maxTermMonths < input.minTermMonths ||
      input.annualInterestPct < 0
    ) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION',
          message: 'Thông số gói vay chưa hợp lệ (kiểm tra hạn mức, kỳ hạn và lãi suất %/năm).',
        },
      };
    }
    if (input.minFts !== undefined && input.minFts !== null) {
      if (
        !Number.isInteger(input.minFts) ||
        input.minFts < 0 ||
        input.minFts > 100
      ) {
        return {
          ok: false,
          error: {
            code: 'VALIDATION',
            message: 'Điểm sàn FTS phải là số nguyên từ 0 đến 100.',
          },
        };
      }
      if (!input.floorConfirmed) {
        return {
          ok: false,
          error: {
            code: 'VALIDATION',
            message: 'Cần xác nhận điểm sàn FTS trước khi lưu phiên bản gói vay.',
          },
        };
      }
      if (input.suggestionFingerprint?.trim()) {
        const expected = buildFloorSuggestionFingerprint(input);
        if (input.suggestionFingerprint.trim() !== expected) {
          return {
            ok: false,
            error: {
              code: 'FTS_SUGGESTION_STALE',
              message:
                'Gợi ý điểm sàn đã cũ do thông số gói vay thay đổi. Vui lòng lấy gợi ý mới hoặc xác nhận ngưỡng nhập tay.',
            },
          };
        }
      }
    }
    const idemKey = `pkg-draft:${auth.data.organizationId}:${idempotencyKey}`;
    if (state.idempotency[idemKey]) {
      return {
        ok: true,
        data: state.idempotency[idemKey] as V2ManagedPackageVersion,
      };
    }
    if (input.packageId) {
      const existing = state.packageVersions.find(
        (v) => v.resolvedPackageId === input.packageId,
      );
      if (!existing || existing.organizationId !== auth.data.organizationId) {
        return {
          ok: false,
          error: {
            code: 'NOT_FOUND',
            message: 'Không tìm thấy gói vay thuộc tổ chức hiện tại.',
          },
        };
      }
    }
    const resolvedPackageId = input.packageId || makeId('pkg-v2');
    const packageVersionId = makeId('pkgver-v2');
    const maxVersion = state.packageVersions
      .filter((v) => v.resolvedPackageId === resolvedPackageId)
      .reduce((acc, v) => Math.max(acc, v.versionNumber), 0);
    const versionNumber = maxVersion + 1;
    const record: StoredPackageVersion = {
      ...input,
      name: input.name.trim(),
      productType: input.productType?.trim() || null,
      conditions: input.conditions?.trim() || null,
      expectations: input.expectations?.trim() || null,
      minFts: input.minFts ?? null,
      disbursementMode: input.disbursementMode ?? 'MANUAL',
      rules: input.rules,
      packageId: input.packageId,
      resolvedPackageId,
      packageVersionId,
      organizationId: auth.data.organizationId,
      versionNumber,
      status: 'DRAFT',
      publishedAt: null,
      policySyncStatus: null,
      policy: null,
    };
    state.packageVersions.unshift(record);
    const draft: V2ManagedPackageVersion = {
      id: resolvedPackageId,
      organizationId: record.organizationId,
      organizationName: org.name,
      packageVersionId,
      name: record.name,
      productType: record.productType ?? null,
      minAmountVnd: record.minAmountVnd,
      maxAmountVnd: record.maxAmountVnd,
      minTermMonths: record.minTermMonths,
      maxTermMonths: record.maxTermMonths,
      annualInterestPct: record.annualInterestPct,
      repaymentMethod: record.repaymentMethod,
      conditions: record.conditions ?? null,
      expectations: record.expectations ?? null,
      minFts: record.minFts ?? null,
      disbursementMode: record.disbursementMode ?? 'MANUAL',
      rules: record.rules,
      policySyncStatus: null,
      policy: null,
      versionNumber,
      status: 'DRAFT',
    };
    state.idempotency[idemKey] = draft;
    saveState(state);
    return { ok: true, data: draft };
  },

  async updatePackageVersion(
    packageVersionId: string,
    input: V2PackageVersionInput,
    idempotencyKey: string,
  ): Promise<V2Result<V2ManagedPackageVersion>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (
      (auth.data.role !== 'LENDER_OWNER' &&
        auth.data.role !== 'LENDER_MANAGER') ||
      !auth.data.organizationId
    ) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Chủ tổ chức hoặc Quản lý được cập nhật bản nháp gói vay.',
        },
      };
    }
    const state = loadState();
    const org = state.organizations.find((o) => o.id === auth.data.organizationId);
    if (!org || org.status !== 'ACTIVE') {
      return {
        ok: false,
        error: {
          code: 'PRECONDITION_FAILED',
          message: 'Tổ chức cần được duyệt ACTIVE trước khi cập nhật gói vay.',
        },
      };
    }
    const idemKey = `pkg-patch:${packageVersionId}:${idempotencyKey}`;
    if (state.idempotency[idemKey]) {
      return { ok: true, data: state.idempotency[idemKey] as V2ManagedPackageVersion };
    }
    const existing = state.packageVersions.find(
      (v) =>
        v.packageVersionId === packageVersionId &&
        v.organizationId === auth.data.organizationId,
    );
    if (!existing) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Không tìm thấy bản nháp gói vay.' },
      };
    }
    if (existing.status !== 'DRAFT') {
      return {
        ok: false,
        error: {
          code: 'INVALID_STATE',
          message: 'Chỉ có thể chỉnh sửa phiên bản đang ở trạng thái DRAFT.',
        },
      };
    }
    if (input.minFts !== undefined && input.minFts !== null) {
      if (!input.floorConfirmed) {
        return {
          ok: false,
          error: {
            code: 'VALIDATION',
            message: 'Cần xác nhận điểm sàn FTS trước khi lưu bản nháp.',
          },
        };
      }
      if (input.suggestionFingerprint?.trim()) {
        const expected = buildFloorSuggestionFingerprint(input);
        if (input.suggestionFingerprint.trim() !== expected) {
          return {
            ok: false,
            error: {
              code: 'FTS_SUGGESTION_STALE',
              message:
                'Gợi ý điểm sàn đã cũ do thông số hoặc kỳ vọng thay đổi. Vui lòng lấy gợi ý mới hoặc xác nhận ngưỡng nhập tay.',
            },
          };
        }
      }
    }
    existing.name = input.name.trim();
    existing.productType = input.productType?.trim() || null;
    existing.minAmountVnd = input.minAmountVnd;
    existing.maxAmountVnd = input.maxAmountVnd;
    existing.minTermMonths = input.minTermMonths;
    existing.maxTermMonths = input.maxTermMonths;
    existing.annualInterestPct = input.annualInterestPct;
    existing.repaymentMethod = input.repaymentMethod;
    existing.conditions = input.conditions?.trim() || null;
    existing.expectations = input.expectations?.trim() || null;
    existing.minFts = input.minFts ?? null;
    existing.floorConfirmed = input.floorConfirmed;
    existing.suggestionFingerprint = input.suggestionFingerprint;
    existing.disbursementMode = input.disbursementMode ?? 'MANUAL';
    existing.rules = input.rules;

    const updated: V2ManagedPackageVersion = {
      id: existing.resolvedPackageId,
      organizationId: existing.organizationId,
      organizationName: org.name,
      packageVersionId: existing.packageVersionId,
      name: existing.name,
      productType: existing.productType ?? null,
      minAmountVnd: existing.minAmountVnd,
      maxAmountVnd: existing.maxAmountVnd,
      minTermMonths: existing.minTermMonths,
      maxTermMonths: existing.maxTermMonths,
      annualInterestPct: existing.annualInterestPct,
      repaymentMethod: existing.repaymentMethod,
      conditions: existing.conditions ?? null,
      expectations: existing.expectations ?? null,
      minFts: existing.minFts ?? null,
      disbursementMode: existing.disbursementMode ?? 'MANUAL',
      rules: existing.rules,
      policySyncStatus: existing.policySyncStatus ?? null,
      policy: existing.policy ?? null,
      versionNumber: existing.versionNumber,
      status: existing.status,
    };
    state.idempotency[idemKey] = updated;
    saveState(state);
    return { ok: true, data: updated };
  },

  async getPackageVersionPolicy(
    packageVersionId: string,
  ): Promise<V2Result<V2PackagePolicy>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    const state = loadState();
    const version = state.packageVersions.find(
      (v) =>
        v.packageVersionId === packageVersionId &&
        (auth.data.role === 'PLATFORM_ADMIN' ||
          v.organizationId === auth.data.organizationId),
    );
    if (!version) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Không tìm thấy phiên bản gói vay.' },
      };
    }
    const policy: V2PackagePolicy = version.policy ?? {
      id: `pol-${version.packageVersionId.slice(0, 12)}`,
      packageVersionId: version.packageVersionId,
      version: version.versionNumber,
      policyVersion: 'LENDING-DEMO-POLICY-1',
      minFts: version.minFts ?? null,
      rules: version.rules ?? {},
      disbursementMode: version.disbursementMode ?? 'MANUAL',
      syncStatus: version.policySyncStatus ?? (version.status === 'PUBLISHED' ? 'SYNCED' : 'PENDING'),
      confirmedBy: auth.data.userId,
      confirmedAt: version.publishedAt,
      automaticDelegationAccepted: version.disbursementMode === 'AUTO',
    };
    return { ok: true, data: policy };
  },

  async publishPackageVersion(
    packageVersionId: string,
    idempotencyKey: string,
    publishInput?: V2PublishPackageInput,
  ): Promise<V2Result<V2PublicPackage>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (
      (auth.data.role !== 'LENDER_OWNER' &&
        auth.data.role !== 'LENDER_MANAGER') ||
      !auth.data.organizationId
    ) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Chủ tổ chức hoặc Quản lý được công bố gói vay.',
        },
      };
    }
    const state = loadState();
    const org = state.organizations.find((o) => o.id === auth.data.organizationId);
    if (!org || org.status !== 'ACTIVE') {
      return {
        ok: false,
        error: {
          code: 'PRECONDITION_FAILED',
          message: 'Chỉ tổ chức đang ACTIVE mới được công bố gói vay.',
        },
      };
    }
    if (org.lendingStatus === 'PAUSED' || org.lendingStatus === 'STOPPED') {
      return {
        ok: false,
        error: {
          code: 'PRECONDITION_FAILED',
          message: 'Tổ chức đang tạm dừng hoặc ngừng nhận hồ sơ vay mới.',
        },
      };
    }
    const idemKey = `pkg-publish:${packageVersionId}:${idempotencyKey}`;
    if (state.idempotency[idemKey]) {
      return { ok: true, data: state.idempotency[idemKey] as V2PublicPackage };
    }
    const version = state.packageVersions.find(
      (v) =>
        v.packageVersionId === packageVersionId &&
        v.organizationId === auth.data.organizationId,
    );
    if (!version) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Không tìm thấy phiên bản gói trong tổ chức hiện tại.',
        },
      };
    }
    if (publishInput) {
      if (!publishInput.policyAccepted) {
        return {
          ok: false,
          error: {
            code: 'VALIDATION',
            message: 'Cần xác nhận đồng ý chính sách gói vay trước khi công bố.',
          },
        };
      }
      if (
        version.disbursementMode === 'AUTO' &&
        !publishInput.automaticDelegationAccepted
      ) {
        return {
          ok: false,
          error: {
            code: 'VALIDATION',
            message:
              'Gói giải ngân tự động yêu cầu xác nhận ủy quyền cho Contract và FinTrust Admin.',
          },
        };
      }
    }
    if (version.status === 'PUBLISHED') {
      const pub = toPublicPackage(version, state.organizations);
      state.idempotency[idemKey] = pub;
      saveState(state);
      return { ok: true, data: pub };
    }
    for (const prev of state.packageVersions) {
      if (
        prev.resolvedPackageId === version.resolvedPackageId &&
        prev.packageVersionId !== version.packageVersionId &&
        prev.status === 'PUBLISHED'
      ) {
        prev.status = 'SUPERSEDED';
      }
    }
    const nowIso = new Date().toISOString();
    version.status = 'PUBLISHED';
    version.publishedAt = nowIso;
    version.policySyncStatus = 'SYNCED';
    version.policy = {
      id: makeId('pol-fx'),
      packageVersionId: version.packageVersionId,
      version: version.versionNumber,
      policyVersion: publishInput?.policyVersion ?? 'LENDING-DEMO-POLICY-1',
      minFts: version.minFts ?? null,
      rules: version.rules ?? {},
      disbursementMode: version.disbursementMode ?? 'MANUAL',
      syncStatus: 'SYNCED',
      confirmedBy: auth.data.userId,
      confirmedAt: nowIso,
      automaticDelegationAccepted: Boolean(
        publishInput?.automaticDelegationAccepted ??
          version.disbursementMode === 'AUTO',
      ),
    };
    const pub = toPublicPackage(version, state.organizations);
    state.idempotency[idemKey] = pub;
    saveState(state);
    return { ok: true, data: pub };
  },

  async hidePackageVersion(
    packageVersionId: string,
    idempotencyKey: string,
  ): Promise<V2Result<V2ManagedPackageVersion>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (
      (auth.data.role !== 'LENDER_OWNER' &&
        auth.data.role !== 'LENDER_MANAGER') ||
      !auth.data.organizationId
    ) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Chủ tổ chức hoặc Quản lý được ẩn phiên bản gói vay.',
        },
      };
    }
    const state = loadState();
    const org = state.organizations.find((o) => o.id === auth.data.organizationId);
    const idemKey = `pkg-hide:${packageVersionId}:${idempotencyKey}`;
    if (state.idempotency[idemKey]) {
      return { ok: true, data: state.idempotency[idemKey] as V2ManagedPackageVersion };
    }
    const version = state.packageVersions.find(
      (v) =>
        v.packageVersionId === packageVersionId &&
        v.organizationId === auth.data.organizationId,
    );
    if (!version) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Không tìm thấy phiên bản gói vay.' },
      };
    }
    version.status = 'HIDDEN';
    const hidden: V2ManagedPackageVersion = {
      id: version.resolvedPackageId,
      organizationId: version.organizationId,
      organizationName: org?.name ?? version.organizationId,
      packageVersionId: version.packageVersionId,
      name: version.name,
      productType: version.productType ?? null,
      minAmountVnd: version.minAmountVnd,
      maxAmountVnd: version.maxAmountVnd,
      minTermMonths: version.minTermMonths,
      maxTermMonths: version.maxTermMonths,
      annualInterestPct: version.annualInterestPct,
      repaymentMethod: version.repaymentMethod,
      conditions: version.conditions ?? null,
      expectations: version.expectations ?? null,
      minFts: version.minFts ?? null,
      disbursementMode: version.disbursementMode ?? 'MANUAL',
      rules: version.rules,
      policySyncStatus: version.policySyncStatus ?? null,
      policy: version.policy ?? null,
      versionNumber: version.versionNumber,
      status: 'HIDDEN',
    };
    state.idempotency[idemKey] = hidden;
    saveState(state);
    return { ok: true, data: hidden };
  },

  async listPublicPackages(
    query?: V2PublicCatalogQuery,
  ): Promise<V2Result<V2PublicPackage[]>> {
    const state = loadState();
    const activeOrgIds = new Set(
      state.organizations.filter((o) => o.status === 'ACTIVE').map((o) => o.id),
    );
    // Keep latest published version per packageId for active organizations only
    const latestByPackage = new Map<string, StoredPackageVersion>();
    for (const v of state.packageVersions) {
      if (v.status !== 'PUBLISHED' || !activeOrgIds.has(v.organizationId)) {
        continue;
      }
      const prev = latestByPackage.get(v.resolvedPackageId);
      if (
        !prev ||
        (v.publishedAt ?? '') > (prev.publishedAt ?? '')
      ) {
        latestByPackage.set(v.resolvedPackageId, v);
      }
    }
    const published = Array.from(latestByPackage.values()).map((v) =>
      toPublicPackage(v, state.organizations),
    );
    return { ok: true, data: filterAndSortPublicPackages(published, query) };
  },

  async comparePublicPackages(
    packageIds: string[],
  ): Promise<V2Result<V2PackageComparison>> {
    if (
      !Array.isArray(packageIds) ||
      packageIds.length < 2 ||
      packageIds.length > 3 ||
      new Set(packageIds).size !== packageIds.length ||
      packageIds.some((id) => typeof id !== 'string' || !id.trim())
    ) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION',
          message: 'Chọn từ 2 đến 3 gói công khai khác nhau để so sánh.',
        },
      };
    }

    const catalog = await this.listPublicPackages();
    if (!catalog.ok) return catalog;

    const byId = new Map(catalog.data.map((pkg) => [pkg.id, pkg]));
    const selected = packageIds.map((id) => byId.get(id));
    if (selected.some((pkg) => !pkg)) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Một hoặc nhiều gói đã bị ẩn hoặc không còn khả dụng.',
        },
      };
    }

    const packages = selected.map((pkg) => ({
      id: pkg!.id,
      name: pkg!.name,
      annualInterestPct: pkg!.annualInterestPct,
      minAmountVnd: pkg!.minAmountVnd,
      maxAmountVnd: pkg!.maxAmountVnd,
      minTermMonths: pkg!.minTermMonths,
      maxTermMonths: pkg!.maxTermMonths,
    }));
    const lowestRate = Math.min(...packages.map((pkg) => pkg.annualInterestPct));
    const lowestRateNames = packages
      .filter((pkg) => pkg.annualInterestPct === lowestRate)
      .map((pkg) => pkg.name);
    const explanation =
      lowestRateNames.length === packages.length
        ? `Các gói đang có cùng mức lãi suất thấp nhất ${lowestRate}%/năm. Hãy đối chiếu thêm hạn mức và kỳ hạn phù hợp với nhu cầu vay.`
        : `${lowestRateNames.join(', ')} có mức lãi suất thấp nhất trong các gói được chọn (${lowestRate}%/năm). Hãy cân nhắc đồng thời hạn mức và kỳ hạn phù hợp.`;

    return {
      ok: true,
      data: { packages, explanation, source: 'RULE_BASED' },
    };
  },

  async getPublicPackage(packageId: string): Promise<V2Result<V2PublicPackage>> {
    const list = await this.listPublicPackages();
    if (!list.ok) return list;
    const found = list.data.find((p) => p.id === packageId);
    if (!found) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Không tìm thấy gói vay đang công bố.',
        },
      };
    }
    return { ok: true, data: found };
  },
};

export function resetPhase04FixtureForTest(): void {
  const storage = ss();
  if (!storage) return;
  storage.removeItem(FIXTURE_P04_STORAGE_KEY);
}
