import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompareProvider } from '../../context/CompareContext';
import { SessionProvider } from '../../context/SessionContext';
import { ToastProvider } from '../../context/ToastContext';
import { HomePage } from '../../pages/public/HomePage';
import { NotFoundPage } from '../../pages/NotFoundPage';
import { LoginPage } from '../../pages/auth/LoginPage';
import { RegisterOrganizationPage } from '../../pages/auth/RegisterOrganizationPage';
import { LenderWorkspacePage } from '../../pages/portal/PortalWorkspaces';
import { v2HttpAuthClient } from '../v2AuthClient';
import {
  FIXTURE_UNLINKED_AUTH_EMAIL,
  getWebSampleAccounts,
  resetFixtureAuthStorageForTest,
  v2AuthFixture,
} from '../v2AuthFixture';
import {
  canRoleAccessPath,
  resolvePostLoginPath,
} from '../v2AuthNavigation';
import {
  V2_COMPARE_CACHE_KEY,
  V2_EXPIRES_AT_KEY,
  V2_LEGACY_API_SESSION_KEY,
  V2_TOKEN_KEY,
  V2_USER_CACHE_PREFIX,
  readUserWorkspaceCache,
  writeUserWorkspaceCache,
} from '../v2SessionCache';

function installMemoryStorages() {
  const createStore = () => {
    const map = new Map<string, string>();
    return {
      get length() {
        return map.size;
      },
      key: (index: number) => Array.from(map.keys())[index] ?? null,
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, String(v));
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
      clear: () => {
        map.clear();
      },
      _map: map,
    };
  };

  const ss = createStore();
  const ls = createStore();

  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: ss,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: ls,
  });

  return { ss, ls };
}

describe('fintrust-v0.2-auth.1 Web client, fixture, and role routing', () => {
  beforeEach(() => {
    installMemoryStorages();
    resetFixtureAuthStorageForTest();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('registers lender owner -> DRAFT org, logs in, reloads session, and rejects privileged role / duplicates', async () => {
    const badRole = await v2AuthFixture.register({
      // @ts-expect-error testing runtime rejection of privileged role
      kind: 'PLATFORM_ADMIN',
      credentials: {
        email: 'bad-role@gmail.com',
        password: 'ValidPassword!123',
      },
      displayName: 'Invalid Admin',
    });
    expect(badRole.ok).toBe(false);
    if (!badRole.ok) {
      expect(badRole.error.code).toBe('VALIDATION');
    }

    const reg = await v2AuthFixture.register({
      kind: 'LENDER',
      credentials: {
        email: 'owner.alpha@gmail.com',
        password: 'FinTrustOwner!1234',
      },
      displayName: 'Owner Alpha',
      organizationName: 'Alpha Bank Demo',
      organizationKind: 'BANK',
    });
    expect(reg.ok).toBe(true);
    if (reg.ok) {
      expect(reg.data.role).toBe('LENDER_OWNER');
      expect(reg.data.organization?.status).toBe('DRAFT');
    }

    const dup = await v2AuthFixture.register({
      kind: 'LENDER',
      credentials: {
        email: 'owner.alpha@gmail.com',
        password: 'FinTrustOwner!1234',
      },
      displayName: 'Duplicate Alpha',
      organizationName: 'Dup Bank',
      organizationKind: 'BANK',
    });
    expect(dup.ok).toBe(false);
    if (!dup.ok) {
      expect(dup.error.code).toBe('CONFLICT');
    }

    const wrongPw = await v2AuthFixture.login({
      email: 'owner.alpha@gmail.com',
      password: 'WrongPassword!1234',
    });
    expect(wrongPw.ok).toBe(false);
    if (!wrongPw.ok) {
      expect(wrongPw.error.code).toBe('UNAUTHENTICATED');
    }

    const loginRes = await v2AuthFixture.login({
      email: 'owner.alpha@gmail.com',
      password: 'FinTrustOwner!1234',
    });
    expect(loginRes.ok).toBe(true);
    if (loginRes.ok) {
      expect(loginRes.data.session.role).toBe('LENDER_OWNER');
      expect(loginRes.data.session.emailVerified).toBe(false);
      expect(sessionStorage.getItem(V2_TOKEN_KEY)).toBe(loginRes.data.token);
    }

    // Simulated F5 reload -> getSession validates token and restores session
    const reloaded = await v2AuthFixture.getSession();
    expect(reloaded.ok).toBe(true);
    if (reloaded.ok) {
      expect(reloaded.data?.displayName).toBe('Owner Alpha');
      expect(reloaded.data?.role).toBe('LENDER_OWNER');
    }
  });

  it('expires tokens cleanly, rejects unlinked subjects (403), and clears cache on logout & user change', async () => {
    const unlinked = await v2AuthFixture.login({
      email: FIXTURE_UNLINKED_AUTH_EMAIL,
      password: 'ValidPassword!123',
    });
    expect(unlinked.ok).toBe(false);
    if (!unlinked.ok) {
      expect(unlinked.error.code).toBe('FORBIDDEN');
    }

    const samples = getWebSampleAccounts();
    expect(samples.length).toBeGreaterThanOrEqual(4);
    for (const sample of samples) {
      expect(sample.role).not.toBe('BORROWER');
      expect('password' in sample).toBe(false);
      expect(sample.email.endsWith('@gmail.com')).toBe(true);
    }

    const adminSample = samples.find((s) => s.role === 'PLATFORM_ADMIN')!;
    const adminLogin = await v2AuthFixture.login({
      email: adminSample.email,
      password: 'DemoAdminPassword!123',
    });
    expect(adminLogin.ok).toBe(true);
    if (!adminLogin.ok) return;

    // Seed per-user & compare caches for User A
    sessionStorage.setItem(V2_COMPARE_CACHE_KEY, JSON.stringify(['pkg-1']));
    sessionStorage.setItem(V2_LEGACY_API_SESSION_KEY, 'stale-legacy-token');
    writeUserWorkspaceCache({
      userId: adminLogin.data.session.userId,
      role: 'PLATFORM_ADMIN',
      organization: { id: 'org-secret', name: 'Private Admin Cache', status: 'ACTIVE' },
      updatedAt: new Date().toISOString(),
    });

    // Simulate expired token
    sessionStorage.setItem(V2_EXPIRES_AT_KEY, new Date(Date.now() - 1000).toISOString());
    const expiredCheck = await v2AuthFixture.getSession();
    expect(expiredCheck.ok).toBe(false);
    if (!expiredCheck.ok) {
      expect(expiredCheck.error.code).toBe('UNAUTHENTICATED');
    }
    expect(sessionStorage.getItem(V2_TOKEN_KEY)).toBeNull();
    expect(sessionStorage.getItem(V2_COMPARE_CACHE_KEY)).toBeNull();
    expect(sessionStorage.getItem(V2_LEGACY_API_SESSION_KEY)).toBeNull();
    expect(readUserWorkspaceCache(adminLogin.data.session.userId)).toBeNull();

    // Sign in again then switch directly to User B -> User A cache must not exist
    await v2AuthFixture.login({
      email: adminSample.email,
      password: 'DemoAdminPassword!123',
    });
    const oldToken = sessionStorage.getItem(V2_TOKEN_KEY)!;

    await v2AuthFixture.logout();
    expect(sessionStorage.getItem(V2_TOKEN_KEY)).toBeNull();

    // Replaying revoked token fails with 401
    sessionStorage.setItem(V2_TOKEN_KEY, oldToken);
    const replay = await v2AuthFixture.getSession();
    expect(replay.ok).toBe(false);

    const staffSample = samples.find((s) => s.role === 'LENDER_STAFF')!;
    const staffLogin = await v2AuthFixture.login({
      email: staffSample.email,
      password: 'DemoStaffPassword!123',
    });
    expect(staffLogin.ok).toBe(true);
    expect(
      sessionStorage.getItem(`${V2_USER_CACHE_PREFIX}${adminLogin.data.session.userId}`),
    ).toBeNull();
  });

  it('routes strictly according to server session role and guards restricted URLs', () => {
    expect(resolvePostLoginPath('PLATFORM_ADMIN', '/lender/staff')).toBe('/admin');
    expect(resolvePostLoginPath('PLATFORM_ADMIN', '/admin/organizations')).toBe(
      '/admin/organizations',
    );
    expect(resolvePostLoginPath('LENDER_OWNER', '/admin')).toBe('/lender');
    expect(resolvePostLoginPath('LENDER_OWNER', '/lender/staff')).toBe('/lender/staff');
    expect(resolvePostLoginPath('LENDER_STAFF', '/lender/staff')).toBe('/lender');
    expect(resolvePostLoginPath('LENDER_STAFF', '/lender/applications')).toBe(
      '/lender/applications',
    );
    expect(resolvePostLoginPath('BORROWER', '/lender')).toBe('/account');

    expect(canRoleAccessPath('LENDER_STAFF', '/lender/organization')).toBe(false);
    expect(canRoleAccessPath('LENDER_STAFF', '/lender/packages/new')).toBe(false);
    expect(canRoleAccessPath('LENDER_OWNER', '/admin/monitoring')).toBe(false);
    expect(canRoleAccessPath('PLATFORM_ADMIN', '/lender')).toBe(false);
    expect(canRoleAccessPath('BORROWER', '/admin')).toBe(false);
    expect(canRoleAccessPath('BORROWER', '/account')).toBe(true);
  });

  it('wires v2HttpAuthClient strictly to /api/v2/auth/* with no extra properties or leaked tokens on outage', async () => {
    const fetchMock = vi
      .fn()
      // 1. register
      .mockResolvedValueOnce({
        status: 201,
        json: async () => ({
          ok: true,
          data: {
            userId: 'user-pg-1',
            kind: 'LENDER',
            role: 'LENDER_OWNER',
            organization: { id: 'org-pg-1', name: 'Ngân hàng Test', status: 'DRAFT' },
          },
        }),
      })
      // 2. login
      .mockResolvedValueOnce({
        status: 200,
        json: async () => ({
          ok: true,
          data: {
            token: 'jwt-supabase-1',
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
            session: {
              userId: 'user-pg-1',
              displayName: 'Owner PG',
              role: 'LENDER_OWNER',
              organizationId: 'org-pg-1',
              emailVerified: false,
            },
          },
        }),
      })
      // 3. session
      .mockResolvedValueOnce({
        status: 200,
        json: async () => ({
          ok: true,
          data: {
            userId: 'user-pg-1',
            displayName: 'Owner PG',
            role: 'LENDER_OWNER',
            organizationId: 'org-pg-1',
            emailVerified: false,
          },
        }),
      })
      // 4. logout even if backend returns 503 outage must wipe client token/cache
      .mockResolvedValueOnce({
        status: 503,
        json: async () => ({
          ok: false,
          error: { code: 'TEMPORARILY_UNAVAILABLE', message: 'Upstream down' },
        }),
      });

    vi.stubGlobal('fetch', fetchMock);

    const regRes = await v2HttpAuthClient.register({
      kind: 'LENDER',
      credentials: { email: 'Owner.PG@GMAIL.COM ', password: 'FinTrustPassword!123' },
      displayName: 'Owner PG',
      organizationName: 'Ngân hàng Test',
      organizationKind: 'BANK',
    });
    expect(regRes.ok).toBe(true);
    const [regUrl, regInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(regUrl).toBe('/api/v2/auth/register');
    expect((regInit.headers as Headers).get('Authorization')).toBeNull();
    expect(JSON.parse(String(regInit.body))).toEqual({
      kind: 'LENDER',
      credentials: { email: 'owner.pg@gmail.com', password: 'FinTrustPassword!123' },
      displayName: 'Owner PG',
      organizationName: 'Ngân hàng Test',
      organizationKind: 'BANK',
    });

    const loginRes = await v2HttpAuthClient.login({
      email: 'Owner.PG@gmail.com',
      password: 'FinTrustPassword!123',
    });
    expect(loginRes.ok).toBe(true);
    const [loginUrl, loginInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(loginUrl).toBe('/api/v2/auth/login');
    expect((loginInit.headers as Headers).get('Authorization')).toBeNull();
    expect(JSON.parse(String(loginInit.body))).toEqual({
      email: 'owner.pg@gmail.com',
      password: 'FinTrustPassword!123',
    });
    expect(sessionStorage.getItem(V2_TOKEN_KEY)).toBe('jwt-supabase-1');

    const sessRes = await v2HttpAuthClient.getSession();
    expect(sessRes.ok).toBe(true);
    const [sessUrl, sessInit] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(sessUrl).toBe('/api/v2/auth/session');
    expect((sessInit.headers as Headers).get('Authorization')).toBe('Bearer jwt-supabase-1');

    await v2HttpAuthClient.logout();
    expect(fetchMock.mock.calls[3][0]).toBe('/api/v2/auth/logout');
    expect(sessionStorage.getItem(V2_TOKEN_KEY)).toBeNull();
    expect(readUserWorkspaceCache('user-pg-1')).toBeNull();
  });

  it('renders clean Login, Register, and unauthenticated Portal guard markup without role picker or phase labels', () => {
    const loginHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/login']}>
        <ToastProvider>
          <SessionProvider>
            <CompareProvider>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
              </Routes>
            </CompareProvider>
          </SessionProvider>
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(loginHtml).toContain('Đăng nhập FinTrust');
    expect(loginHtml).not.toContain('Chọn nhanh tài khoản theo vai trò');
    expect(loginHtml).not.toContain('FinTrust Admin');
    expect(loginHtml).not.toContain('user-borrower-1+demo@gmail.com');
    expect(loginHtml).not.toContain('Chọn phiên');
    expect(loginHtml).not.toContain('Reset Demo');
    expect(loginHtml).not.toContain('Phase 03');

    const registerHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/register']}>
        <ToastProvider>
          <SessionProvider>
            <CompareProvider>
              <Routes>
                <Route path="/register" element={<RegisterOrganizationPage />} />
              </Routes>
            </CompareProvider>
          </SessionProvider>
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(registerHtml).toContain('Đăng ký đối tác cho vay');
    expect(registerHtml).toContain('Tạo tài khoản tổ chức');
    expect(registerHtml).toContain('Xác thực email công ty');
    expect(registerHtml.indexOf('Quy trình kích hoạt tổ chức')).toBeGreaterThan(registerHtml.indexOf('</form>'));
    expect(registerHtml).not.toContain('value="PLATFORM_ADMIN"');
    expect(registerHtml).not.toContain('value="LENDER_MANAGER"');
    expect(registerHtml).not.toContain('value="LENDER_STAFF"');

    const homeHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/']}>
        <ToastProvider>
          <SessionProvider>
            <CompareProvider>
              <Routes>
                <Route path="/" element={<HomePage />} />
              </Routes>
            </CompareProvider>
          </SessionProvider>
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(homeHtml).toContain('href="/login"');
    expect(homeHtml).toContain('href="/register"');
    expect(homeHtml).not.toContain('href="/demo"');
    expect(homeHtml).not.toContain('Prototype v0.1');

    const notFoundHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/unknown']}>
        <ToastProvider>
          <SessionProvider>
            <CompareProvider>
              <NotFoundPage />
            </CompareProvider>
          </SessionProvider>
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(notFoundHtml).toContain('href="/login"');
    expect(notFoundHtml).not.toContain('href="/demo"');

    const unauthPortalHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/lender']}>
        <ToastProvider>
          <SessionProvider>
            <CompareProvider>
              <Routes>
                <Route path="/login" element={<div>REDIRECTED_TO_LOGIN</div>} />
                <Route
                  path="/lender"
                  element={<LenderWorkspacePage section="overview" />}
                />
              </Routes>
            </CompareProvider>
          </SessionProvider>
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(unauthPortalHtml).not.toContain('Không gian Tổ chức cho vay');
  });
});
