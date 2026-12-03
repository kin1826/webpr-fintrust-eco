import { createSeedDatabase, type PreviewDatabase } from '../data/seed';
import type {
  DemoAccount,
  EffectivePackageStatus,
  Estimate,
  LoanApplication,
  LoanPackage,
  Organization,
  OrganizationAction,
  PackageAction,
  PackageInput,
  PackageView,
  PublicOrganization,
  PublicPackage,
  PublicQuery,
  Result,
  Session,
} from '../types/contracts';
import { calculateEstimate } from '../utils/estimator';
import { normalizeVietnamese } from '../utils/format';
import { validateOrgSummary, validatePackageInput } from '../utils/validation';

const STORAGE_KEY = 'fintrust_web_preview_db_v1';
const SESSION_KEY = 'fintrust_web_preview_session_v1';
export const COMPARE_STORAGE_KEY = 'fintrust_web_compare_ids_v1';

function computeEffectiveStatus(
  pkg: LoanPackage,
  now: Date,
): EffectivePackageStatus {
  if (
    (pkg.status === 'OPEN' || pkg.status === 'PAUSED') &&
    pkg.expiresAt !== null &&
    now.getTime() >= new Date(pkg.expiresAt).getTime()
  ) {
    return 'EXPIRED';
  }
  return pkg.status;
}

function toPackageView(pkg: LoanPackage, now: Date): PackageView {
  return {
    ...pkg,
    effectiveStatus: computeEffectiveStatus(pkg, now),
  };
}

function toPublicOrg(org: Organization): PublicOrganization {
  return {
    id: org.id,
    name: org.name,
    kind: org.kind,
    summary: org.summary,
  };
}

function isPackagePublic(
  pkg: LoanPackage,
  org: Organization | undefined,
  now: Date,
): boolean {
  if (!org || org.status !== 'ACTIVE') return false;
  if (pkg.status !== 'OPEN' || !pkg.publishedAt) return false;
  if (new Date(pkg.publishedAt).getTime() > now.getTime()) return false;
  if (
    pkg.expiresAt !== null &&
    now.getTime() >= new Date(pkg.expiresAt).getTime()
  ) {
    return false;
  }
  return true;
}

function readStorageDb(): PreviewDatabase {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedDatabase();
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as PreviewDatabase;
    if (
      !parsed ||
      !Array.isArray(parsed.organizations) ||
      !Array.isArray(parsed.packages) ||
      !Array.isArray(parsed.demoAccounts)
    ) {
      throw new Error('Invalid preview storage shape');
    }
    return parsed;
  } catch {
    const seed = createSeedDatabase();
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
    } catch {
      // Ignore storage write failure in restricted contexts
    }
    return seed;
  }
}

function writeStorageDb(db: PreviewDatabase): void {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function readStorageSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Session;
  } catch {
    return null;
  }
}

function writeStorageSession(session: Session | null): void {
  if (session === null) {
    sessionStorage.removeItem(SESSION_KEY);
  } else {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }
}

function fail<T>(
  code:
    | 'UNAUTHENTICATED'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'VALIDATION'
    | 'CONFLICT'
    | 'STORAGE_ERROR'
    | 'NOT_IMPLEMENTED',
  message: string,
  fieldErrors?: Record<string, string>,
): Result<T> {
  return {
    ok: false,
    error: { code, message, fieldErrors },
  };
}

function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

function requireLenderSession(
  db: PreviewDatabase,
): Result<{ session: Session; org: Organization }> {
  const session = readStorageSession();
  if (!session) {
    return fail('UNAUTHENTICATED', 'Vui lòng chọn phiên demo để tiếp tục.');
  }
  if (
    session.role !== 'LENDER_OWNER' &&
    session.role !== 'LENDER_MANAGER' &&
    session.role !== 'LENDER_STAFF'
  ) {
    return fail('FORBIDDEN', 'Phiên hiện tại không thuộc vai trò Lender.');
  }
  if (!session.orgId) {
    return fail('FORBIDDEN', 'Tài khoản chưa gắn với tổ chức nào.');
  }
  const member = db.members.find(
    (m) =>
      m.orgId === session.orgId &&
      m.userId === session.userId &&
      m.status === 'ACTIVE',
  );
  if (!member) {
    writeStorageSession(null);
    return fail('UNAUTHENTICATED', 'Quyền thành viên đã bị thu hồi.');
  }
  const org = db.organizations.find((o) => o.id === session.orgId);
  if (!org) {
    return fail('NOT_FOUND', 'Không tìm thấy tổ chức của phiên hiện tại.');
  }
  return ok({ session, org });
}

function requireAdminSession(): Result<Session> {
  const session = readStorageSession();
  if (!session) {
    return fail('UNAUTHENTICATED', 'Vui lòng chọn phiên Quản trị nền tảng.');
  }
  if (session.role !== 'PLATFORM_ADMIN') {
    return fail(
      'FORBIDDEN',
      'Thao tác này chỉ dành cho Quản trị nền tảng (Admin).',
    );
  }
  return ok(session);
}

export const previewStore = {
  // Auth & Demo Session
  async listAccounts(): Promise<Result<DemoAccount[]>> {
    const db = readStorageDb();
    const orgMap = new Map(db.organizations.map((o) => [o.id, o]));
    const accounts = db.demoAccounts.map((acc) => {
      if (!acc.orgId) return acc;
      const org = orgMap.get(acc.orgId);
      return {
        ...acc,
        orgName: org?.name ?? acc.orgName,
        orgStatus: org?.status ?? acc.orgStatus,
      };
    });
    return ok(accounts);
  },

  async getSession(): Promise<Result<Session | null>> {
    return ok(readStorageSession());
  },

  async selectAccount(
    userId: string,
    orgId?: string | null,
  ): Promise<Result<Session>> {
    const db = readStorageDb();
    const account = db.demoAccounts.find(
      (a) => a.userId === userId && (orgId === undefined || a.orgId === orgId),
    );
    if (!account || !account.selectable) {
      return fail('NOT_FOUND', 'Tài khoản demo không tồn tại hoặc đã bị khóa.');
    }
    const session: Session = {
      userId: account.userId,
      displayName: account.displayName,
      role: account.role,
      orgId: account.orgId,
    };
    writeStorageSession(session);
    return ok(session);
  },

  async signOut(): Promise<Result<null>> {
    writeStorageSession(null);
    return ok(null);
  },

  async resetDemo(): Promise<Result<null>> {
    const adminCheck = requireAdminSession();
    if (!adminCheck.ok) return adminCheck;

    const freshSeed = createSeedDatabase();
    writeStorageDb(freshSeed);
    writeStorageSession(null);
    sessionStorage.removeItem(COMPARE_STORAGE_KEY);
    return ok(null);
  },

  // Public Marketplace
  async listPublicPackages(
    query: PublicQuery = {},
  ): Promise<Result<PublicPackage[]>> {
    const db = readStorageDb();
    const now = new Date();
    const orgMap = new Map(db.organizations.map((o) => [o.id, o]));

    let results: PublicPackage[] = db.packages
      .filter((pkg) => isPackagePublic(pkg, orgMap.get(pkg.orgId), now))
      .map((pkg) => ({
        id: pkg.id,
        name: pkg.name,
        description: pkg.description,
        terms: pkg.terms,
        publishedAt: pkg.publishedAt,
        expiresAt: pkg.expiresAt,
        organization: toPublicOrg(orgMap.get(pkg.orgId)!),
      }));

    if (query.q && query.q.trim() !== '') {
      const tokens = normalizeVietnamese(query.q).split(' ').filter(Boolean);
      results = results.filter((pkg) => {
        const haystack = normalizeVietnamese(
          `${pkg.name} ${pkg.organization.name} ${pkg.description}`,
        );
        return tokens.every((token) => haystack.includes(token));
      });
    }

    if (query.orgId && query.orgId.trim() !== '') {
      results = results.filter((pkg) => pkg.organization.id === query.orgId);
    }

    if (
      typeof query.amountVnd === 'number' &&
      Number.isFinite(query.amountVnd) &&
      query.amountVnd > 0
    ) {
      const amt = query.amountVnd;
      results = results.filter(
        (pkg) => amt >= pkg.terms.minAmountVnd && amt <= pkg.terms.maxAmountVnd,
      );
    }

    if (
      typeof query.termMonths === 'number' &&
      Number.isFinite(query.termMonths) &&
      query.termMonths > 0
    ) {
      const term = query.termMonths;
      results = results.filter(
        (pkg) =>
          term >= pkg.terms.minTermMonths && term <= pkg.terms.maxTermMonths,
      );
    }

    if (
      typeof query.maxAnnualRateBps === 'number' &&
      Number.isFinite(query.maxAnnualRateBps) &&
      query.maxAnnualRateBps >= 0
    ) {
      const maxRate = query.maxAnnualRateBps;
      results = results.filter((pkg) => pkg.terms.annualRateBps <= maxRate);
    }

    const sortMode = query.sort ?? 'NEWEST';
    results.sort((a, b) => {
      if (sortMode === 'RATE_ASC') {
        const diff = a.terms.annualRateBps - b.terms.annualRateBps;
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
      }
      if (sortMode === 'AMOUNT_DESC') {
        const diff = b.terms.maxAmountVnd - a.terms.maxAmountVnd;
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
      }
      const timeA = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
      const timeB = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
      return timeB !== timeA ? timeB - timeA : a.id.localeCompare(b.id);
    });

    return ok(results);
  },

  async getPublicPackage(id: string): Promise<Result<PublicPackage>> {
    const db = readStorageDb();
    const now = new Date();
    const pkg = db.packages.find((p) => p.id === id);
    if (!pkg) {
      return fail('NOT_FOUND', 'Không tìm thấy gói vay công khai.');
    }
    const org = db.organizations.find((o) => o.id === pkg.orgId);
    if (!isPackagePublic(pkg, org, now) || !org) {
      return fail(
        'NOT_FOUND',
        'Gói vay này hiện không còn công khai hoặc tổ chức đang tạm ngưng.',
      );
    }
    return ok({
      id: pkg.id,
      name: pkg.name,
      description: pkg.description,
      terms: pkg.terms,
      publishedAt: pkg.publishedAt,
      expiresAt: pkg.expiresAt,
      organization: toPublicOrg(org),
    });
  },

  async listPublicOrganizations(): Promise<Result<PublicOrganization[]>> {
    const db = readStorageDb();
    return ok(
      db.organizations
        .filter((o) => o.status === 'ACTIVE')
        .map(toPublicOrg),
    );
  },

  async estimatePayment(params: {
    packageId: string;
    amountVnd: number;
    termMonths: number;
  }): Promise<Result<Estimate>> {
    const pkgRes = await this.getPublicPackage(params.packageId);
    if (!pkgRes.ok) return pkgRes;
    return calculateEstimate(
      pkgRes.data.terms,
      params.amountVnd,
      params.termMonths,
    );
  },

  // Lender Portal
  async lenderGetOrganization(): Promise<Result<Organization>> {
    const db = readStorageDb();
    const auth = requireLenderSession(db);
    if (!auth.ok) return auth;
    return ok(auth.data.org);
  },

  async lenderSubmitOrganization(input: {
    summary: string;
  }): Promise<Result<Organization>> {
    const db = readStorageDb();
    const auth = requireLenderSession(db);
    if (!auth.ok) return auth;

    const { session, org } = auth.data;
    if (session.role !== 'LENDER_OWNER') {
      return fail(
        'FORBIDDEN',
        'Chỉ Chủ tổ chức (Owner) mới được gửi hồ sơ xác minh.',
      );
    }
    if (org.status !== 'DRAFT' && org.status !== 'REJECTED') {
      return fail(
        'CONFLICT',
        'Chỉ tổ chức ở trạng thái Bản nháp hoặc Bị từ chối mới có thể nộp xác minh.',
      );
    }

    const summaryErr = validateOrgSummary(input.summary);
    if (summaryErr) {
      return fail('VALIDATION', summaryErr, { summary: summaryErr });
    }

    org.summary = input.summary.trim();
    org.status = 'PENDING_VERIFICATION';
    writeStorageDb(db);
    return ok(org);
  },

  async lenderListPackages(): Promise<Result<PackageView[]>> {
    const db = readStorageDb();
    const auth = requireLenderSession(db);
    if (!auth.ok) return auth;
    const { session, org } = auth.data;

    if (session.role === 'LENDER_STAFF') {
      return fail(
        'FORBIDDEN',
        'Nhân viên (Staff) không có quyền truy cập danh mục quản lý gói vay.',
      );
    }

    const now = new Date();
    const list = db.packages
      .filter((p) => p.orgId === org.id)
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      )
      .map((p) => toPackageView(p, now));
    return ok(list);
  },

  async lenderGetPackage(id: string): Promise<Result<PackageView>> {
    const db = readStorageDb();
    const auth = requireLenderSession(db);
    if (!auth.ok) return auth;
    const { session, org } = auth.data;

    if (session.role === 'LENDER_STAFF') {
      return fail(
        'FORBIDDEN',
        'Nhân viên (Staff) không có quyền xem cấu hình gói vay nội bộ.',
      );
    }

    const pkg = db.packages.find((p) => p.id === id && p.orgId === org.id);
    if (!pkg) {
      return fail('NOT_FOUND', 'Không tìm thấy gói vay thuộc tổ chức của bạn.');
    }
    return ok(toPackageView(pkg, new Date()));
  },

  async lenderCreatePackage(
    input: PackageInput,
  ): Promise<Result<PackageView>> {
    const db = readStorageDb();
    const auth = requireLenderSession(db);
    if (!auth.ok) return auth;
    const { session, org } = auth.data;

    if (session.role === 'LENDER_STAFF') {
      return fail('FORBIDDEN', 'Nhân viên không có quyền tạo gói vay.');
    }
    if (org.status === 'SUSPENDED') {
      return fail(
        'CONFLICT',
        'Tổ chức đang bị tạm khóa, không thể tạo gói vay mới.',
      );
    }

    const now = new Date();
    const fieldErrors = validatePackageInput(input, now);
    if (Object.keys(fieldErrors).length > 0) {
      return fail(
        'VALIDATION',
        'Vui lòng kiểm tra lại thông tin gói vay.',
        fieldErrors,
      );
    }

    const nowIso = now.toISOString();
    const newPkg: LoanPackage = {
      id: `pkg-${Date.now().toString(36)}`,
      orgId: org.id,
      name: input.name.trim(),
      description: input.description.trim(),
      terms: {
        ...input.terms,
        conditions: input.terms.conditions
          .map((c) => c.trim())
          .filter(Boolean),
      },
      status: 'DRAFT',
      publishedAt: null,
      expiresAt:
        input.expiresAt && input.expiresAt.trim() !== ''
          ? new Date(input.expiresAt).toISOString()
          : null,
      createdBy: session.userId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.packages.unshift(newPkg);
    writeStorageDb(db);
    return ok(toPackageView(newPkg, now));
  },

  async lenderUpdatePackage(
    id: string,
    input: PackageInput,
  ): Promise<Result<PackageView>> {
    const db = readStorageDb();
    const auth = requireLenderSession(db);
    if (!auth.ok) return auth;
    const { session, org } = auth.data;

    if (session.role === 'LENDER_STAFF') {
      return fail('FORBIDDEN', 'Nhân viên không có quyền chỉnh sửa gói vay.');
    }
    if (org.status === 'SUSPENDED') {
      return fail(
        'CONFLICT',
        'Tổ chức đang bị tạm khóa, mọi thao tác chỉnh sửa gói bị chặn.',
      );
    }

    const pkg = db.packages.find((p) => p.id === id && p.orgId === org.id);
    if (!pkg) {
      return fail('NOT_FOUND', 'Không tìm thấy gói vay thuộc tổ chức của bạn.');
    }

    const now = new Date();
    const effectiveStatus = computeEffectiveStatus(pkg, now);
    if (effectiveStatus === 'CLOSED' || effectiveStatus === 'EXPIRED') {
      return fail(
        'CONFLICT',
        'Gói vay đã đóng hoặc hết hạn chỉ được phép xem, không thể chỉnh sửa.',
      );
    }

    const fieldErrors = validatePackageInput(input, now);
    if (Object.keys(fieldErrors).length > 0) {
      return fail(
        'VALIDATION',
        'Vui lòng kiểm tra lại thông tin gói vay.',
        fieldErrors,
      );
    }

    pkg.name = input.name.trim();
    pkg.description = input.description.trim();
    pkg.terms = {
      ...input.terms,
      conditions: input.terms.conditions
        .map((c) => c.trim())
        .filter(Boolean),
    };
    pkg.expiresAt =
      input.expiresAt && input.expiresAt.trim() !== ''
        ? new Date(input.expiresAt).toISOString()
        : null;
    pkg.updatedAt = now.toISOString();

    writeStorageDb(db);
    return ok(toPackageView(pkg, now));
  },

  async lenderChangePackageStatus(
    id: string,
    action: PackageAction,
  ): Promise<Result<PackageView>> {
    const db = readStorageDb();
    const auth = requireLenderSession(db);
    if (!auth.ok) return auth;
    const { session, org } = auth.data;

    if (session.role === 'LENDER_STAFF') {
      return fail(
        'FORBIDDEN',
        'Nhân viên không có quyền thay đổi trạng thái gói vay.',
      );
    }
    if (org.status === 'SUSPENDED') {
      return fail(
        'CONFLICT',
        'Tổ chức đang bị tạm khóa, không thể thay đổi trạng thái gói vay.',
      );
    }

    const pkg = db.packages.find((p) => p.id === id && p.orgId === org.id);
    if (!pkg) {
      return fail('NOT_FOUND', 'Không tìm thấy gói vay thuộc tổ chức của bạn.');
    }

    const now = new Date();
    const effectiveStatus = computeEffectiveStatus(pkg, now);
    if (effectiveStatus === 'EXPIRED' || effectiveStatus === 'CLOSED') {
      return fail(
        'CONFLICT',
        'Gói đã đóng hoặc hết hạn ở chế độ chỉ đọc trong bản demo.',
      );
    }

    if (action === 'PUBLISH') {
      if (pkg.status !== 'DRAFT') {
        return fail('CONFLICT', 'Chỉ gói ở trạng thái Nháp mới có thể công bố.');
      }
      if (org.status !== 'ACTIVE') {
        return fail(
          'CONFLICT',
          'Tổ chức chưa được Quản trị nền tảng phê duyệt nên chưa thể công bố gói vay.',
        );
      }
      pkg.status = 'OPEN';
      pkg.publishedAt = now.toISOString();
    } else if (action === 'PAUSE') {
      if (pkg.status !== 'OPEN') {
        return fail(
          'CONFLICT',
          'Chỉ gói Đang mở mới có thể chuyển sang Tạm dừng.',
        );
      }
      pkg.status = 'PAUSED';
    } else if (action === 'RESUME') {
      if (pkg.status !== 'PAUSED') {
        return fail('CONFLICT', 'Chỉ gói Tạm dừng mới có thể mở lại.');
      }
      if (org.status !== 'ACTIVE') {
        return fail(
          'CONFLICT',
          'Tổ chức phải ở trạng thái Đang hoạt động mới có thể mở lại gói.',
        );
      }
      pkg.status = 'OPEN';
    } else if (action === 'CLOSE') {
      if (pkg.status !== 'OPEN' && pkg.status !== 'PAUSED') {
        return fail(
          'CONFLICT',
          'Chỉ gói Đang mở hoặc Tạm dừng mới có thể đóng.',
        );
      }
      pkg.status = 'CLOSED';
    }

    pkg.updatedAt = now.toISOString();
    writeStorageDb(db);
    return ok(toPackageView(pkg, now));
  },

  async lenderListApplications(query?: {
    q?: string;
    status?: string;
  }): Promise<Result<LoanApplication[]>> {
    const db = readStorageDb();
    const auth = requireLenderSession(db);
    if (!auth.ok) return auth;
    const { session, org } = auth.data;

    let apps = db.applications.filter((a) => a.orgId === org.id);
    if (session.role === 'LENDER_STAFF') {
      apps = apps.filter((a) => a.assigneeUserId === session.userId);
    }

    if (query?.status && query.status !== 'ALL') {
      apps = apps.filter((a) => a.status === query.status);
    }
    if (query?.q && query.q.trim() !== '') {
      const needle = normalizeVietnamese(query.q);
      apps = apps.filter((a) =>
        normalizeVietnamese(
          `${a.id} ${a.borrowerLabel} ${a.packageName ?? ''}`,
        ).includes(needle),
      );
    }

    apps.sort(
      (a, b) =>
        new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
    );
    return ok(apps);
  },

  // Admin Portal
  async adminListOrganizations(): Promise<Result<Organization[]>> {
    const adminCheck = requireAdminSession();
    if (!adminCheck.ok) return adminCheck;
    const db = readStorageDb();
    return ok(db.organizations);
  },

  async adminGetOrganization(id: string): Promise<Result<Organization>> {
    const adminCheck = requireAdminSession();
    if (!adminCheck.ok) return adminCheck;
    const db = readStorageDb();
    const org = db.organizations.find((o) => o.id === id);
    if (!org) {
      return fail('NOT_FOUND', 'Không tìm thấy tổ chức.');
    }
    return ok(org);
  },

  async adminChangeOrganizationStatus(
    id: string,
    action: OrganizationAction,
  ): Promise<Result<Organization>> {
    const adminCheck = requireAdminSession();
    if (!adminCheck.ok) return adminCheck;
    const db = readStorageDb();
    const org = db.organizations.find((o) => o.id === id);
    if (!org) {
      return fail('NOT_FOUND', 'Không tìm thấy tổ chức.');
    }

    if (action === 'APPROVE') {
      if (org.status !== 'PENDING_VERIFICATION') {
        return fail(
          'CONFLICT',
          'Chỉ tổ chức đang Chờ xác minh mới có thể phê duyệt.',
        );
      }
      org.status = 'ACTIVE';
    } else if (action === 'REJECT') {
      if (org.status !== 'PENDING_VERIFICATION') {
        return fail(
          'CONFLICT',
          'Chỉ tổ chức đang Chờ xác minh mới có thể từ chối.',
        );
      }
      org.status = 'REJECTED';
    } else if (action === 'SUSPEND') {
      if (org.status !== 'ACTIVE') {
        return fail(
          'CONFLICT',
          'Chỉ tổ chức Đang hoạt động mới có thể tạm khóa.',
        );
      }
      org.status = 'SUSPENDED';
    } else if (action === 'REACTIVATE') {
      if (org.status !== 'SUSPENDED') {
        return fail(
          'CONFLICT',
          'Chỉ tổ chức Đang tạm khóa mới có thể mở lại.',
        );
      }
      org.status = 'ACTIVE';
    }

    writeStorageDb(db);
    return ok(org);
  },

  async adminListPackagesSummary(): Promise<Result<PackageView[]>> {
    const adminCheck = requireAdminSession();
    if (!adminCheck.ok) return adminCheck;
    const db = readStorageDb();
    const now = new Date();
    return ok(db.packages.map((p) => toPackageView(p, now)));
  },

  // Helper for preview labels (staff display names in same org)
  async lenderGetOrgMemberNames(): Promise<Result<Record<string, string>>> {
    const db = readStorageDb();
    const auth = requireLenderSession(db);
    if (!auth.ok) return auth;
    const { org } = auth.data;
    const memberIds = new Set(
      db.members.filter((m) => m.orgId === org.id).map((m) => m.userId),
    );
    const map: Record<string, string> = {};
    for (const user of db.users) {
      if (memberIds.has(user.id)) {
        map[user.id] = user.displayName;
      }
    }
    return ok(map);
  },
};
