import { createLendingStellarTestnet } from './lending-stellar-testnet.mjs';
import http from 'node:http';
import { Pool } from 'pg';
import { processLendingLookup } from './lending-lookup.mjs';
import { createPhase06Routes } from './phase06-routes-v02.mjs';
import { createBorrowerService } from './borrower-v02.mjs';
import { createBorrowerIdentityService } from './borrower-identity-v04.mjs';
import { createBankLinkService } from './bank-link-v04.mjs';
import { createScoreEngine } from './score-engine-v04.mjs';
import { createScoreService } from './score-v04.mjs';
import { createLenderFloorService } from './lender-floor-v04.mjs';
import { createStaffService } from './staff-v02.mjs';
import { createCatalogService } from './catalog-v02.mjs';
import { createEmailAdapter, createEmailOtp } from './email-otp.mjs';
import { createLenderOnboarding } from './lender-onboarding.mjs';
import { createOrganizationService } from './organization-v02.mjs';
import { brandBodyLimit, createOrganizationBrandService } from './organization-brand-v02.mjs';
import { AuthApiError, SupabaseAuthClient, createAuthService } from './auth-v02.mjs';
import { blockchainConfig, createMockProofAdapter, createStellarProofAdapter } from './blockchain-adapter-v03.mjs';
import { startProofWorker } from './blockchain-worker-v03.mjs';
import { startLookupProofOutbox } from './lending-lookup-proof.mjs';
import { createLendingFixtureAdapter } from './lending-fixture-adapter.mjs';
import { createLendingSorobanLocal } from './lending-soroban-local.mjs';
import { createLendingLifecycle, expireLendingTerms, runLendingServicing } from './lending-lifecycle.mjs';
import { enqueueLifecycleProofs } from './blockchain-proof-v03.mjs';
import { createLendingBankSimulator } from './lending-bank-simulator.mjs';
import { processLendingPolicySync } from './lending-policy-demo.mjs';
import { streamDemoPreview } from './lending-preview.mjs';
import { processLendingReview } from './lending-review-worker.mjs';
import { processAssessmentAI } from './lending-assessment-ai.mjs';
import { serveWebDist } from './web-dist.mjs';

const required = ['FINTRUST_ENV', 'DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY'];
for (const name of required) {
  if (!process.env[name]?.trim()) throw new Error(`Missing required v0.2 setting: ${name}`);
}
if (!['demo', 'development'].includes(process.env.FINTRUST_ENV)) {
  throw new Error('The v0.2 API accepts only demo or development environments.');
}
if (process.env.SUPABASE_SECRET_KEY) throw new Error('Do not load SUPABASE_SECRET_KEY into the runtime API process.');

const port = Number(process.env.PORT || 4020);
const host = process.env.FINTRUST_HTTP_HOST || '127.0.0.1';
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 8, connectionTimeoutMillis: 8000 });
pool.on('error', (error) => {
  console.error('FinTrust v0.2 idle database connection lost:', error.code || error.name);
});
const auth = new SupabaseAuthClient({ url: process.env.SUPABASE_URL, publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY });
const service = createAuthService({ db: pool, auth });
const organizations = createOrganizationService(pool);
const organizationBrand = createOrganizationBrandService(pool);
const mail = createEmailAdapter(process.env);
const otp = createEmailOtp(pool, { secret: process.env.OTP_SECRET, mail });
const lenderOnboarding = createLenderOnboarding(pool, otp, mail);
const staff = createStaffService(pool, auth, process.env.FINTRUST_INVITATION_SECRET);
const catalog = createCatalogService(pool);
const borrowers = createBorrowerService(pool);
const identity = createBorrowerIdentityService(pool);
const bankLinks = createBankLinkService(pool);
const scores = createScoreService(pool, createScoreEngine(process.env), borrowers);
const floors = createLenderFloorService(pool, process.env);
const blockchain = blockchainConfig(process.env);
const dbLocation = new URL(process.env.DATABASE_URL);
const loopback = ['localhost','127.0.0.1','[::1]'];
const dbHost = dbLocation.searchParams.get('host');
const localDatabase = loopback.includes(dbLocation.hostname)
  && (!dbHost || loopback.includes(dbHost) || dbHost.startsWith('/'));
const demoProject = process.env.FINTRUST_PERSISTENT_DEMO_PROJECT;
const persistentDemo = process.env.FINTRUST_ENV === 'demo' && /^[a-z0-9]{20}$/.test(demoProject ?? '')
  && new URL(process.env.SUPABASE_URL).origin === `https://${demoProject}.supabase.co`
  && dbLocation.hostname.endsWith('.pooler.supabase.com')
  && [`fintrust_runtime.${demoProject}`, `fintrust_demo_web_ios.${demoProject}`].includes(decodeURIComponent(dbLocation.username))
  && !dbHost;
if (demoProject && !persistentDemo) throw new Error('Persistent demo project, Auth and runtime database must match.');
const demoControls = localDatabase && process.env.FINTRUST_LENDING_DEMO_CONTROLS === '1';
// A payment holds its loan lock during provider dispatch. An independent
// provider pool prevents concurrent business transactions exhausting its connections.
const simulatorPool = localDatabase || persistentDemo
  ? new Pool({connectionString:process.env.DATABASE_URL,max:2,connectionTimeoutMillis:8000}) : null;
simulatorPool?.on('error',error=>console.error('FinTrust simulator database:',error.code ?? error.name));
const lendingSimulator = simulatorPool ? createLendingBankSimulator(simulatorPool) : null;
const lendingLifecycle = createLendingLifecycle(pool,{simulator:lendingSimulator,demoControls});
const phase06 = createPhase06Routes(pool, service, readJson, blockchain,
  { simulator: lendingSimulator, demoControls });
const fixtureMode=process.env.FINTRUST_LENDING_FIXTURE==='1';
const localSoroban=process.env.FINTRUST_LENDING_MODE==='soroban-local';
const testnetLending=process.env.FINTRUST_LENDING_MODE==='testnet';
if (testnetLending && process.env.FINTRUST_ENV!=='demo') throw Error('Testnet lending requires demo mode.');
if ((fixtureMode || localSoroban || testnetLending) && !localDatabase && !persistentDemo) {
  throw new Error('The lending demo adapter requires a local database or an explicitly selected Supabase demo project.');
}
const historicalLendingAdapter=testnetLending && process.env.FINTRUST_LENDING_RUNNER && process.env.FINTRUST_LENDING_WASM
  ? createLendingSorobanLocal(process.env) : null;
const lendingAdapter=testnetLending ? createLendingStellarTestnet(pool,process.env) : localSoroban ? createLendingSorobanLocal(process.env) : fixtureMode ? createLendingFixtureAdapter() : null;

const errorStatus = {
  APPLICATION_IN_PROGRESS: 409,
  BANK_LINK_ALREADY_IN_USE: 409,
  POLICY_SYNC_PENDING: 409,
  PACKAGE_VERSION_STALE: 409,
  VALIDATION: 422,
  PRECONDITION_FAILED: 422,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INVALID_STATE: 409,
  IDEMPOTENCY_CONFLICT: 409,
  REPORT_VIEW_REQUIRED: 409,
  REPORT_VERSION_STALE: 409,
  PROFILE_VERSION_STALE: 409,
  IDENTITY_SESSION_EXPIRED: 409,
  BANK_LINK_SESSION_EXPIRED: 409,
  BANK_LINK_ACTIVE: 409,
  CONSENT_POLICY_STALE: 409,
  SAMPLE_ACCOUNT_NOT_FOUND: 422,
  SCORE_INPUT_INVALID: 422,
  SCORE_ENGINE_UNAVAILABLE: 503,
  FTS_SUGGESTION_UNAVAILABLE: 503,
  FTS_SUGGESTION_STALE: 409,
  APPLICATION_IN_PROGRESS: 409,
  BANK_LINK_ALREADY_IN_USE: 409,
  POLICY_SYNC_PENDING: 409,
  PACKAGE_VERSION_STALE: 409,
  RATE_LIMITED: 429,
  TEMPORARILY_UNAVAILABLE: 503,
  ORGANIZATION_INTAKE_PAUSED: 409,
  ORGANIZATION_OBLIGATIONS_OPEN: 409
};

function send(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store, private'
  });
  res.end(payload);
}

async function readJson(req, limit = 128 * 1024) {
  const body = (await readBody(req, limit, 'Dữ liệu gửi vượt quá dung lượng cho phép.')).toString('utf8');
  if (!body) return {};
  try {
    const value = JSON.parse(body);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object');
    return value;
  } catch {
    throw new AuthApiError(422, 'VALIDATION', 'JSON body không hợp lệ.');
  }
}

async function readDocument(req) {
  return readBody(req, 5 * 1024 * 1024, 'Tệp vượt quá 5 MB.');
}

async function readBody(req, limit, errorMessage) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw new AuthApiError(422, 'VALIDATION', errorMessage);
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function checkSignupSettings() {
  const settings = await auth.settings();
  if (settings.disable_signup !== false || settings.mailer_autoconfirm !== true || settings.external?.email !== true) {
    throw new AuthApiError(503, 'TEMPORARILY_UNAVAILABLE', 'Cấu hình đăng ký Supabase Auth demo chưa sẵn sàng.');
  }
}

async function dispatch(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key, Last-Event-ID');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, ETag');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const url = new URL(req.url, 'http://localhost');
  if (!url.pathname.startsWith('/api/v2')) {
    send(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'Không tìm thấy endpoint.' } });
    return;
  }
  const route = url.pathname.slice('/api/v2'.length) || '/';
  try {
    if (req.method === 'GET' && route === '/admin/demo-preview/events') {
      const scope = url.searchParams.get('scope');
      await streamDemoPreview(pool, service, req, res, {scoped:scope==='applications', scopedPreview:scope==='preview'});
      return;
    }
    if (req.method === 'GET' && route === '/admin/system-status') {
      const session = await service.current(req);
      if (session.role !== 'PLATFORM_ADMIN') throw new AuthApiError(403, 'FORBIDDEN', 'Tài khoản không có quyền giám sát hệ thống.');
      const [users, payouts, proofs, ollama] = await Promise.all([
        pool.query('SELECT count(*)::int AS total FROM fintrust.users'),
        pool.query(`SELECT coalesce(sum(coalesce(lp.amount_vnd, p.amount_vnd)),0) AS amount
          FROM fintrust.admin_review_scopes scope
          LEFT JOIN fintrust.lending_payouts lp ON lp.application_id=scope.application_id AND lp.status='SUCCESS'
          LEFT JOIN fintrust.payouts p ON p.application_id=scope.application_id AND p.status='SUCCESS'
          WHERE scope.admin_id=$1`, [session.userId]),
        blockchain ? pool.query(`SELECT count(*) FILTER (WHERE status='CONFIRMED')::int AS confirmed,
          count(*) FILTER (WHERE status='PENDING')::int AS pending,
          count(*) FILTER (WHERE status='FAILED')::int AS failed,
          max(confirmed_at) AS last_confirmed_at
          FROM fintrust.blockchain_proofs WHERE network=$1 AND contract_id=$2`,
        [blockchain.network, blockchain.contractId]) : null,
        process.env.FINTRUST_OLLAMA_ENABLED !== '1' ? 'DISABLED' :
          fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(1200) })
            .then(async response => response.ok && (await response.json()).models?.some(model => model.name === 'gemma2:9b')
              ? 'AVAILABLE' : 'UNAVAILABLE')
            .catch(() => 'UNAVAILABLE'),
      ]);
      send(res, 200, { ok: true, data: {
        users: users.rows[0].total,
        scopedDisbursedVnd: Number(payouts.rows[0].amount),
        blockchain: blockchain ? { network: blockchain.network, ...proofs.rows[0] } : null,
        lendingMode: testnetLending ? 'testnet' : localSoroban ? 'soroban-local' : fixtureMode ? 'fixture' : 'off',
        ollama,
      } });
      return;
    }
    if (req.method === 'GET' && route === '/health') {
      await pool.query('SELECT 1');
      send(res, 200, { ok: true, data: { status: 'ok', mode: 'postgres', contractVersion: 'fintrust-v0.2-auth.1',
        ...(lendingAdapter ? {lendingDemo:{contractVersion:'lending-demo-api-v1',
          profiles:[testnetLending?'testnet':localSoroban?'soroban-local':'fixture'],
          ...(testnetLending ? {contractId:process.env.FINTRUST_LENDING_TESTNET_CONTRACT_ID} : {}),demoControls}} : {}) } });
      return;
    }
    if (req.method === 'POST' && route === '/auth/register') {
      const input = await readJson(req);
      if (input.kind === 'LENDER') {
        throw new AuthApiError(422, 'VALIDATION', 'Đăng ký tổ chức mới qua quy trình xác thực email.');
      }
      await checkSignupSettings();
      const result = await service.register(input);
      send(res, 201, { ok: true, data: result });
      return;
    }
    const registration = route === '/lender/onboarding/register' && req.method === 'POST';
    const ip = req.socket.remoteAddress;
    if (registration) {
      otp.assertEnabled();
      const input = await readJson(req);
      await checkSignupSettings();
      const result = await service.register(input, { lenderOnboarding: true });
      let sent = true;
      try {
        await lenderOnboarding.sendCode({ ...result, organizationId: result.organization.id }, ip);
      } catch {
        sent = false; // The account already exists. A signed-in Owner can request another code.
      }
      send(res, 201, { ok: true, data: { ...result, otpSent: sent } });
      return;
    }
    if (route.startsWith('/lender/onboarding') || route.startsWith('/admin/lender-onboarding')) {
      const method = req.method;
      const session = await service.current(req);
      const ownerPath = '/lender/onboarding';
      const adminPath = '/admin/lender-onboarding';
      const adminRoute = route.match(/^\/admin\/lender-onboarding\/([^/]+)(?:\/decision)?$/);
      const download = route.match(/^\/(?:lender|admin)\/(?:lender-)?onboarding\/([^/]+)\/document\/([^/]+)$/);
      const docKind = route.match(/^\/lender\/onboarding\/documents\/([^/]+)$/)?.[1];
      let data;
      if (route === ownerPath && method === 'GET') data = await lenderOnboarding.current(session);
      else if (route === ownerPath && method === 'PUT') data = await lenderOnboarding.save(session, await readJson(req));
      else if (route === ownerPath + '/otp/send' && method === 'POST') data = await lenderOnboarding.sendCode(session, ip);
      else if (route === ownerPath + '/otp/verify' && method === 'POST') {
        data = await lenderOnboarding.verifyCode(session, ip, (await readJson(req)).code);
      } else if (route === ownerPath + '/submit' && method === 'POST') data = await lenderOnboarding.submit(session, await readJson(req));
      else if (route === adminPath && method === 'GET') data = await lenderOnboarding.list(session);
      else if (adminRoute && method === 'GET' && !route.endsWith('/decision')) data = await lenderOnboarding.adminDetail(session, adminRoute[1]);
      else if (adminRoute && method === 'POST' && route.endsWith('/decision')) {
        data = await lenderOnboarding.decide(session, adminRoute[1], await readJson(req));
      } else if (docKind && method === 'PUT') {
        if (session.role !== 'LENDER_OWNER' || !session.emailVerified) {
          throw new AuthApiError(403, 'FORBIDDEN', 'Xác thực email trước khi tải tệp.');
        }
        data = await lenderOnboarding.upload(session, docKind, url.searchParams.get('name'), await readDocument(req));
      } else if (docKind && method === 'DELETE') data = await lenderOnboarding.remove(session, docKind);
      else if (download && method === 'GET') {
        const file = await lenderOnboarding.download(session, download[1], download[2]);
        res.writeHead(200, { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
          'Content-Type': file.mime, 'Content-Length': file.content.length,
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g,
            (char) => '%' + char.charCodeAt(0).toString(16))}` });
        res.end(file.content);
        return;
      } else {
        throw new AuthApiError(404, 'NOT_FOUND', 'Không tìm thấy thao tác đăng ký.');
      }
      send(res, 200, { ok: true, data });
      return;
    }
    if (req.method === 'POST' && route === '/auth/login') {
      const result = await service.login(await readJson(req));
      send(res, 200, { ok: true, data: result });
      return;
    }
    if (req.method === 'GET' && route === '/auth/session') {
      send(res, 200, { ok: true, data: await service.current(req) });
      return;
    }
    if (req.method === 'POST' && route === '/auth/logout') {
      await service.logout(req);
      send(res, 200, { ok: true, data: null });
      return;
    }
    if (req.method === 'GET' && route === '/lender/organization') {
      send(res, 200, { ok: true, data: await organizations.current(await service.current(req)) });
      return;
    }
    if (route === '/lender/organization/profile' && ['GET', 'PATCH'].includes(req.method)) {
      const session = await service.current(req);
      const data = req.method === 'GET'
        ? await organizationBrand.current(session)
        : await organizationBrand.update(session, await readJson(req, brandBodyLimit));
      send(res, 200, { ok: true, data });
      return;
    }
    if (req.method === 'POST' && route === '/lender/organization/submit') {
      const session = await service.current(req);
      send(res, 200, { ok: true, data: await organizations.submit(session, await readJson(req)) });
      return;
    }
    if (req.method === 'GET' && route === '/admin/organizations') {
      send(res, 200, { ok: true, data: await organizations.listForReview(await service.current(req)) });
      return;
    }
    const decision = route.match(/^\/admin\/organizations\/([^/]+)\/decision$/);
    if (req.method === 'POST' && decision) {
      const session = await service.current(req);
      const data = await organizations.decide(session, decision[1], await readJson(req), req.headers['idempotency-key']);
      send(res, 200, { ok: true, data });
      return;
    }
    const requestKey = req.headers['idempotency-key'];
    const identitySession = route.match(/^\/borrower\/identity\/sessions\/([^/]+)(?:\/(complete|cancel|captures\/([^/]+)))?$/);
    let identityAction;
    if (route === '/borrower/profile') {
      if (req.method === 'GET') identityAction = session => identity.profile(session);
      if (req.method === 'PUT') identityAction = async session => identity.saveProfile(session, await readJson(req));
    } else if (req.method === 'GET' && route === '/borrower/identity/status') {
      identityAction = session => identity.status(session);
    } else if (req.method === 'POST' && route === '/borrower/identity/sessions') {
      identityAction = async session => identity.start(session, await readJson(req));
    } else if (identitySession) {
      const [, id, action, side] = identitySession;
      if (req.method === 'GET' && !action) identityAction = session => identity.session(session, id);
      if (req.method === 'PUT' && side) identityAction = async session => identity.capture(session, id, side, await readJson(req));
      if (req.method === 'POST' && action === 'complete') {
        identityAction = async session => identity.complete(session, id, await readJson(req));
      }
      if (req.method === 'POST' && action === 'cancel') {
        identityAction = async session => identity.cancel(session, id, await readJson(req));
      }
    }
    if (identityAction) {
      send(res, 200, { ok: true, data: await identityAction(await service.current(req)) });
      return;
    }
    const bankSession = route.match(/^\/borrower\/bank-link\/sessions\/([^/]+)(?:\/(confirm|cancel))?$/);
    const cancelBankLink = route.match(/^\/borrower\/bank-link\/links\/([^/]+)\/cancel$/);
    let bankAction;
    if (req.method === 'GET' && route === '/borrower/banks') {
      bankAction = session => bankLinks.banks(session);
    } else if (req.method === 'GET' && route === '/borrower/bank-link') {
      bankAction = session => bankLinks.status(session);
    } else if (req.method === 'POST' && route === '/borrower/bank-link/sessions') {
      bankAction = async session => bankLinks.start(session, await readJson(req));
    } else if (bankSession) {
      const [, id, action] = bankSession;
      if (req.method === 'GET' && !action) bankAction = session => bankLinks.session(session, id);
      if (req.method === 'POST' && action === 'confirm') {
        bankAction = async session => bankLinks.confirm(session, id, await readJson(req));
      }
      if (req.method === 'POST' && action === 'cancel') {
        bankAction = async session => bankLinks.cancelSession(session, id, await readJson(req));
      }
    } else if (req.method === 'POST' && cancelBankLink) {
      bankAction = async session => bankLinks.cancelLink(session, cancelBankLink[1], await readJson(req));
    }
    if (bankAction) {
      send(res, 200, { ok: true, data: await bankAction(await service.current(req)) });
      return;
    }
    const bankLink = route.match(/^\/borrower\/bank-accounts\/([^/]+)\/link$/);
    let phase05;
    if (req.method === 'GET' && route === '/borrower/onboarding') {
      phase05 = async () => borrowers.current(await service.current(req));
    } else if (req.method === 'GET' && route === '/borrower/score') {
      phase05 = async () => scores.get(await service.current(req));
    } else if (req.method === 'POST' && route === '/borrower/score/calculate') {
      phase05 = async () => scores.calculate(await service.current(req), await readJson(req));
    } else if (req.method === 'POST' && route === '/borrower/identity/verify') {
      phase05 = async () => borrowers.verify(await service.current(req), await readJson(req));
    } else if (req.method === 'POST' && route === '/borrower/consents') {
      phase05 = async () => borrowers.consent(await service.current(req), await readJson(req), requestKey);
    } else if (req.method === 'POST' && bankLink) {
      phase05 = async () => borrowers.link(await service.current(req), bankLink[1], await readJson(req), requestKey);
    }
    if (phase05) {
      send(res, 200, { ok: true, data: await phase05() });
      return;
    }
    const member = route.match(/^\/lender\/members\/([^/]+)$/);
    const packageVersion = route.match(/^\/lender\/package-versions\/([^/]+)(?:\/(publish|hide|policy))?$/);
    const publicPackage = route.match(/^\/public\/packages\/([^/]+)$/);
    const publicBrand = route.match(/^\/public\/organizations\/([^/]+)\/brand(?:\/(avatar|cover))?$/);
    let phase04;
    if (req.method === 'POST' && route === '/public/packages/compare') {
      phase04 = async () => catalog.compare(await readJson(req));
    } else if (req.method === 'GET' && route === '/public/packages') {
      phase04 = () => catalog.publicList(url.searchParams);
    } else if (req.method === 'GET' && publicPackage) {
      phase04 = () => catalog.publicDetail(publicPackage[1]);
    } else if (req.method === 'GET' && route === '/public/organizations/brands') {
      phase04 = () => organizationBrand.listPublic();
    } else if (req.method === 'GET' && publicBrand) {
      const [, id, image] = publicBrand;
      if (!image) {
        phase04 = () => organizationBrand.publicDetail(id);
      } else {
        const { bytes, type } = await organizationBrand.publicImage(id, image);
        res.writeHead(200, {
          'Content-Type': type,
          'Content-Length': bytes.length,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-cache',
        });
        res.end(bytes);
        return;
      }
    } else if (req.method === 'GET' && route === '/lender/members') {
      phase04 = async () => staff.list(await service.current(req));
    } else if (req.method === 'GET' && route === '/lender/invitations') {
      phase04 = async () => staff.invitations(await service.current(req));
    } else if (req.method === 'POST' && route === '/lender/invitations') {
      phase04 = async () => staff.invite(await service.current(req), await readJson(req), requestKey);
    } else if (req.method === 'POST' && route === '/lender/invitations/accept') {
      phase04 = async () => staff.accept(await readJson(req), requestKey);
    } else if (req.method === 'PATCH' && member) {
      phase04 = async () => staff.update(await service.current(req), member[1], await readJson(req), requestKey);
    } else if (req.method === 'GET' && route === '/lender/package-versions') {
      phase04 = async () => catalog.list(await service.current(req));
    } else if (req.method === 'POST' && route === '/lender/fts-floor/suggestions') {
      phase04 = async () => floors.suggest(await service.current(req), await readJson(req));
    } else if (req.method === 'POST' && route === '/lender/package-versions') {
      phase04 = async () => catalog.draft(await service.current(req), await readJson(req), requestKey);
    } else if (packageVersion) {
      const [, id, action] = packageVersion;
      if (req.method === 'PATCH' && !action) {
        phase04 = async () => catalog.updateDraft(await service.current(req), id, await readJson(req), requestKey);
      } else if (req.method === 'GET' && action === 'policy') {
        phase04 = async () => catalog.policy(await service.current(req), id);
      } else if (req.method === 'POST' && action === 'hide') {
        phase04 = async () => catalog.hide(await service.current(req), id, requestKey);
      } else if (req.method === 'POST' && action === 'publish') {
        phase04 = async () => catalog.publish(await service.current(req), id, requestKey, await readJson(req));
      }
    }
    if (phase04) {
      send(res, 200, { ok: true, data: await phase04() });
      return;
    }
    if (await phase06(req,res,url,route,send)) return;
    send(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'Không tìm thấy endpoint.' } });
  } catch (error) {
    if (error instanceof AuthApiError) {
      send(res, error.status === 400 ? 400 : (errorStatus[error.code] || 500), {
        ok: false,
        error: { code: error.code, message: error.message, ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}) }
      });
      return;
    }
    console.error('v0.2 request failed:', error?.code || error?.name || 'unknown',
      process.env.FINTRUST_DEBUG_ERRORS === '1' ? error?.message || '' : '');
    send(res, 503, { ok: false, error: { code: 'TEMPORARILY_UNAVAILABLE', message: 'Dịch vụ FinTrust tạm thời chưa sẵn sàng.' } });
  }
}

async function verifyStartup() {
  const identity = await pool.query(`
    SELECT current_user AS role_name,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls,
           r.rolcanlogin,pg_has_role(current_user,'fintrust_migrator','MEMBER') AS inherits_migrator,
           to_regclass('fintrust.users') IS NOT NULL AS users_ready,
           to_regclass('fintrust.lender_onboarding') IS NOT NULL AS onboarding_ready,
           to_regclass('fintrust.organization_brand_profiles') IS NOT NULL AS brand_profile_ready,
           to_regclass('fintrust.auth_sessions') IS NOT NULL AS sessions_ready,
           to_regclass('fintrust.borrower_identity_sessions') IS NOT NULL AS identity_ready,
           to_regclass('fintrust.demo_bank_links') IS NOT NULL AS bank_link_ready,
           to_regclass('fintrust.lending_review_jobs') IS NOT NULL AS lending_intake_ready,
           to_regclass('fintrust.lending_assessment_ai_jobs') IS NOT NULL AS assessment_ai_ready,
           to_regclass('fintrust.loan_application_profiles') IS NOT NULL AS loan_profile_ready,
           to_regclass('fintrust.lending_loans') IS NOT NULL AS lending_lifecycle_ready,
           to_regclass('fintrust.lending_bank_simulator_operations') IS NOT NULL AS lending_simulator_ready,
           EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='fintrust'
             AND table_name='organizations' AND column_name='lending_status') AS lending_org_status_ready,
           EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='fintrust'
             AND table_name='lending_payments' AND column_name='scenario') AS lending_recovery_ready,
           EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='fintrust'
             AND table_name='fts_assessments' AND column_name='engine_source') AS score_ready,
           EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='fintrust'
             AND table_name='fts_assessments' AND column_name='cash_flow_score') AS lending_score_ready,
           EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='fintrust'
             AND table_name='lending_financial_states' AND column_name='fts_inputs') AS four_factor_score_ready,
           EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='fintrust'
             AND table_name='applications' AND column_name='fts_floor_outcome') AS floor_ready
      FROM pg_roles r WHERE r.rolname=current_user
  `);
  const role = identity.rows[0];
  if (!role || role.role_name !== 'fintrust_runtime'
      || role.rolsuper || role.rolcreatedb || role.rolcreaterole || role.rolbypassrls) {
    throw new Error('DATABASE_URL must use the restricted fintrust_runtime role.');
  }
  if (!role.rolcanlogin || role.inherits_migrator) throw new Error('Runtime role must be a login and cannot inherit migration privileges.');
  if (!role.users_ready || !role.sessions_ready) throw new Error('Apply the reviewed FinTrust v0.2 migrations first.');
  if (!role.onboarding_ready) throw new Error('Apply the lender onboarding migration first.');
  if (!role.brand_profile_ready) throw new Error('Apply the organization brand profile migration first.');
  if (!role.four_factor_score_ready) throw new Error('Apply the FinTrust four-factor FTS migration first.');
  if (!role.identity_ready) throw new Error('Apply the v0.4 borrower identity migration first.');
  if (!role.bank_link_ready) throw new Error('Apply the v0.4 bank link migration first.');
  if (!role.score_ready) throw new Error('Apply the v0.4 FTS migration first.');
  if (!role.lending_score_ready) throw new Error('Apply the lending demo FTS components migration first.');
  if (!role.assessment_ai_ready) throw new Error('Apply the lending assessment AI migration first.');
  if (!role.loan_profile_ready) throw new Error('Apply the loan profile migration first.');
  if (!role.lending_intake_ready) throw new Error('Apply the lending demo intake migration first.');
  if (!role.lending_lifecycle_ready) throw new Error('Apply the lending demo lifecycle migration first.');
  if (!role.lending_simulator_ready) throw new Error('Apply the lending demo bank simulator migration first.');
  if (!role.lending_recovery_ready) throw new Error('Apply the lending demo recovery migration first.');
  if (!role.lending_org_status_ready) throw new Error('Apply the lending demo organization intake migration first.');
  if (!role.floor_ready) throw new Error('Apply the v0.4 floor manual review migration first.');
  if (blockchain) {
    const { rows } = await pool.query("SELECT to_regclass('fintrust.blockchain_proofs') IS NOT NULL AS ready");
    if (!rows[0].ready) throw new Error('Apply the v0.3 blockchain proof migration first.');
  }
}

let adapter;
try {
  await verifyStartup();
  if (blockchain?.network === 'testnet') adapter = await createStellarProofAdapter(blockchain, process.env);
  if (blockchain?.network === 'mock') adapter = createMockProofAdapter();
} catch (error) {
  await Promise.all([pool.end(),simulatorPool?.end()]);
  console.error('FinTrust v0.2 startup blocked:', error?.message || 'configuration error');
  process.exit(1);
}

const handleRequest = process.env.FINTRUST_WEB_DIST ? serveWebDist(process.env.FINTRUST_WEB_DIST, dispatch) : dispatch;
const server = http.createServer((req, res) => { void handleRequest(req, res); });
let stopProofWorker;
let stopLookupProofOutbox;
let lendingTimer;
let lendingWork;
let servicingWork;
let servicingTimer;
let assessmentAiTimer;
let assessmentAiWork;
let onboardingMailTimer;
let onboardingMailWork;
server.listen(port, host, () => {
  if (adapter) {
    stopProofWorker = startProofWorker(pool, blockchain, adapter);
    stopLookupProofOutbox = startLookupProofOutbox(pool, blockchain);
  }
  lendingTimer=setInterval(()=>{
    if (lendingWork) return;
    lendingWork=(async()=>{
      if (lendingAdapter) {
        await processLendingPolicySync(pool,lendingAdapter,{keepLocalLineage:historicalLendingAdapter ? false : null});
        if (historicalLendingAdapter) {
          await processLendingPolicySync(pool,historicalLendingAdapter,{keepLocalLineage:true});
        }
      }
      await processLendingLookup(pool);
      await processLendingReview(pool,{adapter:lendingAdapter,historicalAdapter:historicalLendingAdapter});
    })().catch(error=>console.error('FinTrust lending worker:',error.code??error.name))
      .finally(()=>{lendingWork=null;});
  },250);
  const serviceLending = () => {
    if (servicingWork) return;
    servicingWork = (async()=>{
      await expireLendingTerms(pool);
      if (lendingSimulator) {
        await lendingLifecycle.recoverPending();
        await runLendingServicing(pool,{simulator:lendingSimulator});
      }
      if (adapter) await enqueueLifecycleProofs(pool,blockchain);
    })().catch(error=>console.error('FinTrust lending servicing:',error.code ?? error.name))
      .finally(()=>{ servicingWork=null; });
  };
  servicingTimer=setInterval(serviceLending,5000);
  if (process.env.FINTRUST_OLLAMA_ENABLED==='1') {
    assessmentAiTimer=setInterval(()=>{
      if (assessmentAiWork) return;
      assessmentAiWork=processAssessmentAI(pool)
        .catch(error=>console.error('FinTrust assessment AI:',error.code ?? error.name))
        .finally(()=>{ assessmentAiWork=null; });
    },500);
  }
  serviceLending();
  if (mail) {
    onboardingMailTimer = setInterval(() => {
      if (onboardingMailWork) return;
      onboardingMailWork = lenderOnboarding.deliverMail()
        .catch(error => console.error('FinTrust onboarding email:', error.code ?? error.name))
        .finally(() => { onboardingMailWork = null; });
    }, 2000);
  }
  console.log(`FinTrust API v0.2 listening at http://${host}:${port}/api/v2`);
});
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    clearInterval(lendingTimer);
    clearInterval(servicingTimer);
    clearInterval(assessmentAiTimer);
    clearInterval(onboardingMailTimer);
    server.close(async () => {
      await Promise.all([lendingWork,servicingWork,assessmentAiWork,onboardingMailWork]);
      await Promise.all([stopProofWorker?.(), stopLookupProofOutbox?.()]);
      await Promise.all([pool.end(),simulatorPool?.end()]);
      process.exit(0);
    });
  });
}
