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
  delete env.SUPABASE_SECRET_KEY;
  child = spawn(process.execPath, [fileURLToPath(new URL('../src/v02-server.mjs', import.meta.url))], { env, stdio: 'inherit' });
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
  for (let i = 0; i < 50; i++) {
    try { await call('/health'); break; }
    catch (error) { if (child.exitCode !== null || i === 49) throw error; await delay(100); }
  }
  const body = { packageVersionId: '8ff64106-220d-5552-a3fe-007319c0edda', payoutAccountId: '5b715635-5779-58f6-9ebf-f8d7e439ba7e',
    amountVnd: randomInt(10000000, 100000000), termMonths: 12, consentPolicyVersion: 'DEMO-1' };
  const requestId = randomUUID();
  const route = '/borrower/applications';
  const submitted = await call(route, { body, requestId });
  assert.deepEqual(await call(route, { body, requestId }), submitted);
  const statusPath = `${route}/${submitted.id}`;
  let proof;
  for (let i = 0; i < 120; i++) {
    proof = (await call(statusPath)).application.blockchainProof;
    if (i === 0) assert.equal(proof?.status, mode === 'off' ? undefined : 'PENDING');
    if (mode === 'off' || proof?.status !== 'PENDING') break;
    await delay(1000);
  }
  if (mode === 'off') {
    assert.equal(proof, undefined);
    console.log(JSON.stringify({ mode, applicationStatus: submitted.status, idempotencyReplay: true }));
  } else {
    assert.equal(proof?.status, 'CONFIRMED');
    const evidence = await first(runtime, `SELECT encode(p.proof_ref,'hex') AS "proofRef",p.proof_version AS "proofVersion",
      encode(p.digest,'hex') AS digest,p.ledger,j.attempts FROM fintrust.blockchain_proofs p
      JOIN fintrust.outbox_jobs j ON j.id=p.job_id WHERE p.application_id=$1`, [submitted.id]);
    console.log(JSON.stringify({ applicationId: submitted.id, ...proof, ...evidence, idempotencyReplay: true }));
  }
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    await exited;
  }
  if (auth.listening) await new Promise(resolve => auth.close(resolve));
  await Promise.all([migrator.end(), runtime.end()]);
}
