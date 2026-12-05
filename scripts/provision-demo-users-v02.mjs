import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requiredFixtureKeys = [
  'user-admin', 'user-hd-owner', 'user-hd-manager', 'user-hd-staff', 'user-ma-owner',
  'user-vs-owner', 'user-bm-owner', 'user-borrower-1', 'user-borrower-2', 'user-borrower-missing'
];

function parseEnv(text) {
  const values = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const at = line.indexOf('=');
    if (at < 1) continue;
    let value = line.slice(at + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[line.slice(0, at).trim().replace(/^export\s+/, '')] = value;
  }
  return values;
}

function parseAccounts(markdown) {
  const rows = new Map();
  for (const line of markdown.split(/\r?\n/)) {
    if (!line.trimStart().startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim().replace(/^`|`$/g, ''));
    const fixtureKey = cells[0];
    if (!requiredFixtureKeys.includes(fixtureKey)) continue;
    if (cells.length < 4) throw new Error(`Demo account row is incomplete for ${fixtureKey}.`);
    const email = cells[2].toLowerCase();
    const password = cells[3];
    if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(email) || password.length < 12) {
      throw new Error(`Demo account email/password is missing or malformed for ${fixtureKey}.`);
    }
    if (rows.has(fixtureKey)) throw new Error(`Duplicate demo account row for ${fixtureKey}.`);
    rows.set(fixtureKey, { fixtureKey, email, password });
  }
  const missing = requiredFixtureKeys.filter((key) => !rows.has(key));
  if (missing.length) throw new Error(`Missing ${missing.length} demo account email/password mapping(s).`);
  const accounts = requiredFixtureKeys.map((key) => rows.get(key));
  if (new Set(accounts.map((account) => account.email)).size !== accounts.length) {
    throw new Error('Two demo fixtures share the same Gmail address.');
  }
  return accounts;
}

function argument(flag, fallback) {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

async function adminRequest(base, secretKey, route, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(base + route, {
      method,
      headers: {
        apikey: secretKey,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10000)
    });
  } catch {
    throw new Error('Supabase Auth Admin API is unavailable.');
  }
  let payload = {};
  try { payload = await response.json(); } catch { /* report a generic response below */ }
  if (!response.ok) throw new Error(`Supabase Auth Admin API returned HTTP ${response.status}.`);
  return payload;
}

async function listUsers(base, secretKey) {
  const all = [];
  for (let page = 1; page <= 50; page++) {
    const response = await adminRequest(base, secretKey, `/auth/v1/admin/users?page=${page}&per_page=1000`);
    const batch = Array.isArray(response.users) ? response.users : [];
    all.push(...batch);
    if (batch.length < 1000) return all;
  }
  throw new Error('Auth user inventory exceeded the safe provisioning limit.');
}

const envFile = path.resolve(process.cwd(), argument('--env', '../fintrust-pr/.env'));
const accountsFile = path.resolve(process.cwd(), argument('--accounts', '../fintrust-pr/docs/private/demo-accounts.md'));
const apply = process.argv.includes('--apply');
const env = parseEnv(await readFile(envFile, 'utf8'));
const accounts = parseAccounts(await readFile(accountsFile, 'utf8'));
if (!apply) {
  console.log(`Validated ${accounts.length} demo account mappings. Dry run only; no Auth or database writes were made.`);
  process.exit(0);
}
if (env.FINTRUST_DEMO_EMAILS_APPROVED !== 'true') {
  throw new Error('Apply requires FINTRUST_DEMO_EMAILS_APPROVED=true after the team confirms control of all generated Gmail aliases.');
}
if (env.FINTRUST_AUTH_PROVISION_ENABLED !== 'true') {
  throw new Error('Apply requires the separate FINTRUST_AUTH_PROVISION_ENABLED=true gate.');
}
for (const key of ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'FINTRUST_PROVISION_DATABASE_URL']) {
  if (!env[key]) throw new Error(`${key} must be set in the private env file for provisioning.`);
}

const base = env.SUPABASE_URL.replace(/\/$/, '');
const authUsers = await listUsers(base, env.SUPABASE_SECRET_KEY);
const byEmail = new Map(authUsers.filter((user) => user.email).map((user) => [user.email.toLowerCase(), user]));
const byFixture = new Map();
for (const user of authUsers) {
  const key = user.app_metadata?.fintrust_fixture_key;
  if (requiredFixtureKeys.includes(key)) byFixture.set(key, user);
}

// Check all collisions before the first Auth mutation.
for (const account of accounts) {
  const existing = byEmail.get(account.email);
  const fixtureUser = byFixture.get(account.fixtureKey);
  if (fixtureUser && fixtureUser.email?.toLowerCase() !== account.email) {
    throw new Error(`Auth fixture key ${account.fixtureKey} is already bound to a different email.`);
  }
  if (existing && existing.app_metadata?.fintrust_fixture_key !== account.fixtureKey) {
    throw new Error(`Email collision on fixture key ${account.fixtureKey}; no account was provisioned.`);
  }
  if (fixtureUser && existing && fixtureUser.id !== existing.id) {
    throw new Error(`Auth identity collision on fixture key ${account.fixtureKey}; no account was provisioned.`);
  }
}

const db = new Pool({ connectionString: env.FINTRUST_PROVISION_DATABASE_URL, max: 1, connectionTimeoutMillis: 8000 });
try {
  const { rows } = await db.query(`
    SELECT current_user AS role_name,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls
      FROM pg_roles r WHERE r.rolname=current_user
  `);
  const role = rows[0];
  if (!role || role.role_name !== 'fintrust_provisioner'
      || role.rolsuper || role.rolcreatedb || role.rolcreaterole || role.rolbypassrls) {
    throw new Error('FINTRUST_PROVISION_DATABASE_URL must use the restricted fintrust_provisioner role.');
  }
  for (const account of accounts) {
    let user = byFixture.get(account.fixtureKey);
    if (!user) {
      user = await adminRequest(base, env.SUPABASE_SECRET_KEY, '/auth/v1/admin/users', {
        method: 'POST',
        body: {
          email: account.email,
          password: account.password,
          email_confirm: true,
          app_metadata: { fintrust_fixture_key: account.fixtureKey }
        }
      });
      user = user.user || user;
    } else if (!user.email_confirmed_at) {
      const updated = await adminRequest(base, env.SUPABASE_SECRET_KEY, `/auth/v1/admin/users/${encodeURIComponent(user.id)}`, {
        method: 'PUT', body: { email_confirm: true }
      });
      user = updated.user || updated;
    }
    if (!user?.id) throw new Error(`Supabase did not return an identity for ${account.fixtureKey}.`);
    await db.query('SELECT fintrust.bind_demo_auth_identity($1,$2,$3)', [account.fixtureKey, account.email, user.id]);
  }
  console.log(`Provisioned ${accounts.length} demo identities. Email confirmation is provider-side only; FinTrust emailVerified remains false.`);
} finally {
  await db.end();
}
