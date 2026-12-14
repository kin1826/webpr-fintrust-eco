import { smokePhase07 } from './smoke-phase07-v02-cases.mjs';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { createAuthService, SupabaseAuthClient } from '../services/api/src/auth-v02.mjs';
import { smokePhase06 } from './smoke-phase06-v02-cases.mjs';
import { smokePhase05 } from './smoke-phase05-v02-cases.mjs';
import { smokePhase04 } from './smoke-phase04-v02-cases.mjs';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pgBin = process.env.PG_BIN;
const psql = process.env.PSQL_BIN || path.join(pgBin || '', 'psql');
if (!pgBin || !psql) throw new Error('Set PG_BIN and PSQL_BIN for an isolated PostgreSQL smoke.');
for (const name of ['postgres', 'initdb', 'pg_ctl']) {
  if (spawnSync('test', ['-x', path.join(pgBin, name)]).status !== 0) throw new Error(`Missing ${path.join(pgBin, name)}`);
}

const cluster = await mkdtemp(path.join(os.tmpdir(), 'fintrust-auth-v02-'));
const data = path.join(cluster, 'data');
await mkdir(data);
const pgPort = Number(process.env.FINTRUST_LENDING_SMOKE_PG_PORT || 55467);
let pgStarted = false;
let apiProcess;
let fakeAuthServer;
let apiPort;
const keepLendingUi = process.env.FINTRUST_LENDING_KEEP_UI === '1';
const uiSessionFile = process.env.FINTRUST_LENDING_DEMO_SESSION_FILE || path.join(cluster, 'ui-session.json');
let apiLogs = '';
const authUsers = new Map();
const receivedMail = new Map();
const authTokens = new Map();
const callCounts = { signUp: 0, signIn: 0, getUser: 0, logout: 0 };

function run(command, args, opts = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...opts });
  if (result.status !== 0) {
    const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
    throw new Error(`${path.basename(command)} failed (${result.status}): ${output.slice(-2200)}`);
  }
  return result.stdout || '';
}

function sqlAdmin(query) {
  return run(psql, ['-X', '-qAt', '-h', cluster, '-p', String(pgPort), '-U', 'fintrust_test_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', query]);
}

function applySqlFile(file, asMigrator = false) {
  const args = ['-X', '-q', '-h', cluster, '-p', String(pgPort), '-U', asMigrator ? 'fintrust_migrator' : 'fintrust_test_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
  args.push('-f', file);
  run(psql, args);
}

async function startPostgres() {
  const result = spawnSync(path.join(pgBin, 'pg_ctl'), [
    '-D', data, '-l', path.join(cluster, 'postgres.log'), '-o', `-h '' -k ${cluster} -p ${pgPort}`, '-w', 'start'
  ], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`pg_ctl start failed: ${(result.stderr || result.stdout).slice(-1500)}`);
  pgStarted = true;
}

async function stopProcess(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  await once(child, 'exit');
}

function jsonResponse(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(value));
}

function startFakeAuth() {
  fakeAuthServer = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (req.headers.apikey !== 'test-publishable-key') { jsonResponse(res, 401, { msg: 'Missing API key' }); return; }
    if (['/auth/v1/settings', '/auth/v1/signup', '/auth/v1/token'].includes(url.pathname) && req.headers.authorization) {
      jsonResponse(res, 401, { msg: 'Publishable key must not be sent as a bearer token' }); return;
    }
    if (['/auth/v1/user', '/auth/v1/logout'].includes(url.pathname) && !/^Bearer\s+\S+/i.test(req.headers.authorization || '')) {
      jsonResponse(res, 401, { msg: 'Bearer token required' }); return;
    }
    let body = {};
    try {
      if (req.method === 'POST') {
        const raw = await new Promise((resolve, reject) => { let value = ''; req.on('data', (c) => value += c); req.on('end', () => resolve(value)); req.on('error', reject); });
        if (raw) body = JSON.parse(raw);
      }
    }
    catch { jsonResponse(res, 400, { msg: 'Invalid JSON' }); return; }
    if (req.method === 'POST' && url.pathname === '/test-email') {
      const address = body.to[0];
      receivedMail.set(address, [...(receivedMail.get(address) ?? []), body]);
      jsonResponse(res, 200, { id: randomUUID() });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/auth/v1/settings') {
      jsonResponse(res, 200, { disable_signup: false, mailer_autoconfirm: true, external: { email: true } }); return;
    }
    if (req.method === 'POST' && url.pathname === '/auth/v1/signup') {
      callCounts.signUp++;
      const email = String(body.email || '').toLowerCase();
      if (authUsers.has(email)) { jsonResponse(res, 400, { code: 'user_already_exists', msg: 'User already registered' }); return; }
      const user = { id: randomUUID(), email, password: body.password, displayName: body.data?.display_name || '' };
      authUsers.set(email, user);
      const accessToken = randomBytes(32).toString('base64url');
      authTokens.set(accessToken, user);
      jsonResponse(res, 200, { user: { id: user.id, email, identities: [{ id: user.id }] }, access_token: accessToken, expires_at: Math.floor(Date.now() / 1000) + 3600 }); return;
    }
    if (req.method === 'POST' && url.pathname === '/auth/v1/token') {
      callCounts.signIn++;
      const user = authUsers.get(String(body.email || '').toLowerCase());
      if (!user || user.password !== body.password) { jsonResponse(res, 400, { code: 'invalid_credentials', msg: 'Invalid login credentials' }); return; }
      const accessToken = randomBytes(32).toString('base64url');
      authTokens.set(accessToken, user);
      jsonResponse(res, 200, { user: { id: user.id, email: user.email }, access_token: accessToken, expires_at: Math.floor(Date.now() / 1000) + 3600 }); return;
    }
    if (req.method === 'GET' && url.pathname === '/auth/v1/user') {
      callCounts.getUser++;
      const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const user = authTokens.get(token);
      if (!user) { jsonResponse(res, 401, { code: 'invalid_token', msg: 'Invalid token' }); return; }
      jsonResponse(res, 200, { id: user.id, email: user.email }); return;
    }
    if (req.method === 'POST' && url.pathname === '/auth/v1/logout') {
      callCounts.logout++;
      // Keep the provider token valid to prove the DB digest revocation is enforced locally.
      jsonResponse(res, 503, { msg: 'simulated upstream sign-out outage' }); return;
    }
    jsonResponse(res, 404, { msg: 'Unknown test Auth route' });
  });
  fakeAuthServer.listen(0, '127.0.0.1');
  return once(fakeAuthServer, 'listening').then(() => fakeAuthServer.address().port);
}

async function previewTimeoutRunner() {
  const realRunner = process.env.FINTRUST_LENDING_RUNNER;
  if (!realRunner || !path.isAbsolute(realRunner) || process.env.FINTRUST_LENDING_MODE !== 'soroban-local') {
    throw new Error('Preview timeout smoke needs soroban-local mode and an absolute runner path.');
  }
  const runner = path.join(cluster,'preview-timeout-runner.cjs');
  const marker = path.join(cluster,'preview-timeout-injected');
  await writeFile(runner,`#!${process.execPath}
const {spawnSync}=require('node:child_process');
const {existsSync,writeFileSync}=require('node:fs');
let input='';
process.stdin.setEncoding('utf8');
process.stdin.on('data',chunk=>input+=chunk);
process.stdin.on('end',()=>{
  const marker=${JSON.stringify(marker)};
  if (JSON.parse(input).some(call=>['evaluate','evaluate_lookup','evaluate_dti_lookup'].includes(call.function)) && !existsSync(marker)) {
    writeFileSync(marker,'injected');
    setTimeout(()=>process.exit(1),12000);
    return;
  }
  const {stdout,status}=spawnSync(${JSON.stringify(realRunner)},process.argv.slice(2),{input});
  if (stdout) process.stdout.write(stdout);
  process.exitCode=status ?? 1;
});
`,{mode:0o700});
  return runner;
}

async function startApi(databaseUrl, authPort) {
  apiLogs = '';
  apiPort = keepLendingUi ? Number(process.env.FINTRUST_LENDING_UI_PORT || 4020) : 41000 + Math.floor(Math.random() * 10000);
  const lendingSmoke = process.env.FINTRUST_RUN_LENDING_REVIEW_SMOKE === '1';
  const timeoutRunner = lendingSmoke && process.env.FINTRUST_PREVIEW_EXPECT_TIMEOUT === '1'
    ? await previewTimeoutRunner() : null;
  const preload = lendingSmoke ? ['--import', path.join(root, 'services/api/test/lending-gemini-smoke-stub.mjs')] : [];
  if (!keepLendingUi) {
    const emailStub = path.join(cluster, 'email-test.mjs');
    await writeFile(emailStub, `
      const original = globalThis.fetch;
      globalThis.fetch = (url, init) => String(url) === 'https://api.resend.com/emails'
        ? original('http://127.0.0.1:${authPort}/test-email', {
          ...init, headers: { ...init.headers, apikey: 'test-publishable-key' },
        }) : original(url, init);
    `);
    preload.push('--import', emailStub);
  }
  apiProcess = spawn(process.execPath, [...preload, path.join(root, 'services/api/src/v02-server.mjs')], {
    cwd: root,
    env: {
      ...process.env,
      FINTRUST_ENV: 'demo',
      ...(!keepLendingUi ? { EMAIL_PROVIDER: 'resend', EMAIL_FROM: 'FinTrust Smoke <sender@example.test>',
        RESEND_API_KEY: 'test-adapter', OTP_SECRET: 'local-test-otp-secret-only-32-bytes' } : {}),
      ...(timeoutRunner ? {FINTRUST_LENDING_RUNNER:timeoutRunner} : {}),
      ...(lendingSmoke ? { FINTRUST_LENDING_GEMINI_KEY: 'local-smoke-stub', FINTRUST_LENDING_GEMINI_MODEL: 'gemini-smoke', FINTRUST_LENDING_DEMO_CONTROLS: '1' } : {}),
      FINTRUST_DEBUG_ERRORS: '1',
      FINTRUST_INVITATION_SECRET: 'local-smoke-invitation-key-only-32-bytes',
      DATABASE_URL: databaseUrl,
      SUPABASE_URL: `http://127.0.0.1:${authPort}`,
      SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
      PORT: String(apiPort)
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  apiProcess.stdout.on('data', (chunk) => { apiLogs += chunk.toString(); });
  apiProcess.stderr.on('data', (chunk) => { apiLogs += chunk.toString(); });
  const base = `http://127.0.0.1:${apiPort}/api/v2`;
  for (let i = 0; i < 70; i++) {
    if (apiProcess.exitCode !== null) throw new Error(`v0.2 API exited before startup: ${apiLogs}`);
    try {
      const response = await fetch(`${base}/health`);
      if (response.ok) return base;
    } catch { /* continue until startup or timeout */ }
    await delay(100);
  }
  await stopProcess(apiProcess);
  throw new Error(`v0.2 API startup timed out: ${apiLogs}`);
}

async function request(base, method, route, { body, token, requestKey } = {}) {
  const response = await fetch(base + route, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(requestKey ? { 'Idempotency-Key': requestKey } : {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  return { status: response.status, json: await response.json() };
}

function assertOk(result, status, label) {
  assert.equal(result.status, status, `${label}: ${JSON.stringify(result.json)}\n${apiLogs}`);
  return result.json.data;
}

async function smokeLenderOnboarding(base, admin, password) {
  const owner = '/lender/onboarding';
  const queue = '/admin/lender-onboarding';
  const email = 'onboarding-owner@fintrust.example';
  const register = async (address) => assertOk(await request(base, 'POST', owner + '/register', {
    body: { email: address, password, confirmPassword: password, acceptedTerms: true },
  }), 201, 'register through OTP onboarding');
  const login = async (address) => assertOk(await request(base, 'POST', '/auth/login', { body: { email: address, password } }), 200, 'company email login');
  const codeFor = (address) => receivedMail.get(address).at(-1).text.match(/\b\d{6}\b/)[0];
  const registration = await register(email);
  const id = registration.organization.id;
  assert.equal(registration.otpSent, true);
  assert.equal(registration.code, undefined);
  const firstCode = codeFor(email);
  const signedIn = await login(email);
  const auth = { token: signedIn.token };
  assert.equal(signedIn.session.lenderOnboardingRequired, true);
  const verify = (code, credentials = auth) => request(base, 'POST', owner + '/otp/verify', { ...credentials, body: { code } });
  const resend = () => request(base, 'POST', owner + '/otp/send', auth);
  const details = () => request(base, 'GET', owner, auth);
  assert.equal(assertOk(await details(), 200, 'OTP state').status, 'EMAIL_UNVERIFIED');
  assert.equal((await request(base, 'POST', '/auth/register', {
    body: { kind: 'LENDER', credentials: { email, password } },
  })).status, 422, 'legacy registration does not bypass OTP');
  assert.equal((await request(base, 'POST', owner + '/register', {
    body: { email, password, confirmPassword: password, acceptedTerms: true },
  })).status, 409, 'company email duplicate');
  assert.equal((await request(base, 'GET', '/lender/organization', auth)).status, 403);
  assert.equal((await request(base, 'POST', '/lender/package-versions', { ...auth, body: {} })).status, 403);
  assert.equal((await request(base, 'PUT', owner, { ...auth, body: { profile: { name: 'Bypass' } } })).status, 403);
  assert.equal((await resend()).status, 429, 'resend cooldown');
  const older = () => sqlAdmin(`UPDATE fintrust.email_otp_challenges SET created_at=created_at-interval '6 minutes',
    expires_at=now()-interval '1 second' WHERE user_id='${registration.userId}' AND consumed_at IS NULL`);
  older();
  assert.equal((await verify(firstCode)).status, 422, 'expired code');
  assertOk(await resend(), 200, 'resend expired challenge');
  const secondCode = codeFor(email);
  const wrong = secondCode === '123456' ? '234567' : '123456';
  const invalid = firstCode === secondCode ? wrong : firstCode;
  for (let attempt = 0; attempt < 5; attempt++) assert.equal((await verify(invalid)).status, 422, 'invalid code');
  assert.equal((await verify(secondCode)).status, 429, 'challenge attempt limit');
  older();
  assertOk(await resend(), 200, 'resend after attempt limit');
  const thirdCode = codeFor(email);
  sqlAdmin(`INSERT INTO fintrust.email_otp_limits(scope,action)
    SELECT scope, 'send' FROM (SELECT DISTINCT scope FROM fintrust.email_otp_limits WHERE action='send') s
    CROSS JOIN generate_series(1,30)`);
  older();
  assert.equal((await resend()).status, 429, 'send limit survives cooldown');
  sqlAdmin("DELETE FROM fintrust.email_otp_limits WHERE action='send'");
  assertOk(await resend(), 200, 'resend after limit window');
  const finalCode = codeFor(email);
  assert.match(thirdCode, /^\d{6}$/);
  const otherEmail = 'second-owner@fintrust.example';
  const otherRegistration = await register(otherEmail);
  const other = { token: (await login(otherEmail)).token };
  const otherCode = codeFor(otherEmail);
  assert.equal((await verify(finalCode === otherCode ? wrong === otherCode ? '345678' : wrong : finalCode, other)).status, 422);
  const verifyResults = await Promise.all([verify(finalCode), verify(finalCode)]);
  assert.deepEqual(verifyResults.map(result => result.status).sort(), [200, 409], 'atomic OTP consume');
  assert.equal((await login(email)).session.emailVerified, true, 'verified email persisted');
  assert.equal((await verify(finalCode)).status, 409, 'cannot replay consumed code');

  const profile = { name: 'Bank Onboarding Smoke', shortName: 'BOS', kind: 'BANK',
    registrationNumber: 'ONB-SMOKE-01', supportEmail: 'support@fintrust.example',
    phone: '0901234567', province: 'Hà Nội', address: 'Số 1, Hà Nội' };
  const representative = { name: 'Người đại diện mẫu', title: 'Giám đốc',
    email: 'lead@fintrust.example', phone: '0901234567', identityNumber: 'ID999999' };
  const submit = (credentials = auth, version = 0) => request(base, 'POST', owner + '/submit',
    { ...credentials, body: { version, confirmAccuracy: true, acceptVerification: true } });
  const save = (data, credentials = auth) => request(base, 'PUT', owner, { ...credentials, body: data });
  assert.equal((await submit()).status, 422, 'missing required data');
  assertOk(await save({ profile, representative, step: 4 }), 200, 'save verified draft');
  assert.equal(assertOk(await details(), 200, 'resume saved draft').profile.registrationNumber, profile.registrationNumber);
  assert.equal((await submit()).status, 422, 'missing required documents');
  const pdf = Buffer.from('%PDF-1.4\n% synthetic test document\n%%EOF');
  const file = (kind, name, content = pdf, credentials = auth) => fetch(base + owner + '/documents/' + kind + '?name=' + name, {
    method: 'PUT', headers: { Authorization: 'Bearer ' + credentials.token }, body: content,
  });
  assert.equal((await file('LICENSE', 'bad.pdf', Buffer.from('fake'))).status, 422);
  for (const kind of ['LICENSE', 'REGISTRATION', 'REPRESENTATIVE_ID']) {
    assert.equal((await file(kind, kind + '.pdf')).status, 200);
  }
  const doc = assertOk(await details(), 200, 'document metadata').documents[0];
  const docPath = `${owner}/${id}/document/${doc.id}`;
  assert.equal((await fetch(base + docPath, { headers: { Authorization: 'Bearer ' + other.token } })).status, 403);
  assert.equal((await fetch(base + docPath)).status, 401);
  const submissions = await Promise.all([submit(), submit()]);
  assert.ok(submissions.every(result => result.status === 200 && result.json.data.version === 1));
  assert.equal((await save({ profile })).status, 409, 'freeze while reviewing');
  const listed = assertOk(await request(base, 'GET', queue, admin), 200, 'Admin queue');
  assert.equal(listed.find(application => application.id === id)?.version, 1);
  const decide = (action, version, target = id) => request(base, 'POST', `${queue}/${target}/decision`,
    { ...admin, body: { action, reason: 'Kiểm thử xác minh', version } });
  const legacyDecision = await request(base, 'POST', `/admin/organizations/${id}/decision`,
    { ...admin, requestKey: 'onboarding-bypass', body: { action: 'APPROVE', reason: 'Bypass' } });
  assert.equal(legacyDecision.status, 409);
  assert.equal(assertOk(await decide('REQUEST_REVISION', 1), 200, 'request revision').status, 'NEEDS_REVISION');
  assert.equal((await file('LICENSE', 'revised.pdf')).status, 200);
  assert.equal((await submit()).status, 409, 'old submit retries cannot resubmit a revision');
  assert.equal(assertOk(await submit(auth, 1), 200, 'resubmit').version, 2);
  assert.equal((await decide('APPROVE', 1)).status, 409, 'stale review decision');
  const detail = assertOk(await request(base, 'GET', queue + '/' + id, admin), 200, 'Admin history');
  assert.equal(detail.versions.length, 2);
  assert.equal(detail.history.length, 3);
  const downloaded = await fetch(base + queue + '/' + id + '/document/' + doc.id, {
    headers: { Authorization: 'Bearer ' + admin.token },
  });
  assert.equal(downloaded.status, 200);
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), pdf);
  assert.equal(assertOk(await decide('APPROVE', 2), 200, 'activate verified organization').status, 'ACTIVE');
  assert.equal((await decide('APPROVE', 2)).status, 409);
  assert.equal((await request(base, 'GET', '/lender/organization', auth)).status, 200);

  assertOk(await verify(otherCode, other), 200, 'verify second owner');
  assertOk(await save({ profile: { ...profile, name: 'Second Bank Onboarding Smoke', registrationNumber: 'ONB-SMOKE-02' },
    representative, step: 4 }, other), 200, 'draft second organization');
  for (const kind of ['LICENSE', 'REGISTRATION', 'REPRESENTATIVE_ID']) {
    assert.equal((await file(kind, kind + '.pdf', pdf, other)).status, 200);
  }
  assertOk(await submit(other), 200, 'submit second organization');
  assert.equal(assertOk(await decide('DECLINE', 1, otherRegistration.organization.id), 200, 'decline second organization').status, 'REJECTED');
  assert.equal((await request(base, 'GET', '/lender/organization', other)).status, 403);
  assert.equal(assertOk(await request(base, 'GET', owner, other), 200, 'declined owner can track').decisionNote, 'Kiểm thử xác minh');
  console.log('PASS lender onboarding OTP, limits, private legal documents, resume, revision, idempotent submission, rejection and activation');
}

try {
  run(path.join(pgBin, 'initdb'), ['-D', data, '-U', 'fintrust_test_admin', '-A', 'trust', '--no-locale', '-E', 'UTF8',
    '--set', 'shared_memory_type=mmap', '--set', 'dynamic_shared_memory_type=mmap']);
  await startPostgres();
  applySqlFile(path.join(root, 'supabase/bootstrap_demo_roles.sql'));
  sqlAdmin('ALTER ROLE fintrust_runtime LOGIN');
  for (const file of (await readdir(path.join(root, 'supabase/migrations'))).sort()) {
    if (['202612130002_fts_terminology.sql','202612140001_fts_four_factor.sql','202612140002_lending_projected_dti.sql','202612140003_lending_exception_controls.sql','202612140004_lending_testnet_transactions.sql','202612140005_clean_borrower_fixtures.sql'].includes(file) || /^\d+_(v02|v03|v04)_.*\.sql$/.test(file) || /^202612(?:1000(0[1-3]|1[0123])|11000[1234])_lending_/.test(file)) {
      applySqlFile(path.join(root, 'supabase/migrations', file), true);
    }
  }
  applySqlFile(path.join(root, 'supabase/seed.sql'), true);
  applySqlFile(path.join(root, 'supabase/seed_v04_financial_scenarios.sql'), true);
  const provisionSubject = randomUUID();
  const provisionEmail = 'missing-data-local-smoke@gmail.com';
  const provisionSql = `SET ROLE fintrust_provisioner; SELECT fintrust.bind_demo_auth_identity('user-borrower-missing','${provisionEmail}','${provisionSubject}')`;
  const boundId = sqlAdmin(provisionSql).trim();
  assert.match(boundId, /^[0-9a-f-]{36}$/i, 'provisioner should bind the expected fixture');
  assert.equal(sqlAdmin(provisionSql).trim(), boundId, 'repeating a matching provision call should be a no-op');
  applySqlFile(path.join(root, 'supabase/seed.sql'), true);
  assert.equal(sqlAdmin(`SELECT auth_subject::text FROM fintrust.users WHERE fixture_key='user-borrower-missing'`).trim(), provisionSubject,
    'seed rerun should preserve the Auth binding');
  const badProvision = spawnSync(psql, [
    '-X', '-qAt', '-h', cluster, '-p', String(pgPort), '-U', 'fintrust_test_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1',
    '-c', `SET ROLE fintrust_provisioner; SELECT fintrust.bind_demo_auth_identity('user-borrower-missing','someone@example.invalid','${randomUUID()}')`
  ], { encoding: 'utf8' });
  assert.notEqual(badProvision.status, 0, 'provisioner must refuse a non-Gmail or conflicting rebind');
  sqlAdmin(`
    CREATE FUNCTION public.fail_one_auth_profile() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.email LIKE 'fintrust-recovery+%@gmail.com' THEN
        RAISE EXCEPTION 'synthetic registration failure' USING ERRCODE='23514';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER fail_one_auth_profile BEFORE INSERT ON fintrust.users
      FOR EACH ROW EXECUTE FUNCTION public.fail_one_auth_profile();
  `);

  const authPort = await startFakeAuth();
  const socketUrl = new URL(`postgresql://fintrust_runtime@localhost:${pgPort}/postgres`);
  socketUrl.searchParams.set('host', cluster);
  const databaseUrl = socketUrl.toString();
  let base = await startApi(databaseUrl, authPort);
  const recoveryEmail = 'fintrust-recovery+local@gmail.com';
  const recoveryPassword = 'FinTrustLocal!Password123';
  const failedFirstAttempt = await request(base, 'POST', '/auth/register', { body: {
    kind: 'BORROWER', credentials: { email: recoveryEmail, password: recoveryPassword }, displayName: 'Recovery Borrower'
  } });
  assert.equal(failedFirstAttempt.status, 503, 'synthetic DB failure should surface as unavailable');
  sqlAdmin('DROP TRIGGER fail_one_auth_profile ON fintrust.users; DROP FUNCTION public.fail_one_auth_profile();');
  const recovered = assertOk(await request(base, 'POST', '/auth/register', { body: {
    kind: 'BORROWER', credentials: { email: recoveryEmail, password: recoveryPassword }, displayName: 'Recovery Borrower'
  } }), 201, 'retry after Auth-only identity');
  assert.equal(recovered.kind, 'BORROWER');
  const recoveryUser = authUsers.get(recoveryEmail);
  assert.ok(recoveryUser, 'Auth identity should be reused after a profile insert failure');
  assert.equal(sqlAdmin(`SELECT count(*) FROM fintrust.users WHERE auth_subject='${recoveryUser.id}'` ).trim(), '1');

  const suffix = randomUUID().slice(0, 8);
  const borrowerEmail = `borrower-${suffix}@gmail.com`;
  const ownerAEmail = `owner-a-${suffix}@gmail.com`;
  const ownerBEmail = `owner-b-${suffix}@gmail.com`;
  const borrowerPassword = 'FinTrustBorrower!12345';
  const ownerPassword = 'FinTrustOwner!123456';
  const borrower = assertOk(await request(base, 'POST', '/auth/register', { body: {
    kind: 'BORROWER', credentials: { email: borrowerEmail, password: borrowerPassword }, displayName: 'Borrower Smoke'
  } }), 201, 'register borrower');
  const runtimePool = new Pool({ connectionString: databaseUrl });
  let ownerA;
  let ownerB;
  try {
    const legacyAuth = createAuthService({ db: runtimePool, auth: new SupabaseAuthClient({
      url: `http://127.0.0.1:${authPort}`, publishableKey: 'test-publishable-key',
    }) });
    ownerA = await legacyAuth.register({
      kind: 'LENDER', credentials: { email: ownerAEmail, password: ownerPassword },
      displayName: 'Owner A Smoke', organizationName: 'Bank A Smoke', organizationKind: 'BANK',
    });
    ownerB = await legacyAuth.register({
      kind: 'LENDER', credentials: { email: ownerBEmail, password: ownerPassword },
      displayName: 'Owner B Smoke', organizationName: 'Bank B Smoke', organizationKind: 'FINANCE_COMPANY',
    });
  } finally {
    await runtimePool.end();
  }
  assert.equal(ownerA.role, 'LENDER_OWNER');
  assert.equal(ownerB.organization.status, 'DRAFT');

  const adminAttempt = await request(base, 'POST', '/auth/register', { body: {
    kind: 'PLATFORM_ADMIN', credentials: { email: `admin-${suffix}@gmail.com`, password: ownerPassword }, displayName: 'Not Admin'
  } });
  assert.equal(adminAttempt.status, 422, 'client cannot register a privileged role');
  const duplicate = await request(base, 'POST', '/auth/register', { body: {
    kind: 'BORROWER', credentials: { email: ownerAEmail, password: ownerPassword }, displayName: 'Duplicate Owner'
  } });
  assert.equal(duplicate.status, 409, 'duplicate Gmail must not create a second profile');
  assert.equal(sqlAdmin(`SELECT count(*) FROM fintrust.users WHERE lower(email)=lower('${ownerAEmail}')`).trim(), '1');
  assert.equal(sqlAdmin(`SELECT count(*) FROM fintrust.organizations WHERE name='Duplicate Org'`).trim(), '0');

  const badPassword = await request(base, 'POST', '/auth/login', { body: { email: borrowerEmail, password: 'WrongPassword!123' } });
  assert.equal(badPassword.status, 401, 'wrong password must be denied');
  const borrowerLogin = assertOk(await request(base, 'POST', '/auth/login', { body: { email: borrowerEmail, password: borrowerPassword } }), 200, 'borrower login');
  assert.equal(borrowerLogin.session.userId, borrower.userId);
  assert.equal(borrowerLogin.session.role, 'BORROWER');
  assert.equal(borrowerLogin.session.emailVerified, false);
  let ownerLogin = assertOk(await request(base, 'POST', '/auth/login', { body: { email: ownerAEmail, password: ownerPassword } }), 200, 'owner login');
  assert.equal(ownerLogin.session.role, 'LENDER_OWNER');
  assert.equal(ownerLogin.session.organizationId, ownerA.organization.id);
  const crossTenant = assertOk(await request(base, 'GET', `/auth/session?organizationId=${encodeURIComponent(ownerB.organization.id)}`, { token: ownerLogin.token }), 200, 'session tenant override');
  assert.equal(crossTenant.organizationId, ownerA.organization.id, 'client-supplied organization must not change DB-derived session');
  assert.equal(crossTenant.role, 'LENDER_OWNER');

  await stopProcess(apiProcess);
  base = await startApi(databaseUrl, authPort);
  const persistedSession = assertOk(await request(base, 'GET', '/auth/session', { token: ownerLogin.token }), 200, 'session after API restart');
  assert.equal(persistedSession.userId, ownerA.userId);
  const logout = assertOk(await request(base, 'POST', '/auth/logout', { token: ownerLogin.token }), 200, 'logout with upstream outage');
  assert.equal(logout, null);
  const afterLogout = await request(base, 'GET', '/auth/session', { token: ownerLogin.token });
  assert.equal(afterLogout.status, 401, 'DB digest revocation must block a token even if upstream sign-out failed');
  ownerLogin = assertOk(await request(base, 'POST', '/auth/login', { body: { email: ownerAEmail, password: ownerPassword } }), 200, 'login after restart and logout');
  assert.equal(ownerLogin.session.organizationId, ownerA.organization.id);

  const dbSummary = sqlAdmin(`
    SELECT (SELECT count(*) FROM fintrust.users)||'|'||
           (SELECT count(*) FROM fintrust.organizations)||'|'||
           (SELECT count(*) FROM fintrust.audit_events WHERE action IN ('BORROWER_REGISTERED','LENDER_OWNER_REGISTERED'))||'|'||
           (SELECT count(*) FROM fintrust.auth_sessions WHERE octet_length(token_digest)=32)||'|'||
           (SELECT count(*) FROM fintrust.auth_sessions WHERE revoked_at IS NOT NULL)
  `).trim();
  assert.equal(dbSummary, '19|7|4|3|1', 'profiles, organizations, audit and session digests persisted');
  assert.equal(sqlAdmin("SELECT count(*) FROM fintrust.users WHERE auth_subject IS NOT NULL").trim(), '5',
    'one fixture binding plus four newly registered identities should persist');
  const privileges = sqlAdmin(`
    SELECT has_table_privilege('fintrust_runtime','fintrust.users','INSERT')||'|'||
           has_table_privilege('fintrust_runtime','fintrust.users','UPDATE')||'|'||
           has_function_privilege('fintrust_runtime','fintrust.bind_demo_auth_identity(text,text,uuid)','EXECUTE')||'|'||
           has_function_privilege('fintrust_provisioner','fintrust.bind_demo_auth_identity(text,text,uuid)','EXECUTE')||'|'||
           has_table_privilege('fintrust_provisioner','fintrust.users','SELECT')
  `).trim();
  assert.equal(privileges, 'true|false|false|true|false', 'runtime and demo provisioner capabilities must stay separate');
  assert.equal(authUsers.size, 4, 'three normal users and one recovered auth identity');
  assert.equal(callCounts.signUp, 6);
  assert.equal(callCounts.signIn, 6, 'wrong password, duplicate signup recovery, and successful logins');
  assert.ok(callCounts.getUser >= 3);
  assert.ok(callCounts.logout >= 4);
  const adminEmail = 'phase04-admin-local@gmail.com';
  const adminSubject = randomUUID();
  sqlAdmin(`SET ROLE fintrust_provisioner; SELECT fintrust.bind_demo_auth_identity('user-admin','${adminEmail}','${adminSubject}')`);
  authUsers.set(adminEmail, { id: adminSubject, email: adminEmail, password: ownerPassword });
  const admin = assertOk(await request(base, 'POST', '/auth/login', {
    body: { email: adminEmail, password: ownerPassword },
  }), 200, 'platform admin login');
  assert.equal(admin.session.role, 'PLATFORM_ADMIN');
  const ownerContext = { token: ownerLogin.token };
  const adminContext = { token: admin.token };
  if (!keepLendingUi) {
    await smokeLenderOnboarding(base, adminContext, ownerPassword);
  }
  const orgPath = '/lender/organization';
  const queue = '/admin/organizations';
  const orgDecision = `${queue}/${ownerA.organization.id}/decision`;

  assert.equal(assertOk(await request(base, 'GET', orgPath, ownerContext), 200, 'read own organization').id, ownerA.organization.id);
  assert.equal((await request(base, 'GET', queue, ownerContext)).status, 403);
  assert.equal((await request(base, 'POST', `${orgPath}/submit`, {
    token: borrowerLogin.token, body: { summary: 'borrower attempt' },
  })).status, 403);
  assert.equal((await request(base, 'POST', orgDecision, {
    ...adminContext, requestKey: 'before-submission', body: { action: 'APPROVE', reason: 'too early' },
  })).status, 409);

  const submitted = assertOk(await request(base, 'POST', `${orgPath}/submit`, {
    ...ownerContext, body: { summary: 'Hồ sơ thử nghiệm', organizationId: ownerB.organization.id },
  }), 200, 'owner submits own organization');
  assert.equal(submitted.id, ownerA.organization.id);
  assert.equal(submitted.status, 'PENDING_VERIFICATION');
  const list = assertOk(await request(base, 'GET', queue, adminContext), 200, 'admin verification queue');
  assert.equal(list.find((org) => org.id === submitted.id)?.submissionSummary, 'Hồ sơ thử nghiệm');
  assert.equal(list.find((org) => org.id === ownerB.organization.id)?.status, 'DRAFT');

  const approve = { ...adminContext, requestKey: 'test-approve', body: { action: 'APPROVE', reason: 'Đã kiểm tra hồ sơ' } };
  const approved = assertOk(await request(base, 'POST', orgDecision, approve), 200, 'approve organization');
  assert.equal(approved.status, 'ACTIVE');
  assert.deepEqual(assertOk(await request(base, 'POST', orgDecision, approve), 200, 'replay approval'), approved);
  assert.equal((await request(base, 'POST', orgDecision, {
    ...approve, body: { ...approve.body, reason: 'Different reason' },
  })).json.error.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(sqlAdmin(`SELECT count(*) FROM fintrust.audit_events WHERE target_id='${submitted.id}'
    AND action='ORGANIZATION_APPROVE' AND organization_review_note='Đã kiểm tra hồ sơ'`).trim(), '1');
  for (const [action, status] of [['SUSPEND', 'SUSPENDED'], ['REACTIVATE', 'ACTIVE']]) {
    const result = assertOk(await request(base, 'POST', orgDecision, {
      ...adminContext, requestKey: action, body: { action, reason: 'Kiểm tra vòng đời' },
    }), 200, action);
    assert.equal(result.status, status);
  }
  assert.equal(assertOk(await request(base, 'GET', orgPath, ownerContext), 200, 'read updated state').status, 'ACTIVE');
  if (!keepLendingUi) {
    const brand = `${orgPath}/profile`;
    const publicBrand = id => `/public/organizations/${id}/brand`;
    const secondOwner = assertOk(await request(base, 'POST', '/auth/login', {
      body: { email: ownerBEmail, password: ownerPassword },
    }), 200, 'second brand owner login');
    const secondContext = { token: secondOwner.token };
    const avatar = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP9sAAAAASUVORK5CYII=';
    const body = {
      version: 0, shortDescription: 'Mô tả thương hiệu thử nghiệm',
      detailedDescription: 'Giới thiệu đầy đủ', website: 'https://example.org',
      publicContact: 'support@example.org', avatar, cover: avatar,
    };
    const first = assertOk(await request(base, 'PATCH', brand, {
      ...ownerContext, body: { ...body, organizationId: ownerB.organization.id },
    }), 200, 'bank owner saves their own branding');
    assert.equal(first.id, ownerA.organization.id);
    assert.equal(first.kind, 'BANK');
    assert.deepEqual(assertOk(await request(base, 'GET', brand, ownerContext), 200, 'reload bank branding'), first);
    assert.equal((await request(base, 'PATCH', brand, { ...ownerContext, body })).status, 409);
    assert.equal((await request(base, 'PATCH', brand, {
      ...ownerContext, body: { ...body, version: first.version, avatar: 'data:image/png;base64,AAAA' },
    })).status, 422);
    assert.equal((await request(base, 'PATCH', brand, { token: borrowerLogin.token, body })).status, 403);
    const finance = assertOk(await request(base, 'GET', brand, secondContext), 200, 'isolated finance company branding');
    assert.equal(finance.kind, 'FINANCE_COMPANY');
    assert.equal(finance.version, 0);
    assert.equal(finance.avatarUrl, null);
    const financeSaved = assertOk(await request(base, 'PATCH', brand, {
      ...secondContext, body: { ...body, shortDescription: 'Thương hiệu công ty tài chính' },
    }), 200, 'finance company owner uses the same form data');
    assert.equal(financeSaved.id, ownerB.organization.id);
    assert.equal((await request(base, 'GET', publicBrand(finance.id))).status, 404, 'draft profile stays private');
    const published = assertOk(await request(base, 'GET', publicBrand(first.id)), 200, 'public brand');
    assert.equal(published.shortDescription, body.shortDescription);
    const image = await fetch(base + published.avatarUrl);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), Buffer.from(avatar.split(',')[1], 'base64'));
    const cleared = assertOk(await request(base, 'PATCH', brand, {
      ...ownerContext, body: { ...body, version: first.version, avatar: null, cover: undefined },
    }), 200, 'remove logo while keeping cover');
    assert.equal(cleared.avatarUrl, null);
    assert.equal(cleared.coverUrl, avatar);
    console.log('PASS organization branding · bank and finance company, reload, isolation, validation, public media and remove');
  }
  await smokePhase04({
    send: (method,route,options) => request(base,method,route,options), sqlAdmin,
    ownerA, ownerB, ownerContext, adminContext, ownerBEmail, ownerPassword, adminDecision: orgDecision
  });
  // Preserve the legacy Phase 05 scenario explicitly. New registrations use the v0.4 bank-link smoke.
  sqlAdmin(`UPDATE fintrust.borrowers SET legacy_identity_allowed=true
    WHERE user_id IN (SELECT id FROM fintrust.users WHERE email IN ('${borrowerEmail}','${recoveryEmail}'))`);
  await smokePhase05({
    send: (method,route,options) => request(base,method,route,options), sqlAdmin,
    borrowerLogin, ownerContext,
    borrowerCredentials: {email:borrowerEmail,password:borrowerPassword},
    otherCredentials: {email:recoveryEmail,password:recoveryPassword},
    restartApi: async () => {
      await stopProcess(apiProcess);
      base = await startApi(databaseUrl,authPort);
    }
  });
  async function loginForPhase06(email,password=ownerPassword) {
    const info = assertOk(await request(base,'POST','/auth/login',{body:{email,password}}),200,'Phase 06 fixture login');
    return {token:info.token,userId:info.session.userId};
  }
  await smokePhase06({
    send: (method,route,options) => request(base,method,route,options), sqlAdmin, adminContext,
    otherTenant: await loginForPhase06(ownerBEmail),
    noShareBorrower: await loginForPhase06(borrowerEmail,borrowerPassword),
    loginFixture: async key => {
      const email = key+'-phase06-local@gmail.com';
      const subject = randomUUID();
      sqlAdmin(`SET ROLE fintrust_provisioner; SELECT fintrust.bind_demo_auth_identity('${key}','${email}','${subject}')`);
      authUsers.set(email,{id:subject,email,password:ownerPassword});
      return loginForPhase06(email);
    },
    loginSecondAdmin: async () => {
      const email = 'phase06-second-admin-local@gmail.com';
      const subject = randomUUID();
      sqlAdmin(`INSERT INTO fintrust.users(auth_subject,email,display_name,kind)
        VALUES('${subject}','${email}','Phase 06 Second Admin','PLATFORM_ADMIN')`);
      authUsers.set(email,{id:subject,email,password:ownerPassword});
      return loginForPhase06(email);
    },
    download: async (path,{token}) => {
      const response = await fetch(base+path.replace(/^\/api\/v2/,''),{headers:{Authorization:`Bearer ${token}`}});
      return {status:response.status,bytes:Buffer.from(await response.arrayBuffer()),
        contentType:response.headers.get('content-type'),disposition:response.headers.get('content-disposition'),
        etag:response.headers.get('etag')};
    }
  });
  await smokePhase07({
    send: (method,route,options) => request(base,method,route,options),
    sqlAdmin, adminContext,
    lender: await loginForPhase06('user-hd-owner-phase06-local@gmail.com'),
    outsider: await loginForPhase06(ownerBEmail)
  });
  if (process.env.FINTRUST_RUN_LENDING_REVIEW_SMOKE === '1') {
    const authProbe = await fetch(`http://127.0.0.1:${authPort}/auth/v1/settings`,
      { headers: { apikey: 'test-publishable-key' } });
    assert.equal(authProbe.status, 200, 'fake Auth server should remain available for lending smoke');
    const lendingDatabaseUrl = new URL(`postgresql://fintrust_test_admin@localhost:${pgPort}/postgres`);
    lendingDatabaseUrl.searchParams.set('host', cluster);
    const lendingSmoke = spawn(process.execPath, [path.join(root, 'services/api/test/smoke-lending-review.mjs')], {
      env: { ...process.env,
        FINTRUST_LENDING_SMOKE_API: base,
        FINTRUST_LENDING_SMOKE_DB: lendingDatabaseUrl.href,
        FINTRUST_LENDING_SMOKE_AUTH: `http://127.0.0.1:${authPort}`,
        FINTRUST_LENDING_SMOKE_AUTH_KEY: 'test-publishable-key',
        FINTRUST_LENDING_UI_SESSION_FILE: keepLendingUi ? uiSessionFile : ''
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let lendingStdout = '';
    let lendingStderr = '';
    lendingSmoke.stdout.on('data', chunk => { lendingStdout += chunk.toString(); });
    lendingSmoke.stderr.on('data', chunk => { lendingStderr += chunk.toString(); });
    const [lendingStatus] = await once(lendingSmoke, 'exit');
    if (lendingStatus !== 0) {
      throw new Error(`Lending review smoke failed:\n${lendingStdout}\n${lendingStderr}\n${apiLogs}`);
    }
    console.log(lendingStdout.trim());
  }
  if (process.env.FINTRUST_UI_SIMULATOR_ID) {
    const lender = await loginForPhase06('user-hd-owner-phase06-local@gmail.com');
    const packages = assertOk(await request(base,'GET','/public/packages'),200,'public catalog');
    const pkg = packages.find(item=>item.organizationName.includes('Hải Đăng'));
    const secret = randomUUID();
    const reviewServer = createServer(async (req,res)=>{
      try {
        const [,key,encodedEmail] = new URL(req.url,'http://localhost').pathname.split('/');
        if (key !== secret || !encodedEmail) return jsonResponse(res,404,{});
        const email = decodeURIComponent(encodedEmail);
        assert.match(email,/^p05\.ios\.\d+@gmail\.com$/);
        const id = sqlAdmin(`SELECT a.id FROM fintrust.applications a JOIN fintrust.users u ON u.id=a.borrower_id
          WHERE u.email='${email}' AND a.submitted_at IS NOT NULL`).trim();
        assert.match(id,/^[a-f0-9-]{36}$/);
        for (const [scope,context,decision] of [['admin',adminContext,'APPROVE'],['lender',lender,'AGREE']]) {
          const route = `/${scope}/applications/${id}`;
          const pdf = assertOk(await request(base,'GET',route+'/report',context),200,'report metadata');
          const content = await fetch(base+pdf.pdfPath.replace(/^\/api\/v2/,''),{headers:{Authorization:`Bearer ${context.token}`}});
          assert.equal(content.headers.get('content-type'),'application/pdf');
          assert.ok(Buffer.from(await content.arrayBuffer()).toString().startsWith('%PDF-'));
          assertOk(await request(base,'PUT',`${route}/report/versions/${pdf.pdfVersionId}/viewed`,context),200,'view PDF');
          assertOk(await request(base,'POST',route+'/decision',{...context,requestKey:randomUUID(),
            body:{decision,reason:'Local Simulator smoke',reportVersionId:pdf.pdfVersionId}}),200,decision);
        }
        jsonResponse(res,200,{id});
      } catch (error) {
        console.error(error.message);
        jsonResponse(res,500,{});
      }
    });
    reviewServer.listen(0,'127.0.0.1');
    await once(reviewServer,'listening');
    try {
      const ui = spawn('xcodebuild',[
        '-project','apps/ios/FinTrust.xcodeproj','-scheme','FinTrust',
        '-destination',`id=${process.env.FINTRUST_UI_SIMULATOR_ID}`,
        '-parallel-testing-enabled','NO','-derivedDataPath',path.join(os.tmpdir(),'fintrust-phase07-build'),
        '-only-testing:FinTrustUITests/FinTrustUITests/testLiveTempDBNewBorrowerOnboardingAndPayout',
        'test','-quiet'
      ],{cwd:root,stdio:'inherit',env:{...process.env,
        TEST_RUNNER_FINTRUST_UI_LIVE_P05_TEMP_DB:'1', TEST_RUNNER_FINTRUST_TEST_API_BASE_URL:base+'/',
        TEST_RUNNER_FINTRUST_P07_PACKAGE_ID:pkg.id,
        TEST_RUNNER_FINTRUST_P07_REVIEW_URL:`http://127.0.0.1:${reviewServer.address().port}/${secret}/`
      }});
      const [code] = await once(ui,'exit');
      assert.equal(code,0,'Simulator smoke');
      console.log('PASS Simulator signup, mock onboarding, terms acceptance and receipt against temporary API');
    } finally {
      await new Promise(resolve=>reviewServer.close(resolve));
    }
  }
  console.log('PASS organization review · owner scope, admin roles, transitions, audit notes and idempotent decision');
  console.log(`PASS Auth API local smoke · PostgreSQL ${run(path.join(pgBin, 'postgres'), ['--version']).trim().split(' ').at(-1)} · ${dbSummary} users:organizations:audit:sessionDigests:revoked`);
  console.log('PASS wrong password, duplicate email, Auth-only retry, role from DB, no Admin self-signup, tenant override, logout after restart, login after restart');
  console.log('PASS runtime cannot update users or execute provisioning; provisioner can only call idempotent binder; no project writes');
  if (keepLendingUi) {
    assert.equal(process.env.FINTRUST_RUN_LENDING_REVIEW_SMOKE,'1','UI runtime requires the lending smoke fixtures.');
    if (process.env.FINTRUST_LENDING_DEMO_OLLAMA_ENABLED === '1') {
      await stopProcess(apiProcess);
      process.env.FINTRUST_OLLAMA_ENABLED = '1';
      base = await startApi(databaseUrl, authPort);
    }
    console.log(`Local lending UI API: ${base}/ · fixture IDs and local logins: ${uiSessionFile}`);
    await new Promise(resolve=>{
      const stop = () => {
        process.off('SIGINT',stop);
        process.off('SIGTERM',stop);
        apiProcess.off('exit',stop);
        resolve();
      };
      process.once('SIGINT',stop);
      process.once('SIGTERM',stop);
      apiProcess.once('exit',stop);
    });
  }
} finally {
  await stopProcess(apiProcess);
  if (fakeAuthServer?.listening) await new Promise((resolve) => fakeAuthServer.close(resolve));
  if (pgStarted) spawnSync(path.join(pgBin, 'pg_ctl'), ['-D', data, '-m', 'fast', '-w', 'stop'], { encoding: 'utf8' });
  await rm(cluster, { recursive: true, force: true });
}
