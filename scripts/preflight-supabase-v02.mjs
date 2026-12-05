import { readFile, readdir } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { Pool } from 'pg';

async function main() {
  const [envFile, expectedRef] = process.argv.slice(2);
  if (!envFile || !/^[a-z0-9]{20}$/.test(expectedRef || '')) {
    throw new Error('Usage: node scripts/preflight-supabase-v02.mjs <env-file> <project-ref>');
  }
  const env = parseEnv(await readFile(envFile, 'utf8'));
  const authUrl = new URL(env.SUPABASE_URL);
  const dbUrl = new URL(env.MIGRATION_DATABASE_URL);
  const direct = dbUrl.hostname === `db.${expectedRef}.supabase.co`;
  const pooler = dbUrl.hostname.endsWith('.pooler.supabase.com')
    && decodeURIComponent(dbUrl.username).endsWith(`.${expectedRef}`);
  if (authUrl.origin !== `https://${expectedRef}.supabase.co` || (!direct && !pooler)) {
    throw new Error('The Auth and migration URLs must both match the expected Supabase project.');
  }
  const caPath = process.env.FINTRUST_SUPABASE_DB_CA;
  const ca = caPath ? await readFile(caPath, 'utf8') : undefined;
  // pg parses these URI options into a new TLS object. Keep verification
  // explicit and use the certificate supplied through the dedicated setting.
  for (const option of ['ssl', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey']) {
    dbUrl.searchParams.delete(option);
  }

  const settingsResponse = await fetch(new URL('/auth/v1/settings', authUrl), {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY },
    redirect: 'error',
    signal: AbortSignal.timeout(8000)
  });
  if (!settingsResponse.ok) throw new Error(`Auth settings returned HTTP ${settingsResponse.status}.`);
  const settings = await settingsResponse.json();
  const pool = new Pool({
    connectionString: dbUrl.href,
    ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
    connectionTimeoutMillis: 8000,
    statement_timeout: 8000,
    max: 1
  });
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows: [state] } = await client.query(`
      SELECT current_setting('transaction_read_only') AS read_only,
             EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'fintrust') AS fintrust_schema,
             to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS migration_history,
             to_regclass('fintrust.seed_history') IS NOT NULL AS seed_history,
             (SELECT count(*)::int FROM pg_tables WHERE schemaname = 'public') AS public_tables,
             (SELECT count(*)::int FROM auth.users) AS auth_users
    `);
    const { rows: roles } = await client.query(`
      SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls
        FROM pg_roles
       WHERE rolname IN ('fintrust_migrator', 'fintrust_runtime', 'fintrust_provisioner')
       ORDER BY rolname
    `);
    const applied = state.migration_history
      ? (await client.query('SELECT version FROM supabase_migrations.schema_migrations ORDER BY version')).rows.map(row => row.version)
      : [];
    const files = (await readdir(new URL('../supabase/migrations/', import.meta.url)))
      .filter(file => /^\d+_.+\.sql$/.test(file)).sort();
    console.log(JSON.stringify({
      projectRef: expectedRef,
      state,
      runtimeUrlConfigured: Boolean(env.DATABASE_URL?.trim()),
      provisionerUrlConfigured: Boolean(env.FINTRUST_PROVISION_DATABASE_URL?.trim()),
      auth: {
        emailEnabled: settings.external?.email ?? null,
        signupDisabled: settings.disable_signup ?? null,
        autoConfirm: settings.mailer_autoconfirm ?? null
      },
      roles,
      applied,
      pending: files.filter(file => !applied.includes(file.split('_')[0]))
    }, null, 2));
  } finally {
    if (client) {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
    await pool.end();
  }
}

try {
  await main();
} catch (error) {
  // Keep connection strings and provider responses out of diagnostics.
  console.error('Supabase preflight failed.', error.code ? `Code: ${error.code}` :
    error.message.startsWith('Usage:') || error.message.startsWith('The Auth') || error.message.startsWith('Auth settings returned')
      ? error.message : error.name);
  process.exitCode = 1;
}
