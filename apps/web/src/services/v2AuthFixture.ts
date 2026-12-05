import type {
  V2Credentials,
  V2LoginResponse,
  V2Organization,
  V2RegisterInput,
  V2Registration,
  V2Result,
  V2Role,
  V2SampleAccount,
  V2Session,
} from '../types/v2Auth';
import {
  normalizeGmail,
  validateV2Credentials,
  validateV2RegisterPayload,
} from './v2AuthValidation';
import {
  broadcastV2AuthEvent,
  clearUserScopedCaches,
  isTimestampExpired,
  readStoredAuthToken,
  writeStoredAuthToken,
  writeUserWorkspaceCache,
} from './v2SessionCache';

const FIXTURE_USERS_STORAGE_KEY = 'fintrust.v2.fixture.users.v1';
const FIXTURE_TOKENS_STORAGE_KEY = 'fintrust.v2.fixture.tokens.v1';
const DEFAULT_TOKEN_TTL_MS = 60 * 60 * 1000;

interface SampleMeta {
  fixtureKey: string;
  userId: string;
  displayName: string;
  defaultEmail: string;
  role: V2Role;
  organizationId: string | null;
  organizationName: string;
  organizationStatus?: V2Organization['status'];
}

const BASE_WEB_SAMPLE_ACCOUNTS: SampleMeta[] = [
  {
    fixtureKey: 'user-admin',
    userId: '55aeadd0-3095-5b80-8744-9ba9c07c9370',
    displayName: 'FinTrust Demo Admin',
    defaultEmail: 'user-admin+demo@gmail.com',
    role: 'PLATFORM_ADMIN',
    organizationId: null,
    organizationName: 'Quản trị nền tảng FinTrust',
  },
  {
    fixtureKey: 'user-hd-owner',
    userId: '78286032-a7a6-50a7-89e7-641596aa095d',
    displayName: 'Hải Đăng Demo Owner',
    defaultEmail: 'user-hd-owner+demo@gmail.com',
    role: 'LENDER_OWNER',
    organizationId: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
    organizationName: 'Hải Đăng Demo',
    organizationStatus: 'ACTIVE',
  },
  {
    fixtureKey: 'user-hd-manager',
    userId: '5d4d9410-305e-5dcb-90ca-277e7f6f5a7b',
    displayName: 'Hải Đăng Demo Manager',
    defaultEmail: 'user-hd-manager+demo@gmail.com',
    role: 'LENDER_MANAGER',
    organizationId: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
    organizationName: 'Hải Đăng Demo',
    organizationStatus: 'ACTIVE',
  },
  {
    fixtureKey: 'user-hd-staff',
    userId: 'ea8afba7-d672-58ff-b84a-f29cb96f3c51',
    displayName: 'Hải Đăng Demo Staff',
    defaultEmail: 'user-hd-staff+demo@gmail.com',
    role: 'LENDER_STAFF',
    organizationId: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
    organizationName: 'Hải Đăng Demo',
    organizationStatus: 'ACTIVE',
  },
  {
    fixtureKey: 'user-ma-owner',
    userId: '58fffec9-f288-590d-ac06-512b4ae8caba',
    displayName: 'Mộc Ánh Demo Owner',
    defaultEmail: 'user-ma-owner+demo@gmail.com',
    role: 'LENDER_OWNER',
    organizationId: '9c0c6aeb-23ce-5189-8530-f87d1ea6485f',
    organizationName: 'Mộc Ánh Demo',
    organizationStatus: 'ACTIVE',
  },
  {
    fixtureKey: 'user-vs-owner',
    userId: '58b80eed-9a19-5a31-9267-573d452e5f93',
    displayName: 'Vườn Sáng Demo Owner',
    defaultEmail: 'user-vs-owner+demo@gmail.com',
    role: 'LENDER_OWNER',
    organizationId: '722578bd-5203-5279-9b21-726dec7400d8',
    organizationName: 'Vườn Sáng Demo',
    organizationStatus: 'DRAFT',
  },
  {
    fixtureKey: 'user-bm-owner',
    userId: 'cedf8bfa-4ff2-5402-bd40-73be2b5518cc',
    displayName: 'Bến Mây Demo Owner',
    defaultEmail: 'user-bm-owner+demo@gmail.com',
    role: 'LENDER_OWNER',
    organizationId: '00925313-11d1-51c6-8223-e03f18289685',
    organizationName: 'Bến Mây Demo',
    organizationStatus: 'PENDING_VERIFICATION',
  },
];

const BORROWER_FIXTURE_SAMPLE: SampleMeta = {
  fixtureKey: 'user-borrower-1',
  userId: '3992cd65-f6f0-5782-8f79-9b3f20709580',
  displayName: 'Minh Anh Demo',
  defaultEmail: 'user-borrower-1+demo@gmail.com',
  role: 'BORROWER',
  organizationId: null,
  organizationName: 'Ứng dụng người vay iOS',
};

export const FIXTURE_UNLINKED_AUTH_EMAIL = 'unlinked-auth+demo@gmail.com';

function readSampleEmailOverrides(): Record<string, string> {
  try {
    const raw = import.meta.env.VITE_FINTRUST_V2_SAMPLE_EMAILS;
    if (!raw || typeof raw !== 'string') return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) {
        clean[k] = normalizeGmail(v);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function hasCustomSampleEmails(): boolean {
  return Object.keys(readSampleEmailOverrides()).length > 0;
}

export function getWebSampleAccounts(): V2SampleAccount[] {
  const overrides = readSampleEmailOverrides();
  return BASE_WEB_SAMPLE_ACCOUNTS.map((item) => ({
    fixtureKey: item.fixtureKey,
    displayName: item.displayName,
    email: overrides[item.fixtureKey] ?? item.defaultEmail,
    role: item.role,
    organizationId: item.organizationId,
    organizationName: item.organizationName,
    organizationStatus: item.organizationStatus,
  }));
}

interface FixtureRegisteredUser {
  userId: string;
  email: string;
  passwordDigest: string;
  session: V2Session;
  organization: V2Organization | null;
}

interface FixtureIssuedToken {
  token: string;
  userId: string;
  expiresAt: string;
  revokedAt: string | null;
  session: V2Session;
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

function loadRegisteredUsers(): FixtureRegisteredUser[] {
  const storage = ss();
  if (!storage) return [];
  const raw = storage.getItem(FIXTURE_USERS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as FixtureRegisteredUser[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRegisteredUsers(users: FixtureRegisteredUser[]): void {
  const storage = ss();
  if (!storage) return;
  try {
    storage.setItem(FIXTURE_USERS_STORAGE_KEY, JSON.stringify(users));
  } catch {
    // Ignore storage quota errors
  }
}

function loadIssuedTokens(): Record<string, FixtureIssuedToken> {
  const storage = ss();
  if (!storage) return {};
  const raw = storage.getItem(FIXTURE_TOKENS_STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, FixtureIssuedToken>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveIssuedTokens(tokens: Record<string, FixtureIssuedToken>): void {
  const storage = ss();
  if (!storage) return;
  try {
    storage.setItem(FIXTURE_TOKENS_STORAGE_KEY, JSON.stringify(tokens));
  } catch {
    // Ignore storage quota errors
  }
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

function makeFixtureId(prefix: string): string {
  const random =
    globalThis.crypto?.randomUUID?.().slice(0, 8) ??
    Math.random().toString(16).slice(2, 10);
  return `${prefix}-${random}`;
}

function makeFixtureToken(): string {
  const partA =
    globalThis.crypto?.randomUUID?.().replace(/-/g, '') ??
    Math.random().toString(36).slice(2);
  const partB =
    globalThis.crypto?.randomUUID?.().replace(/-/g, '') ??
    Date.now().toString(36);
  return `ftfix_${partA}${partB}`;
}

export const v2AuthFixture = {
  async register(input: V2RegisterInput): Promise<V2Result<V2Registration>> {
    const fieldErrors = validateV2RegisterPayload(input);
    if (Object.keys(fieldErrors).length > 0) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION',
          message:
            fieldErrors.kind ||
            fieldErrors._form ||
            fieldErrors.email ||
            fieldErrors.password ||
            'Thông tin đăng ký chưa hợp lệ.',
          fieldErrors,
        },
      };
    }

    const email = normalizeGmail(input.credentials.email);
    const registered = loadRegisteredUsers();
    const seededEmails = new Set([
      ...getWebSampleAccounts().map((a) => a.email),
      BORROWER_FIXTURE_SAMPLE.defaultEmail,
    ]);

    if (
      seededEmails.has(email) ||
      registered.some((u) => u.email === email)
    ) {
      return {
        ok: false,
        error: {
          code: 'CONFLICT',
          message: 'Email này đã được liên kết với một hồ sơ FinTrust.',
          fieldErrors: { email: 'Gmail này đã được đăng ký.' },
        },
      };
    }

    const userId = makeFixtureId('user-fx');
    const displayName = input.displayName.trim();
    const organization: V2Organization | null =
      input.kind === 'LENDER'
        ? {
            id: makeFixtureId('org-fx'),
            name: input.organizationName.trim(),
            status: 'DRAFT',
          }
        : null;
    const role: V2Registration['role'] =
      input.kind === 'LENDER' ? 'LENDER_OWNER' : 'BORROWER';

    const session: V2Session = {
      userId,
      displayName,
      role,
      organizationId: organization?.id ?? null,
      emailVerified: false,
    };

    const passwordDigest = await digestSecret(`${email}:${input.credentials.password}`);
    registered.push({
      userId,
      email,
      passwordDigest,
      session,
      organization,
    });
    saveRegisteredUsers(registered);

    return {
      ok: true,
      data: {
        userId,
        kind: input.kind,
        role,
        organization,
      },
    };
  },

  async login(input: V2Credentials): Promise<V2Result<V2LoginResponse>> {
    const email = normalizeGmail(input.email ?? '');
    const fieldErrors = validateV2Credentials(email, input.password ?? '');
    if (Object.keys(fieldErrors).length > 0) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION',
          message: fieldErrors.email || fieldErrors.password || 'Thông tin đăng nhập không hợp lệ.',
          fieldErrors,
        },
      };
    }

    if (email === FIXTURE_UNLINKED_AUTH_EMAIL) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message:
            'Tài khoản Auth chưa được liên kết với hồ sơ FinTrust đang hoạt động.',
        },
      };
    }

    let matchedSession: V2Session | null = null;
    let matchedOrganization: V2Organization | null = null;

    const registered = loadRegisteredUsers();
    const foundRegistered = registered.find((u) => u.email === email);
    if (foundRegistered) {
      const digest = await digestSecret(`${email}:${input.password}`);
      if (digest !== foundRegistered.passwordDigest) {
        return {
          ok: false,
          error: {
            code: 'UNAUTHENTICATED',
            message: 'Email hoặc mật khẩu FinTrust không đúng.',
          },
        };
      }
      matchedSession = { ...foundRegistered.session };
      matchedOrganization = foundRegistered.organization;
    } else {
      const allSeeded: Array<{
        userId: string;
        displayName: string;
        email: string;
        role: V2Role;
        organizationId: string | null;
        organizationName: string;
        organizationStatus?: V2Organization['status'];
      }> = [
        ...getWebSampleAccounts().map((a, idx) => ({
          ...a,
          userId:
            BASE_WEB_SAMPLE_ACCOUNTS[idx]?.userId ??
            makeFixtureId('user-seed'),
        })),
        {
          userId: BORROWER_FIXTURE_SAMPLE.userId,
          displayName: BORROWER_FIXTURE_SAMPLE.displayName,
          email: BORROWER_FIXTURE_SAMPLE.defaultEmail,
          role: BORROWER_FIXTURE_SAMPLE.role,
          organizationId: BORROWER_FIXTURE_SAMPLE.organizationId,
          organizationName: BORROWER_FIXTURE_SAMPLE.organizationName,
        },
      ];
      const foundSeeded = allSeeded.find((s) => s.email === email);
      if (!foundSeeded) {
        return {
          ok: false,
          error: {
            code: 'UNAUTHENTICATED',
            message: 'Email hoặc mật khẩu FinTrust không đúng.',
          },
        };
      }
      // Note: Pre-seeded fixture sample accounts do not store passwords in bundle;
      // any password passing schema validation (12..128 chars) creates a fixture session.
      matchedSession = {
        userId: foundSeeded.userId,
        displayName: foundSeeded.displayName,
        role: foundSeeded.role,
        organizationId: foundSeeded.organizationId,
        emailVerified: false,
      };
      if (foundSeeded.organizationId && foundSeeded.organizationStatus) {
        matchedOrganization = {
          id: foundSeeded.organizationId,
          name: foundSeeded.organizationName,
          status: foundSeeded.organizationStatus,
        };
      }
    }

    clearUserScopedCaches({
      broadcast: false,
    });

    const token = makeFixtureToken();
    const expiresAt = new Date(Date.now() + DEFAULT_TOKEN_TTL_MS).toISOString();
    const tokens = loadIssuedTokens();
    tokens[token] = {
      token,
      userId: matchedSession.userId,
      expiresAt,
      revokedAt: null,
      session: matchedSession,
    };
    saveIssuedTokens(tokens);

    writeStoredAuthToken({
      token,
      expiresAt,
      userId: matchedSession.userId,
    });
    writeUserWorkspaceCache({
      userId: matchedSession.userId,
      role: matchedSession.role,
      organization: matchedOrganization,
      updatedAt: new Date().toISOString(),
    });
    broadcastV2AuthEvent({
      type: 'USER_CHANGED',
      userId: matchedSession.userId,
      at: Date.now(),
    });

    return {
      ok: true,
      data: {
        token,
        expiresAt,
        session: matchedSession,
      },
    };
  },

  async getSession(): Promise<V2Result<V2Session | null>> {
    const stored = readStoredAuthToken();
    if (!stored) {
      return { ok: true, data: null };
    }
    if (isTimestampExpired(stored.expiresAt)) {
      clearUserScopedCaches({
        broadcast: true,
        reason: 'EXPIRED',
        nextUserId: null,
      });
      return {
        ok: false,
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        },
      };
    }

    const tokens = loadIssuedTokens();
    const record = tokens[stored.token];
    if (!record || record.revokedAt || isTimestampExpired(record.expiresAt)) {
      clearUserScopedCaches({
        broadcast: true,
        reason: 'EXPIRED',
        nextUserId: null,
      });
      return {
        ok: false,
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Phiên FinTrust đã đăng xuất, hết hạn hoặc bị thu hồi.',
        },
      };
    }

    return { ok: true, data: { ...record.session } };
  },

  async logout(): Promise<V2Result<null>> {
    const stored = readStoredAuthToken();
    if (stored) {
      const tokens = loadIssuedTokens();
      if (tokens[stored.token] && !tokens[stored.token].revokedAt) {
        tokens[stored.token].revokedAt = new Date().toISOString();
        saveIssuedTokens(tokens);
      }
    }
    clearUserScopedCaches({
      broadcast: true,
      reason: 'LOGOUT',
      nextUserId: null,
    });
    return { ok: true, data: null };
  },
};

export function resetFixtureAuthStorageForTest(): void {
  const storage = ss();
  if (!storage) return;
  storage.removeItem(FIXTURE_USERS_STORAGE_KEY);
  storage.removeItem(FIXTURE_TOKENS_STORAGE_KEY);
}
