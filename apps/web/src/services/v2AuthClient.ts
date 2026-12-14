import type {
  AuthV2TransportMode,
  V2Credentials,
  V2HealthStatus,
  V2LoginResponse,
  V2RegisterInput,
  V2Registration,
  V2Result,
  V2SampleAccount,
  V2Session,
} from '../types/v2Auth';
import {
  getWebSampleAccounts,
  hasCustomSampleEmails,
  v2AuthFixture,
} from './v2AuthFixture';
import { normalizeGmail } from './v2AuthValidation';
import {
  broadcastV2AuthEvent,
  clearUserScopedCaches,
  isTimestampExpired,
  purgeForeignUserCaches,
  readStoredAuthToken,
  writeStoredAuthToken,
  writeUserWorkspaceCache,
} from './v2SessionCache';

export const BEFORE_V2_LOGOUT = 'fintrust-v2-before-logout';

async function flushBeforeLogout() {
  if (typeof window === 'undefined') return;
  const pending: Promise<void>[] = [];
  window.dispatchEvent(new CustomEvent(BEFORE_V2_LOGOUT, {
    detail: (operation: Promise<void>) => pending.push(operation),
  }));
  if (!pending.length) return;
  let fallback: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.allSettled(pending),
      new Promise<void>(resolve => { fallback = setTimeout(resolve, 1200); }),
    ]);
  } finally {
    clearTimeout(fallback);
  }
}

export function getAuthV2Mode(): AuthV2TransportMode {
  try {
    if (import.meta.env.VITE_FINTRUST_AUTH_MODE === 'api') {
      return 'api';
    }
  } catch {
    // Fall back to fixture when Vite env is unavailable
  }
  return 'fixture';
}

export async function httpRequestV2<T>(
  path: string,
  {
    method = 'GET',
    body,
    token,
    idempotencyKey,
    signal,
    keepalive,
  }: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT';
    body?: object;
    token?: string;
    idempotencyKey?: string;
    signal?: AbortSignal;
    keepalive?: boolean;
  } = {},
): Promise<{ status: number; result: V2Result<T> }> {
  const headers = new Headers({
    Accept: 'application/json',
  });
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (idempotencyKey) {
    headers.set('Idempotency-Key', idempotencyKey);
  }
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    const response = await fetch(`/api/v2${path}`, {
      method,
      headers,
      cache: 'no-store',
      signal,
      keepalive,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const parsed = (await response.json()) as unknown;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !('ok' in parsed) ||
      typeof (parsed as { ok: unknown }).ok !== 'boolean'
    ) {
      return {
        status: response.status || 503,
        result: {
          ok: false,
          error: {
            code: 'TEMPORARILY_UNAVAILABLE',
            message:
              'Phản hồi từ máy chủ FinTrust Auth không đúng định dạng hợp đồng.',
          },
        },
      };
    }
    return { status: response.status, result: parsed as V2Result<T> };
  } catch {
    return {
      status: 503,
      result: {
        ok: false,
        error: {
          code: 'TEMPORARILY_UNAVAILABLE',
          message:
            'Không kết nối được máy chủ FinTrust Auth. Vui lòng thử lại.',
        },
      },
    };
  }
}

export const v2HttpAuthClient = {
  async health(): Promise<V2Result<V2HealthStatus>> {
    const { result } = await httpRequestV2<V2HealthStatus>('/health', {
      method: 'GET',
    });
    return result;
  },

  async register(input: V2RegisterInput): Promise<V2Result<V2Registration>> {
    const payload =
      input.kind === 'LENDER'
        ? {
            kind: 'LENDER' as const,
            credentials: {
              email: normalizeGmail(input.credentials.email),
              password: input.credentials.password,
            },
            displayName: input.displayName.trim(),
            organizationName: input.organizationName.trim(),
            organizationKind: input.organizationKind,
          }
        : {
            kind: 'BORROWER' as const,
            credentials: {
              email: normalizeGmail(input.credentials.email),
              password: input.credentials.password,
            },
            displayName: input.displayName.trim(),
          };

    const { result } = await httpRequestV2<V2Registration>('/auth/register', {
      method: 'POST',
      body: payload,
    });
    return result;
  },

  async login(input: V2Credentials): Promise<V2Result<V2LoginResponse>> {
    const payload = {
      email: normalizeGmail(input.email),
      password: input.password,
    };
    const { result } = await httpRequestV2<V2LoginResponse>('/auth/login', {
      method: 'POST',
      body: payload,
    });

    if (!result.ok) {
      return result;
    }

    clearUserScopedCaches({ broadcast: false });
    writeStoredAuthToken({
      token: result.data.token,
      expiresAt: result.data.expiresAt,
      userId: result.data.session.userId,
    });
    writeUserWorkspaceCache({
      userId: result.data.session.userId,
      role: result.data.session.role,
      organization: null,
      updatedAt: new Date().toISOString(),
    });
    broadcastV2AuthEvent({
      type: 'USER_CHANGED',
      userId: result.data.session.userId,
      at: Date.now(),
    });

    return result;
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

    const { status, result } = await httpRequestV2<V2Session>('/auth/session', {
      method: 'GET',
      token: stored.token,
    });

    const latest = readStoredAuthToken();
    if (!latest || latest.token !== stored.token) {
      return { ok: true, data: null };
    }

    if (!result.ok) {
      if (
        status === 401 ||
        status === 403 ||
        result.error.code === 'UNAUTHENTICATED' ||
        result.error.code === 'FORBIDDEN'
      ) {
        clearUserScopedCaches({
          broadcast: true,
          reason: status === 401 ? 'EXPIRED' : 'LOGOUT',
          nextUserId: null,
        });
      }
      return result;
    }

    purgeForeignUserCaches(result.data.userId);
    return result;
  },

  async logout(): Promise<V2Result<null>> {
    const stored = readStoredAuthToken();
    let result: V2Result<null> = { ok: true, data: null };

    if (stored?.token) {
      await flushBeforeLogout();
      const response = await httpRequestV2<null>('/auth/logout', {
        method: 'POST',
        token: stored.token,
      });
      result = response.result;
    }

    clearUserScopedCaches({
      broadcast: true,
      reason: 'LOGOUT',
      nextUserId: null,
    });
    return result;
  },
};

export function createV2AuthClient(mode: AuthV2TransportMode = getAuthV2Mode()) {
  const driver = mode === 'api' ? v2HttpAuthClient : v2AuthFixture;
  return {
    mode,
    health: async (): Promise<V2Result<V2HealthStatus>> =>
      mode === 'api'
        ? v2HttpAuthClient.health()
        : {
            ok: true,
            data: {
              status: 'ok',
              mode: 'fixture',
              contractVersion: 'fintrust-v0.2-auth.1',
            },
          },
    register: (input: V2RegisterInput) => driver.register(input),
    login: (input: V2Credentials) => driver.login(input),
    getSession: () => driver.getSession(),
    logout: () => driver.logout(),
    listSampleAccounts: (): V2SampleAccount[] => getWebSampleAccounts(),
    hasCustomSampleEmails: (): boolean => hasCustomSampleEmails(),
  };
}

export const v2AuthClient = createV2AuthClient();
