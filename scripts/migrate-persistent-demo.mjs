import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const auth = new URL(process.env.SUPABASE_URL);
const db = new URL(process.env.MIGRATION_DATABASE_URL);
const project = /^([a-z0-9]{20})\.supabase\.co$/.exec(auth.hostname)?.[1];
assert.ok(['development', 'demo'].includes(process.env.FINTRUST_ENV) && project
  && auth.protocol === 'https:' && db.hostname.endsWith('.pooler.supabase.com')
  && decodeURIComponent(db.username) === `postgres.${project}` && !db.searchParams.has('host'),
'Migration connection must match the configured Supabase demo project.');
assert.ok(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === '--apply'));
const apply = process.argv.includes('--apply');
const directory = new URL('../supabase/migrations/', import.meta.url);
const target = '202612140006';
const files = (await readdir(directory)).filter(name =>
  /^202612\d{6}_.*\.sql$/.test(name) && name.slice(0, 12) <= target).sort();
const client = new pg.Client({ connectionString: db.href, connectionTimeoutMillis: 8000 });
let stage = 'connect';
try {
  await client.connect();
  await client.query('BEGIN');
  await client.query("SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='30s'");
  await client.query("SELECT pg_advisory_xact_lock(hashtext('fintrust.demo.migration'))");
  await client.query('LOCK TABLE supabase_migrations.schema_migrations IN SHARE ROW EXCLUSIVE MODE');
  const { rows } = await client.query('SELECT version FROM supabase_migrations.schema_migrations');
  const versions = new Set(rows.map(row => row.version));
  for (const name of files.filter(name => name.startsWith('20261204'))) {
    assert.ok(versions.has(name.slice(0, 12)), 'Run baseline setup before upgrading an existing demo database.');
  }
  const applied = [];
  for (const name of files) {
    const version = name.slice(0, 12);
    if (versions.has(version)) continue;
    stage = version;
    const sql = (await readFile(new URL(name, directory), 'utf8')).trim();
    assert.match(sql, /^BEGIN;[\s\S]*COMMIT;$/);
    await client.query(sql.replace(/^BEGIN;\s*/, '').replace(/\s*COMMIT;$/, ''));
    await client.query('RESET ROLE');
    await client.query('INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES($1,$2,$3)',
      [version, name.slice(13, -4), [sql]]);
    applied.push(version);
  }
  assert.ok((await client.query("SELECT to_regclass('fintrust.lender_onboarding') IS NOT NULL AS ready")).rows[0].ready);
  assert.ok((await client.query("SELECT to_regclass('fintrust.organization_brand_profiles') IS NOT NULL AS ready")).rows[0].ready);
  await client.query(apply ? 'COMMIT' : 'ROLLBACK');
  console.log(`${apply ? 'Applied' : 'Verified and rolled back'}: ${applied.join(', ') || 'no pending migrations'}`);
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(`Demo migration stopped at ${stage} (${error.code ?? error.name}).`);
  process.exitCode = 1;
} finally {
  await client.end();
}
