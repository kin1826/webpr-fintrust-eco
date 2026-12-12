import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Pool } from 'pg';

function configuration() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Thiếu DATABASE_URL của vai trò fintrust_runtime trong .env. Không dùng MIGRATION_DATABASE_URL cho Backend.');
  const auth = new URL(process.env.SUPABASE_URL);
  const database = new URL(url);
  const project = /^([a-z0-9]{20})\.supabase\.co$/.exec(auth.hostname)?.[1];
  if (!project || auth.protocol !== 'https:' || !database.hostname.endsWith('.pooler.supabase.com')
    || ![`fintrust_runtime.${project}`, `fintrust_demo_web_ios.${project}`].includes(decodeURIComponent(database.username))
    || database.searchParams.has('host')) {
    throw new Error('DATABASE_URL phải là URL của fintrust_runtime trên cùng dự án Supabase demo với SUPABASE_URL.');
  }
  if (!process.env.SUPABASE_PUBLISHABLE_KEY) throw new Error('Thiếu SUPABASE_PUBLISHABLE_KEY.');
  return { url, project };
}

async function configureAccounts(url, folder) {
  const ledger = await readFile(process.env.FINTRUST_DEMO_ACCOUNTS_FILE ?? 'docs/private/demo-accounts.md', 'utf8');
  const accounts = new Map();
  const knownKey = /^user-(?:admin|(?:hd|ma|vs|bm)-(?:owner|manager|staff)|borrower-[a-z0-9-]+)$/;
  for (const line of ledger.split(/\r?\n/)) {
    if (!line.trimStart().startsWith('|')) continue;
    const [id, , email, password] = line.split('|').slice(1, -1)
      .map(cell => cell.trim().replace(/^\x60|\x60$/g, ''));
    if (knownKey.test(id) && email && password) accounts.set(id, { email: email.toLowerCase(), password });
  }
  const pool = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 8000 });
  try {
    const { rows } = await pool.query(`SELECT fixture_key, email, display_name
      FROM fintrust.users WHERE fixture_key=ANY($1::text[]) AND auth_subject IS NOT NULL AND status='ACTIVE'`,
    [[...accounts.keys()]]);
    const web = {};
    const ios = [];
    for (const { fixture_key: id, email, display_name: displayName } of rows) {
      const credentials = accounts.get(id);
      if (credentials?.email !== email.toLowerCase()) continue;
      if (id.startsWith('user-borrower-')) {
        ios.push({ id, displayName, ...credentials, personaNote: 'Tài khoản demo trong cơ sở dữ liệu FinTrust' });
      } else {
        web[id] = credentials;
      }
    }
    if (!web['user-admin'] || ios.length === 0) {
      throw new Error('Thiếu Admin hoặc Borrower demo đã liên kết Supabase Auth và khớp sổ tài khoản cục bộ.');
    }
    await Promise.all([
      writeFile(join(folder, 'web.json'), JSON.stringify(web), { mode: 0o600, flag: 'wx' }),
      writeFile(join(folder, 'ios.json'), JSON.stringify(ios), { mode: 0o600, flag: 'wx' }),
    ]);
    console.log(`Đã tải ${Object.keys(web).length} tài khoản Web và ${ios.length} tài khoản iOS từ PostgreSQL.`);
  } finally {
    await pool.end();
  }
}

try {
  const { url, project } = configuration();
  const [command, folder] = process.argv.slice(2);
  if (command === 'serve') {
    process.env.FINTRUST_PERSISTENT_DEMO_PROJECT = project;
    for (const key of ['MIGRATION_DATABASE_URL', 'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) delete process.env[key];
    await import('../services/api/src/v02-server.mjs');
  } else if (command === 'accounts' && folder) {
    await configureAccounts(url, folder);
  } else if (command !== 'check') {
    throw new Error('Lệnh cấu hình demo không hợp lệ.');
  }
} catch (error) {
  console.error(error.code ? `Không thể khởi động demo PostgreSQL (${error.code}).` : error.message);
  process.exitCode = 1;
}
