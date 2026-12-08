import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { first } from '../src/phase04-db.mjs';

const mode = process.env.FINTRUST_BLOCKCHAIN_MODE ?? 'mock';
const scenario = process.env.FINTRUST_SMOKE_SCENARIO ?? 'normal';
assert.ok(['normal', 'outage', 'restart'].includes(scenario) && (scenario === 'normal' || mode === 'testnet'));
const port = Number(process.env.FINTRUST_SMOKE_PORT ?? 4433);
const base = `http://127.0.0.1:${port}/api/v2`;
const migrator = new Client({ connectionString: process.env.FINTRUST_SMOKE_MIGRATOR_URL });
const runtime = new Client({ connectionString: process.env.FINTRUST_SMOKE_RUNTIME_URL });
assert.ok(migrator.host.startsWith('/') && migrator.host === runtime.host && migrator.port === runtime.port
  && migrator.database === runtime.database && migrator.user === 'fintrust_migrator' && runtime.user === 'fintrust_runtime',
  'Use an isolated local cluster via Unix socket and separate migrator/runtime roles.');

const token = randomBytes(32).toString('base64url');
let subject;
const auth = http.createServer((req, res) => {
  const authorized = req.url === '/auth/v1/user' && req.headers.authorization === `Bearer ${token}`;
  res.writeHead(authorized ? 200 : 401, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(authorized ? { id: subject } : {}));
});
let child;
async function stopApi() {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill('SIGTERM');
  await exited;
}

async function until(read, accept, reason, attempts = 120, interval = 1000) {
  for (let i = 0; i < attempts; i++) {
    const result = await read();
    if (accept(result)) return result;
    await delay(interval);
  }
  throw new Error(reason);
}

try {
  await migrator.connect();
  await runtime.connect();
  const user = await first(migrator, `UPDATE fintrust.users SET auth_subject=coalesce(auth_subject,$1)
    WHERE fixture_key='user-borrower-1' RETURNING id,auth_subject`, [randomUUID()]);
  subject = user.auth_subject;
  await runtime.query(`INSERT INTO fintrust.auth_sessions(token_digest,user_id,expires_at)
    VALUES ($1,$2,now()+interval '15 minutes')`, [createHash('sha256').update(token).digest(), user.id]);

  auth.listen(0, '127.0.0.1');
  await once(auth, 'listening');
  const env = { ...process.env, FINTRUST_ENV: 'development', DATABASE_URL: process.env.FINTRUST_SMOKE_RUNTIME_URL,
    PORT: String(port), SUPABASE_URL: `http://127.0.0.1:${auth.address().port}`, SUPABASE_PUBLISHABLE_KEY: 'isolated-fixture',
    FINTRUST_BLOCKCHAIN_MODE: mode };
  for (const name of ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'FINTRUST_SMOKE_MIGRATOR_URL', 'MIGRATION_DATABASE_URL']) {
    delete env[name];
  }
  if (mode !== 'testnet') delete env.FINTRUST_STELLAR_SIGNER_SECRET;
  const call = async (route, { body, requestId } = {}) => {
    const response = await fetch(`${base}${route}`, {
      method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`,
        ...(body ? { 'Idempotency-Key': requestId, 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(5000)
    });
    const result = await response.json();
    assert.equal(response.status, body ? 201 : 200, `${route}: ${JSON.stringify(result.error ?? {})}`);
    return result.data;
  };
  async function startApi(overrides) {
    child = spawn(process.execPath, [fileURLToPath(new URL('../src/v02-server.mjs', import.meta.url))], {
      env: { ...env, ...overrides }, stdio: 'inherit'
    });
    await until(async () => {
      try { return await call('/health'); }
      catch (error) { if (child.exitCode !== null) throw error; return null; }
    }, Boolean, 'Isolated backend did not become ready.', 50, 100);
  }
  // A refusal at a loopback endpoint exercises the actual SDK error path
  // without changing the network used by the first or second worker.
  const offlineRpc = 'https://127.0.0.1:1';
  await startApi(scenario === 'normal' ? {} : { FINTRUST_STELLAR_RPC_URL: offlineRpc });
  const body = { packageVersionId: '8ff64106-220d-5552-a3fe-007319c0edda', payoutAccountId: '5b715635-5779-58f6-9ebf-f8d7e439ba7e',
    amountVnd: randomInt(10000000, 100000000), termMonths: 12, consentPolicyVersion: 'DEMO-1' };
  const requestId = randomUUID();
  const route = '/borrower/applications';
  const submitted = await call(route, { body, requestId });
  assert.deepEqual(await call(route, { body, requestId }), submitted);
  const statusPath = `${route}/${submitted.id}`;
  const readDetail = async () => (await call(statusPath)).application;
  const checkpoint = () => first(runtime, `SELECT p.status, p.tx_hash, p.last_error, j.status AS job_status,
    j.lease_until, j.available_at, j.attempts, p.job_id FROM fintrust.blockchain_proofs p
    JOIN fintrust.outbox_jobs j ON j.id=p.job_id WHERE p.application_id=$1`, [submitted.id]);
  if (mode === 'off') {
    assert.equal((await readDetail()).blockchainProof, undefined);
    const { upgraded } = await first(runtime, "SELECT to_regclass('fintrust.blockchain_proofs') IS NOT NULL AS upgraded");
    if (upgraded) assert.equal(await checkpoint(), undefined);
    console.log(JSON.stringify({ mode, applicationStatus: submitted.status, idempotencyReplay: true }));
  } else {
    const initial = await readDetail();
    assert.equal(initial.blockchainProof.status, 'PENDING');
    let unavailable;
    let interrupted;
    if (scenario !== 'normal') {
      unavailable = await until(checkpoint, row => row?.last_error === 'PREPARE_UNAVAILABLE', 'Expected an RPC refusal.');
      assert.equal(unavailable.status, 'PENDING');
      assert.equal(unavailable.job_status, 'RETRY');
      assert.equal(unavailable.tx_hash, null);
      assert.ok(unavailable.available_at > new Date());
      const afterFailure = await readDetail();
      assert.equal(afterFailure.id, submitted.id);
      assert.equal(afterFailure.status, submitted.status);
      assert.equal(afterFailure.blockchainProof.status, 'PENDING');
      await stopApi();
      if (scenario === 'restart') {
        await runtime.query('UPDATE fintrust.outbox_jobs SET available_at=now() WHERE id=$1', [unavailable.job_id]);
        const worker = spawn(process.execPath, [fileURLToPath(new URL('./send-proof-and-crash-v03.mjs', import.meta.url)), submitted.id],
          { env, stdio: 'inherit' });
        assert.deepEqual(await once(worker, 'exit'), [null, 'SIGKILL']);
        interrupted = await checkpoint();
        assert.equal(interrupted.job_status, 'RUNNING');
        assert.ok(interrupted.lease_until > new Date());
        assert.match(interrupted.tx_hash, /^[0-9a-f]{64}$/);
        // Fast-forward only this isolated smoke job's lease instead of waiting 90 seconds.
        await runtime.query(`UPDATE fintrust.outbox_jobs SET lease_until=now()-interval '1 second' WHERE id=$1`, [interrupted.job_id]);
      }
      await startApi({});
    }
    const proof = await until(async () => (await readDetail()).blockchainProof,
      value => value?.status !== 'PENDING', 'Timed out waiting for proof confirmation.');
    assert.equal(proof?.status, 'CONFIRMED');
    if (interrupted) assert.equal(proof.txHash, interrupted.tx_hash);
    const evidence = await first(runtime, `SELECT encode(p.proof_ref,'hex') AS "proofRef",p.proof_version AS "proofVersion",
      encode(p.digest,'hex') AS digest,p.ledger,j.attempts FROM fintrust.blockchain_proofs p
      JOIN fintrust.outbox_jobs j ON j.id=p.job_id WHERE p.application_id=$1`, [submitted.id]);
    assert.equal((await first(runtime, 'SELECT count(*)::int AS count FROM fintrust.blockchain_proofs WHERE application_id=$1',
      [submitted.id])).count, 1);
    const matchingApplications = await first(runtime, `SELECT count(*)::int AS count FROM fintrust.applications
      WHERE borrower_id=$1 AND package_version_id=$2 AND payout_account_id=$3 AND amount_vnd=$4 AND term_months=$5`,
    [user.id, body.packageVersionId, body.payoutAccountId, body.amountVnd, body.termMonths]);
    assert.equal(matchingApplications.count, 1);
    console.log(JSON.stringify({ scenario, applicationId: submitted.id, ...proof, ...evidence, idempotencyReplay: true,
      ...(unavailable ? { persistedDuringOutage: true, rpcError: unavailable.last_error } : {}),
      ...(interrupted ? { recoveredHashAfterCrash: interrupted.tx_hash } : {}) }));
  }
} finally {
  await stopApi();
  if (auth.listening) await new Promise(resolve => auth.close(resolve));
  await Promise.all([migrator.end(), runtime.end()]);
}
