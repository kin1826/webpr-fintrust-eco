import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(scriptDir, '..');

function arg(flag, fallback = null) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const apiTarget =
  arg('--api-target', process.env.FINTRUST_V2_API_TARGET) ||
  'http://127.0.0.1:4421';
const webPort = Number(arg('--web-port', process.env.FINTRUST_WEB_SMOKE_PORT || '5179'));
const accountsFile = arg('--accounts', process.env.FINTRUST_DEMO_ACCOUNTS_FILE || null);
const useDevAutofill = process.argv.includes('--use-dev-autofill');
const registerEmail = arg('--register-email', process.env.FINTRUST_SMOKE_REGISTER_EMAIL || null);
const registerFromAccounts = process.argv.includes('--register-from-accounts');
const registerPassword =
  arg('--register-password', process.env.FINTRUST_SMOKE_REGISTER_PASSWORD || null) ||
  `FinTrustWeb!${randomBytes(8).toString('hex')}`;
const allowBlocked = process.argv.includes('--allow-blocked');

const ROLE_ROSTER = [
  { fixtureKey: 'user-admin', expectedRole: 'PLATFORM_ADMIN', envPrefix: 'ADMIN' },
  { fixtureKey: 'user-hd-owner', expectedRole: 'LENDER_OWNER', envPrefix: 'OWNER' },
  { fixtureKey: 'user-hd-manager', expectedRole: 'LENDER_MANAGER', envPrefix: 'MANAGER' },
  { fixtureKey: 'user-hd-staff', expectedRole: 'LENDER_STAFF', envPrefix: 'STAFF' },
];

function canRoleAccessPath(role, pathname) {
  if (pathname.startsWith('/admin')) return role === 'PLATFORM_ADMIN';
  if (pathname.startsWith('/lender')) {
    if (!['LENDER_OWNER', 'LENDER_MANAGER', 'LENDER_STAFF'].includes(role)) return false;
    if (
      role === 'LENDER_STAFF' &&
      (pathname.startsWith('/lender/staff') ||
        pathname.startsWith('/lender/organization') ||
        pathname.startsWith('/lender/packages/new'))
    ) {
      return false;
    }
    return true;
  }
  if (pathname.startsWith('/account')) return role === 'BORROWER';
  return true;
}

async function parseAccountsFile(filePath) {
  const text = await readFile(path.resolve(process.cwd(), filePath), 'utf8');
  const map = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trimStart().startsWith('|')) continue;
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim().replace(/^`|`$/g, ''));
    if (cells.length < 4) continue;
    const fixtureKey = cells[0];
    const email = cells[2].toLowerCase();
    const password = cells[3];
    if (ROLE_ROSTER.some((r) => r.fixtureKey === fixtureKey) && email && password) {
      map.set(fixtureKey, { email, password });
    }
  }
  return map;
}

async function loadRoleCredentials() {
  const fromFile = accountsFile ? await parseAccountsFile(accountsFile) : new Map();
  const resolved = [];
  for (const entry of ROLE_ROSTER) {
    const envEmail = process.env[`FINTRUST_SMOKE_${entry.envPrefix}_EMAIL`];
    const envPassword = process.env[`FINTRUST_SMOKE_${entry.envPrefix}_PASSWORD`];
    const fileEntry = fromFile.get(entry.fixtureKey);
    const email = envEmail || fileEntry?.email || null;
    const password = envPassword || fileEntry?.password || null;
    if (email && password) {
      resolved.push({ ...entry, email, password });
    }
  }
  return resolved;
}

async function apiRequest(base, method, route, { token, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${base}/api/v2${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

const viteBase = `http://127.0.0.1:${webPort}`;
const vite = spawn(
  'npx',
  ['vite', '--port', String(webPort), '--strictPort', '--host', '127.0.0.1'],
  {
    cwd: webDir,
    env: {
      ...process.env,
      VITE_FINTRUST_AUTH_MODE: 'api',
      FINTRUST_V2_API_TARGET: apiTarget,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);

let viteLogs = '';
vite.stdout.on('data', (d) => {
  viteLogs += d.toString();
});
vite.stderr.on('data', (d) => {
  viteLogs += d.toString();
});

try {
  let ready = false;
  for (let i = 0; i < 60; i += 1) {
    if (vite.exitCode !== null) {
      throw new Error(`Vite exited prematurely: ${viteLogs}`);
    }
    try {
      const r = await fetch(`${viteBase}/login`);
      if (r.status === 200) {
        ready = true;
        break;
      }
    } catch {
      // keep waiting
    }
    await delay(100);
  }
  assert.ok(ready, `Vite failed to listen on ${viteBase}: ${viteLogs}`);

  // 1. Verify Web SPA routes return 200 with #root
  for (const route of ['/', '/login', '/register', '/lender', '/admin', '/account']) {
    const htmlRes = await fetch(`${viteBase}${route}`);
    const html = await htmlRes.text();
    assert.equal(htmlRes.status, 200, `Expected 200 on ${route}`);
    assert.ok(html.includes('<div id="root">'), `Missing #root on ${route}`);
  }

  // 2. Verify live /api/v2 health & unauthenticated contract via Web Vite proxy
  const health = await apiRequest(viteBase, 'GET', '/health');
  assert.equal(health.status, 200, `GET /api/v2/health failed: ${JSON.stringify(health)}`);
  assert.equal(health.json?.ok, true);
  assert.equal(health.json?.data?.mode, 'postgres');
  assert.equal(health.json?.data?.contractVersion, 'fintrust-v0.2-auth.1');

  const noTokenSession = await apiRequest(viteBase, 'GET', '/auth/session');
  assert.equal(noTokenSession.status, 401);
  assert.equal(noTokenSession.json?.error?.code, 'UNAUTHENTICATED');

  const bogusTokenSession = await apiRequest(viteBase, 'GET', '/auth/session', {
    token: 'invalid-token-smoke-check',
  });
  assert.equal(bogusTokenSession.status, 401);

  const noTokenLogout = await apiRequest(viteBase, 'POST', '/auth/logout');
  assert.equal(noTokenLogout.status, 401);

  const badLogin = await apiRequest(viteBase, 'POST', '/auth/login', {
    body: { email: 'not-gmail@example.invalid', password: 'short' },
  });
  assert.equal(badLogin.status, 422);
  assert.equal(badLogin.json?.error?.code, 'VALIDATION');

  // Non-destructive probe for Auth signup readiness + privileged-role rejection
  const adminSelfReg = await apiRequest(viteBase, 'POST', '/auth/register', {
    body: {
      kind: 'PLATFORM_ADMIN',
      credentials: { email: 'blocked-admin-probe@gmail.com', password: registerPassword },
      displayName: 'Invalid Admin',
    },
  });

  if (adminSelfReg.status === 503 && adminSelfReg.json?.error?.code === 'TEMPORARILY_UNAVAILABLE') {
    const summary = {
      ok: true,
      authReady: false,
      status: 'BLOCKED_WAITING_BACKEND_AUTH_READY',
      apiTarget,
      webProxyBase: viteBase,
      preflight: {
        spaRoutes: 'PASS (6/6)',
        health: health.json.data,
        unauthenticatedSession: 401,
        invalidBearerSession: 401,
        unauthenticatedLogout: 401,
        invalidLoginValidation: 422,
        registerReadinessProbe: {
          status: adminSelfReg.status,
          code: adminSelfReg.json.error.code,
          message: adminSelfReg.json.error.message,
        },
      },
    };
    console.log(JSON.stringify(summary, null, 2));
    if (!allowBlocked) {
      process.exitCode = 2;
    }
  } else {
    assert.equal(adminSelfReg.status, 422, `Expected 422 on PLATFORM_ADMIN register, got ${adminSelfReg.status}`);

    const roleChecks = [];
    let roleCreds = await loadRoleCredentials();
    let devAutofillSwitchVerified = null;

    if (useDevAutofill) {
      const devRes = await fetch(`${viteBase}/__fintrust_dev/demo-accounts`, {
        headers: { Accept: 'application/json' },
      });
      assert.equal(devRes.status, 200, 'Dev autofill middleware must return 200');
      const devJson = await devRes.json();
      assert.equal(devJson?.ok, true);
      assert.equal(devJson?.data?.configured, true, 'Local demo accounts config must be loaded in dev');
      const devAccounts = devJson.data.accounts;

      // Verify Admin, Owner, Manager, Staff all have distinct local email & password
      const adminEntry = devAccounts['user-admin'];
      const ownerEntry = devAccounts['user-hd-owner'];
      const managerEntry = devAccounts['user-hd-manager'];
      const staffEntry = devAccounts['user-hd-staff'];
      assert.ok(adminEntry?.email && adminEntry?.password, 'Admin dev autofill missing');
      assert.ok(ownerEntry?.email && ownerEntry?.password, 'Owner dev autofill missing');
      assert.ok(managerEntry?.email && managerEntry?.password, 'Manager dev autofill missing');
      assert.ok(staffEntry?.email && staffEntry?.password, 'Staff dev autofill missing');

      // Consecutive selection check: switching Admin -> Owner -> Manager -> Staff replaces BOTH email & password
      assert.notEqual(adminEntry.email, ownerEntry.email);
      assert.notEqual(adminEntry.password, ownerEntry.password);
      assert.notEqual(ownerEntry.email, managerEntry.email);
      assert.notEqual(ownerEntry.password, managerEntry.password);
      assert.notEqual(managerEntry.email, staffEntry.email);
      assert.notEqual(managerEntry.password, staffEntry.password);
      assert.equal('user-borrower-1' in devAccounts, false, 'Web dev autofill must exclude Borrower accounts');

      devAutofillSwitchVerified = {
        configured: true,
        webAccountCount: Object.keys(devAccounts).length,
        distinctEmailAndPasswordPairs: 4,
      };

      if (roleCreds.length === 0) {
        roleCreds = ROLE_ROSTER.map((entry) => ({
          ...entry,
          email: devAccounts[entry.fixtureKey].email,
          password: devAccounts[entry.fixtureKey].password,
        }));
      }
    }

    let previousUserId = null;

    for (const item of roleCreds) {
      const wrongPwRole = await apiRequest(viteBase, 'POST', '/auth/login', {
        body: { email: item.email, password: 'WrongPassword!123456' },
      });
      assert.equal(wrongPwRole.status, 401, `Wrong password for ${item.fixtureKey} must return 401`);

      const loginRes = await apiRequest(viteBase, 'POST', '/auth/login', {
        body: { email: item.email, password: item.password },
      });
      assert.equal(
        loginRes.status,
        200,
        `Login failed for ${item.fixtureKey} (${item.expectedRole}): ${JSON.stringify(loginRes.json)}`,
      );
      const { token, expiresAt, session } = loginRes.json.data;
      assert.ok(token && expiresAt);
      assert.equal(session.role, item.expectedRole);
      assert.equal(session.emailVerified, false);
      if (previousUserId) {
        assert.notEqual(session.userId, previousUserId, 'Account switch must produce a different userId');
      }
      previousUserId = session.userId;

      const sessRes = await apiRequest(viteBase, 'GET', '/auth/session', { token });
      assert.equal(sessRes.status, 200);
      assert.equal(sessRes.json.data.userId, session.userId);
      assert.equal(sessRes.json.data.role, item.expectedRole);

      // Verify Web route guard matrix for this real DB-derived role
      if (item.expectedRole === 'PLATFORM_ADMIN') {
        assert.equal(canRoleAccessPath(session.role, '/admin'), true);
        assert.equal(canRoleAccessPath(session.role, '/lender'), false);
      } else if (item.expectedRole === 'LENDER_STAFF') {
        assert.equal(canRoleAccessPath(session.role, '/lender/applications'), true);
        assert.equal(canRoleAccessPath(session.role, '/lender/staff'), false);
        assert.equal(canRoleAccessPath(session.role, '/lender/organization'), false);
        assert.equal(canRoleAccessPath(session.role, '/admin'), false);
      } else {
        assert.equal(canRoleAccessPath(session.role, '/lender'), true);
        assert.equal(canRoleAccessPath(session.role, '/lender/staff'), true);
        assert.equal(canRoleAccessPath(session.role, '/admin'), false);
      }

      const logoutRes = await apiRequest(viteBase, 'POST', '/auth/logout', { token });
      assert.equal(logoutRes.status, 200);

      const afterLogout = await apiRequest(viteBase, 'GET', '/auth/session', { token });
      assert.equal(afterLogout.status, 401, `Revoked token for ${item.fixtureKey} must return 401`);

      roleChecks.push({
        fixtureKey: item.fixtureKey,
        role: session.role,
        organizationId: session.organizationId,
        wrongPassword: 401,
        login: 200,
        session: 200,
        logout: 200,
        revokedReplay: 401,
      });
    }

    let derivedRegisterEmail = registerEmail;
    if (!derivedRegisterEmail && registerFromAccounts) {
      const ownerCred = roleCreds.find((c) => c.fixtureKey === 'user-hd-owner') || roleCreds[0];
      if (ownerCred && ownerCred.email.endsWith('@gmail.com')) {
        const localPart = ownerCred.email.slice(0, -'@gmail.com'.length).split('+')[0];
        const tag = `web-owner-${Date.now().toString(36)}`;
        derivedRegisterEmail = `${localPart}+${tag}@gmail.com`;
      }
    }

    let registeredOwnerSummary = null;
    if (derivedRegisterEmail) {
      const regRes = await apiRequest(viteBase, 'POST', '/auth/register', {
        body: {
          kind: 'LENDER',
          credentials: { email: derivedRegisterEmail, password: registerPassword },
          displayName: 'Smoke Web Owner',
          organizationName: 'Ngân hàng Web Smoke',
          organizationKind: 'BANK',
        },
      });
      assert.equal(regRes.status, 201, `Register new owner failed: ${JSON.stringify(regRes.json)}`);
      assert.equal(regRes.json.data.role, 'LENDER_OWNER');
      assert.equal(regRes.json.data.organization?.status, 'DRAFT');

      const dupRes = await apiRequest(viteBase, 'POST', '/auth/register', {
        body: {
          kind: 'LENDER',
          credentials: { email: derivedRegisterEmail, password: registerPassword },
          displayName: 'Duplicate Owner',
          organizationName: 'Duplicate Bank',
          organizationKind: 'BANK',
        },
      });
      assert.equal(dupRes.status, 409);

      const wrongPw = await apiRequest(viteBase, 'POST', '/auth/login', {
        body: { email: derivedRegisterEmail, password: 'WrongPassword!123456' },
      });
      assert.equal(wrongPw.status, 401);

      const newOwnerLogin = await apiRequest(viteBase, 'POST', '/auth/login', {
        body: { email: derivedRegisterEmail, password: registerPassword },
      });
      assert.equal(newOwnerLogin.status, 200);
      const { token, session } = newOwnerLogin.json.data;
      assert.equal(session.role, 'LENDER_OWNER');
      assert.equal(session.organizationId, regRes.json.data.organization.id);
      assert.equal(session.emailVerified, false);

      const tenantProbe = await apiRequest(
        viteBase,
        'GET',
        '/auth/session?organizationId=08ee7e70-941f-55d6-89c9-1f0ae7eb62f6',
        { token },
      );
      assert.equal(tenantProbe.status, 200);
      assert.equal(tenantProbe.json.data.organizationId, session.organizationId);

      assert.equal(canRoleAccessPath(session.role, '/lender'), true);
      assert.equal(canRoleAccessPath(session.role, '/admin'), false);

      const outRes = await apiRequest(viteBase, 'POST', '/auth/logout', { token });
      assert.equal(outRes.status, 200);
      const replayRes = await apiRequest(viteBase, 'GET', '/auth/session', { token });
      assert.equal(replayRes.status, 401);

      registeredOwnerSummary = {
        userId: session.userId,
        role: session.role,
        organizationId: session.organizationId,
        organizationStatus: regRes.json.data.organization.status,
        duplicateEmail: 409,
        wrongPassword: 401,
        login: 200,
        sessionTenantLocked: 200,
        logout: 200,
        revokedReplay: 401,
      };
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          authReady: true,
          apiTarget,
          webProxyBase: viteBase,
          health: health.json.data,
          privilegedSelfRegisterBlocked: 422,
          devAutofillSwitchVerified,
          roleChecks,
          registeredOwner: registeredOwnerSummary,
        },
        null,
        2,
      ),
    );
  }
} finally {
  vite.kill('SIGTERM');
}
