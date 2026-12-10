import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { Client } from 'pg';

const [migrationFile, runtimeFile, expectedRef, mode] = process.argv.slice(2);
const migrations = [
  '202612090001_v02_borrower_identity_first.sql',
  '202612090002_v04_financial_scenarios.sql',
  '202612090003_v04_simulated_bank_link.sql',
  '202612090004_v04_fhs_model.sql',
  '202612090005_v04_lender_fhs_floor.sql',
  '202612090006_v04_floor_manual_review.sql'
];
const seed = 'seed_v04_financial_scenarios.sql';
const readEnv = async file => parseEnv(await readFile(file, 'utf8'));
const readSql = file => readFile(new URL('../supabase/' + file, import.meta.url), 'utf8');
let stage = 'configuration';

function poolerUrl(raw, role) {
  const url = new URL(raw);
  const user = decodeURIComponent(url.username);
  assert.ok(url.hostname.endsWith('.pooler.supabase.com') && url.port === '5432'
    && user === role + '.' + expectedRef, 'Database URL must use the expected project and role on the session pooler.');
  for (const key of ['ssl', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey']) url.searchParams.delete(key);
  return url.href;
}

async function checkRuntime(db, role) {
  const { rows: [row] } = await db.query(`SELECT $1::text AS role,
    (SELECT count(*)::integer FROM fintrust.synthetic_financial_scenarios WHERE version=1 AND source_date IS NOT NULL) AS scenarios,
    (SELECT count(*)::integer FROM fintrust.demo_bank_accounts) AS mappings,
    (SELECT count(*)::integer FROM fintrust.demo_banks) AS banks,
    has_table_privilege($1,'fintrust.demo_bank_accounts','INSERT, UPDATE, DELETE') AS can_edit_mapping,
    has_table_privilege($1,'fintrust.synthetic_financial_scenarios','INSERT, UPDATE, DELETE') AS can_edit_scenarios,
    has_table_privilege($1,'fintrust.demo_bank_links','INSERT') AS can_insert_links,
    has_table_privilege($1,'fintrust.demo_bank_links','DELETE') AS can_delete_links`, [role]);
  assert.deepEqual(row, {
    role: 'fintrust_runtime', scenarios: 10, mappings: 10, banks: 3,
    can_edit_mapping: false, can_edit_scenarios: false, can_insert_links: true, can_delete_links: false
  });
  return row;
}

const transactionBody = sql => sql.replace(/^BEGIN;\s*/, '').replace(/\s*COMMIT;\s*$/, '');
async function main() {
  assert.ok(migrationFile && runtimeFile && /^[a-z0-9]{20}$/.test(expectedRef || '') && ['check', 'apply'].includes(mode),
    'Usage: node scripts/apply-supabase-v04-demo.mjs <migration-env> <runtime-env> <project-ref> <check|apply>');
  const [migrationEnv, runtimeEnv] = await Promise.all([readEnv(migrationFile), readEnv(runtimeFile)]);
  for (const env of [migrationEnv, runtimeEnv]) {
    assert.ok(['development', 'demo'].includes(env.FINTRUST_ENV)
      && new URL(env.SUPABASE_URL).origin === `https://${expectedRef}.supabase.co`, 'Expected Supabase demo project does not match the environment.');
  }
  const ssl = { rejectUnauthorized: true };
  if (process.env.FINTRUST_SUPABASE_DB_CA) ssl.ca = await readFile(process.env.FINTRUST_SUPABASE_DB_CA, 'utf8');
  const options = { ssl, connectionTimeoutMillis: 8000, statement_timeout: 12000 };
  const owner = new Client({ ...options, connectionString: poolerUrl(migrationEnv.MIGRATION_DATABASE_URL, 'postgres') });
  const runtime = new Client({ ...options, connectionString: poolerUrl(runtimeEnv.DATABASE_URL, 'fintrust_runtime') });
  try {
    stage = 'connect';
    await owner.connect();
    await runtime.connect();
    const { rows: [identity] } = await runtime.query(`SELECT current_user AS role,
      NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls) AS restricted
      FROM pg_roles WHERE rolname=current_user`);
    assert.deepEqual(identity, { role: 'fintrust_runtime', restricted: true });
    stage = 'migration history';
    await owner.query('BEGIN');
    await owner.query('SET LOCAL lock_timeout = \'4s\'');
    await owner.query("SELECT pg_advisory_xact_lock(hashtext('fintrust.v04.demo.migration'))");
    await owner.query('LOCK TABLE supabase_migrations.schema_migrations IN SHARE ROW EXCLUSIVE MODE');
    const applied = [];
    const { rows: baseline } = await owner.query(`SELECT version FROM supabase_migrations.schema_migrations
      WHERE version LIKE '20261204%' ORDER BY version`);
    assert.deepEqual(baseline.map(row => row.version), Array.from({ length: 8 }, (_, i) => `20261204000${i + 1}`));
    for (const name of migrations) {
      stage = name;
      const version = name.split('_')[0];
      const { rowCount } = await owner.query('SELECT 1 FROM supabase_migrations.schema_migrations WHERE version=$1', [version]);
      if (rowCount) continue;
      const sql = await readSql('migrations/' + name);
      await owner.query(transactionBody(sql));
      await owner.query('RESET ROLE');
      await owner.query('INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES($1,$2,$3)',
        [version, name.slice(version.length + 1, -4), [sql]]);
      applied.push(version);
    }
    const fixtureSql = transactionBody(await readSql(seed));
    stage = seed;
    for (let i = 0; i < (mode === 'check' ? 2 : 1); i += 1) {
      await owner.query(fixtureSql);
      await owner.query('RESET ROLE');
    }
    stage = 'inspect reference data and grants';
    await owner.query('SET LOCAL ROLE fintrust_migrator');
    const dryRun = await checkRuntime(owner, identity.role);
    await owner.query('RESET ROLE');
    await owner.query(mode === 'apply' ? 'COMMIT' : 'ROLLBACK');
    stage = 'runtime readback';
    const verified = mode === 'apply' ? await checkRuntime(runtime, identity.role) : dryRun;
    console.log(JSON.stringify({ projectRef: expectedRef, mode, applied, seed, verified }));
  } finally {
    await Promise.allSettled([owner.end(), runtime.end()]);
  }
}

try {
  await main();
} catch (error) {
  console.error('Supabase demo operation failed.', stage, error.code ?? error.name,
    error.code === 'ERR_ASSERTION' ? error.message.split('\n')[0] : '');
  process.exitCode = 1;
}
