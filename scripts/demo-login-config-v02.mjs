import { readFile, mkdir, writeFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const api = 'http://127.0.0.1:4421/api/v2';
const version = 'fintrust-v0.2-auth.1';
const fixtures = [
  ['user-borrower-1', 'Borrower 1', 'BORROWER'],
  ['user-borrower-2', 'Borrower 2', 'BORROWER'],
  ['user-hd-owner', 'Hải Đăng · Owner', 'LENDER_OWNER'],
  ['user-hd-manager', 'Hải Đăng · Manager', 'LENDER_MANAGER'],
  ['user-hd-staff', 'Hải Đăng · Staff', 'LENDER_STAFF'],
  ['user-admin', 'FinTrust · Admin', 'PLATFORM_ADMIN'],
  ['user-ma-owner', 'Mộc Ánh · Owner', 'LENDER_OWNER'],
  ['user-vs-owner', 'Vườn Sáng · Owner', 'LENDER_OWNER'],
  ['user-bm-owner', 'Bến Mây · Owner', 'LENDER_OWNER'],
  ['user-borrower-missing', 'Borrower thiếu dữ liệu', 'BORROWER']
];

function loadAccounts(ledger) {
  const rows = new Map();
  for (const line of ledger.split(/\r?\n/)) {
    if (!line.trimStart().startsWith('|')) continue;
    const [id, , email, password] = line.split('|').slice(1, -1)
      .map(cell => cell.trim().replace(/^`|`$/g, ''));
    if (!fixtures.some(([fixtureId]) => id === fixtureId)) continue;
    if (rows.has(id)) throw new Error(`Mapping trùng: ${id}`);
    if (!/^[a-z0-9._%+-]+@gmail\.com$/i.test(email || '') || !password) {
      throw new Error(`Thiếu email Gmail hoặc mật khẩu: ${id}`);
    }
    rows.set(id, { email: email.toLowerCase(), password });
  }
  const missing = fixtures.filter(([id]) => !rows.has(id)).map(([id]) => id);
  if (missing.length) throw new Error(`Thiếu mapping: ${missing.join(', ')}`);
  const accounts = fixtures.map(([id, label, role]) => ({ id, label, role, ...rows.get(id) }));
  if (new Set(accounts.map(({ email }) => email)).size !== accounts.length) {
    throw new Error('Có email đăng nhập dùng chung giữa các fixture');
  }
  return accounts;
}

async function exportAccounts(directory, accounts) {
  const root = new URL(`../${directory}/.local/`, import.meta.url);
  await mkdir(root, { recursive: true, mode: 0o700 });
  const destination = new URL('demo-accounts.v02.json', root);
  const temporary = new URL(`.demo-accounts.${randomUUID()}.tmp`, root);
  try {
    await writeFile(temporary, JSON.stringify(accounts, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log(`${directory}/.local/demo-accounts.v02.json · ${accounts.length} tài khoản`);
}

async function request(path, { method = 'GET', body, token } = {}) {
  const response = await fetch(api + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(12000)
  });
  const result = await response.json().catch(() => null);
  return { status: response.status, data: result?.ok === true ? result.data : undefined };
}

async function verify(accounts) {
  const seed = await readFile(new URL('../supabase/seed.sql', import.meta.url), 'utf8');
  const fixtureUserIds = new Map(
    [...seed.matchAll(/\('([0-9a-f-]{36})', '(user-[a-z0-9-]+)',/g)]
      .map(([, userId, fixtureId]) => [fixtureId, userId])
  );
  if (accounts.some(({ id }) => !fixtureUserIds.has(id))) {
    throw new Error('Thiếu UUID hồ sơ để đối chiếu fixture trong seed');
  }
  const health = await request('/health');
  if (health.status !== 200 || health.data?.mode !== 'postgres' || health.data.contractVersion !== version) {
    throw new Error(`Không đúng API PostgreSQL ${version} tại ${api}`);
  }
  console.log(`API ${api} · mode=postgres · ${version}`);
  const borrowerIds = new Set();
  let passed = 0;
  for (const { id, role, email, password } of accounts) {
    let token;
    const issues = [];
    try {
      const login = await request('/auth/login', { method: 'POST', body: { email, password } });
      token = login.data?.token;
      if (login.status !== 200 || !token) {
        issues.push(login.status === 401 ? 'HTTP 401, email hoặc mật khẩu bị từ chối' : `login HTTP ${login.status}`);
      } else {
        const session = await request('/auth/session', { token });
        if (session.status !== 200) issues.push(`session HTTP ${session.status}`);
        else if (session.data?.userId !== fixtureUserIds.get(id) || session.data.userId !== login.data.session?.userId) {
          issues.push('Email đăng nhập thuộc hồ sơ khác hoặc danh tính phiên không khớp fixture');
        }
        else if (session.data.role !== role || login.data.session?.role !== role) issues.push(`Sai vai trò, kỳ vọng ${role}`);
        else if (role === 'BORROWER') {
          if (borrowerIds.has(session.data.userId)) issues.push('Trùng danh tính với borrower đã kiểm');
          borrowerIds.add(session.data.userId);
        }
      }
    } catch {
      issues.push('Lỗi kết nối hoặc đọc phản hồi API');
    } finally {
      if (token) {
        try {
          const logout = await request('/auth/logout', { method: 'POST', token });
          if (logout.status !== 200) issues.push(`logout HTTP ${logout.status}`);
          else if ((await request('/auth/session', { token })).status !== 401) issues.push('Token cũ chưa trả 401');
        } catch {
          issues.push('Lỗi kết nối khi kiểm logout');
        }
      }
    }
    if (!issues.length) passed++;
    console.log(`${id} · ${issues.join(' · ') || `PASS ${role} · login 200 · session 200 · logout 200 · token cũ 401`}`);
  }
  console.log(`${passed}/${accounts.length} tài khoản đạt`);
  if (passed !== accounts.length) process.exitCode = 1;
}

try {
  const [command, ledgerPath, ...rest] = process.argv.slice(2);
  if (!['export', 'verify'].includes(command) || !ledgerPath || rest.length) {
    throw new Error('Dùng node scripts/demo-login-config-v02.mjs <export|verify> <đường dẫn sổ demo>');
  }
  const accounts = loadAccounts(await readFile(ledgerPath, 'utf8'));
  if (command === 'verify') await verify(accounts);
  else {
    await exportAccounts('apps/web', accounts.filter(({ role }) => role !== 'BORROWER'));
    await exportAccounts('apps/ios', accounts.filter(({ role }) => role === 'BORROWER'));
  }
} catch (error) {
  console.error(error.code ? `Không đọc hoặc ghi được cấu hình cục bộ (${error.code})` :
    error.cause ? 'Không kết nối được API demo' : error.message);
  process.exitCode = 1;
}
