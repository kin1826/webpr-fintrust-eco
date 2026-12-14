import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.MIGRATION_SMOKE_PORT || 4052);
const dataDir = await mkdtemp(path.join(os.tmpdir(), 'fintrust-snapshot-v1-'));
const legacySnapshot = {
  schemaVersion: 1,
  revision: 7,
  updatedAt: '2026-01-01T00:00:00.000Z',
  users: [{ id: 'user-legacy-borrower', displayName: 'Borrower Legacy Demo', email: 'legacy@borrower.example.invalid', kind: 'BORROWER' }],
  organizations: [], memberships: [], invitations: [], packages: [], applications: [], assessments: [], transactions: [], loans: [], repayments: [],
  notifications: [], auditLogs: [], sessions: {}, idempotency: {},
  borrowerAssessments: { 'user-legacy-borrower': { fhs: 640, mockInsight: 'Fixture cũ được giữ nguyên.', recordedAt: '2026-01-01T00:00:00.000Z' } }
};
await writeFile(path.join(dataDir, 'state.json'), JSON.stringify(legacySnapshot, null, 2) + '\n', 'utf8');

const child = spawn(process.execPath, [path.join(root, 'services/api/src/server.mjs')], {
  cwd: root,
  env: { ...process.env, PORT: String(port), FINTRUST_DATA_DIR: dataDir },
  stdio: ['ignore', 'pipe', 'pipe']
});
let output = '';
let errorOutput = '';
let timer;
try {
  await new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('API did not start from a v1 snapshot within 8 seconds. ' + output + errorOutput)), 8000);
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
      if (output.includes('FinTrust API listening at')) { clearTimeout(timer); resolve(); }
    });
    child.stderr.on('data', (chunk) => { errorOutput += chunk.toString(); });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (!output.includes('FinTrust API listening at')) reject(new Error('API exited before migration completed (' + code + '): ' + output + errorOutput));
    });
  });
  const migrated = JSON.parse(await readFile(path.join(dataDir, 'state.json'), 'utf8'));
  assert.equal(migrated.schemaVersion, 2, 'snapshot was not upgraded to schema v2');
  assert.equal(migrated.revision, 8, 'snapshot revision did not advance during migration');
  assert.equal(migrated.borrowerAssessments['user-legacy-borrower'].fts, 640, 'legacy FTS was not preserved');
  assert.ok(!Object.hasOwn(migrated.borrowerAssessments['user-legacy-borrower'], 'fhs'), 'legacy score field was not renamed');
  assert.equal(migrated.identityVerifications['user-legacy-borrower'].status, 'UNVERIFIED', 'migration fabricated a verified identity');
  assert.equal(migrated.bankConsents.length, 0, 'migration fabricated data-sharing consent');
  assert.equal(migrated.bankLinks.length, 0, 'migration fabricated a bank-account link');
  assert.equal(migrated.demoBankAccounts.length, 0, 'migration fabricated a bank account');
  console.log(JSON.stringify({
    check: 'snapshot-v1-to-v2-safe-migration',
    port,
    migratedSchemaVersion: migrated.schemaVersion,
    revision: migrated.revision,
    preservedFts: migrated.borrowerAssessments['user-legacy-borrower'].fts,
    identityStatus: migrated.identityVerifications['user-legacy-borrower'].status,
    consentCount: migrated.bankConsents.length,
    bankLinkCount: migrated.bankLinks.length,
    legacyDataPreserved: true
  }, null, 2));
} finally {
  if (timer) clearTimeout(timer);
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
  await new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', resolve);
    setTimeout(resolve, 1000);
  });
  await rm(dataDir, { recursive: true, force: true });
}
