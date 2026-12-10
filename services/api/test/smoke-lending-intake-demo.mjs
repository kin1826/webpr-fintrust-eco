import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { createApplicationsService } from '../src/applications-v02.mjs';
import { createBankLinkService, bankPolicy } from '../src/bank-link-v04.mjs';
import { createCatalogService } from '../src/catalog-v02.mjs';
import { createLenderFloorService } from '../src/lender-floor-v04.mjs';
import { processLendingPolicySync } from '../src/lending-policy-demo.mjs';
import { createScoreEngine } from '../src/score-engine-v04.mjs';
import { createScoreService } from '../src/score-v04.mjs';

function localConnection(name) {
  const url = new URL(process.env[name] ?? '');
  assert.equal(url.protocol,'postgresql:');
  const host = url.searchParams.get('host') ?? url.hostname;
  assert.ok(['localhost','127.0.0.1','[::1]'].includes(host) || host.startsWith('/'));
  assert.match(url.pathname,/^\/fintrust_lending_smoke_[a-z0-9_]+$/);
  return url;
}

const adminUrl = localConnection('FINTRUST_LENDING_SMOKE_ADMIN_URL');
const runtimeUrl = localConnection('FINTRUST_LENDING_SMOKE_RUNTIME_URL');
assert.equal(adminUrl.pathname,runtimeUrl.pathname);
assert.equal(adminUrl.host,runtimeUrl.host);
assert.equal(adminUrl.searchParams.get('host'),runtimeUrl.searchParams.get('host'));
assert.equal(runtimeUrl.username,'fintrust_runtime');

const admin = new Pool({ connectionString:adminUrl.href });
const pool = new Pool({ connectionString:runtimeUrl.href, max:6 });
const fixture = JSON.parse(readFileSync(new URL('../../../packages/contracts/v0.2/lending-demo.fixture.json',import.meta.url)));
const owner = fixture.roles.owner;
const borrower = { userId:randomUUID(),role:'BORROWER' };
const run = randomUUID();
const catalog = createCatalogService(pool);
const applications = createApplicationsService(pool);
const banks = createBankLinkService(pool);
const scores = createScoreService(pool,createScoreEngine({}),null);
const floor = createLenderFloorService(pool,{ FINTRUST_FLOOR_DEMO_FALLBACK:'1' });
const synchronized = new Set();
const policyAdapter = {
  deploymentRef:'lending-intake-smoke-fixture',
  async confirmPolicy(policy) {
    assert.equal(policy.document_version,'LENDING-DEMO-POLICY-1');
    synchronized.add(policy.id);
  }
};

try {
  await admin.query(`INSERT INTO fintrust.users(id,email,display_name,kind)
    VALUES($1,$2,'Lending Intake Smoke','BORROWER')`,[borrower.userId,`ft-smoke-${run}@example.invalid`]);
  await admin.query(`INSERT INTO fintrust.borrowers(user_id,identity_status,identity_verified_at)
    VALUES($1,'VERIFIED',clock_timestamp())`,[borrower.userId]);

  const started = await banks.start(borrower,{ bankCode:'BIDV',accountNumber:'0000000001' });
  const link = await banks.confirm(borrower,started.id,{ accepted:true,consentPolicyVersion:bankPolicy });
  assert.equal((await scores.calculate(borrower,{})).score,84);
  const snapshot = await admin.query(`SELECT f.cash_flow_score,f.repayment_capacity_score,f.model_version
    FROM fintrust.fhs_assessments f JOIN fintrust.financial_snapshots s ON f.snapshot_id=s.id
    WHERE f.borrower_id=$1 AND s.id=$2`,[borrower.userId,link.snapshotId]);
  assert.deepEqual(snapshot.rows,[{ cash_flow_score:88,repayment_capacity_score:73,model_version:'FHS-DEMO-5-V1' }]);
  console.log('D01 Backend/FHS: active bank snapshot and both stored FHS components match.');

  const draftInput = { ...fixture.wizard.draftInput,name:`Lending Intake Smoke ${run.slice(0,8)}` };
  const { packageId,minFhs,floorConfirmed,disbursementMode,rules,...suggestionInput } = draftInput;
  const suggestion = await floor.suggest(owner,suggestionInput);
  assert.throws(()=>catalog.draft(owner,{ ...draftInput,expectations:'Expectations changed.',
    suggestionFingerprint:suggestion.suggestionFingerprint },randomUUID()),{ code:'FHS_SUGGESTION_STALE' });

  const versions = [];
  for (const suffix of ['A','B']) {
    const draft = await catalog.draft(owner,{ ...draftInput,name:`${draftInput.name} ${suffix}` },randomUUID());
    const { packageVersionId } = draft;
    assert.equal(draft.status,'DRAFT');
    const updated = await catalog.updateDraft(owner,packageVersionId,{ ...draftInput,name:`${draftInput.name} ${suffix} v1` },randomUUID());
    assert.equal(updated.status,'DRAFT');
    const publication = await catalog.publish(owner,packageVersionId,randomUUID(),fixture.wizard.publishInput);
    assert.equal(publication.status,'PENDING_POLICY_SYNC');
    assert.equal(publication.policy.confirmedBy,owner.userId);
    assert.ok(publication.policy.automaticDelegationAccepted);
    await assert.rejects(catalog.publicDetail(draft.id),{ code:'NOT_FOUND' });
    assert.equal(await processLendingPolicySync(pool,policyAdapter),true);
    assert.ok(synchronized.has(publication.policy.id));
    assert.equal((await catalog.publicDetail(draft.id)).packageVersionId,packageVersionId);
    await assert.rejects(catalog.updateDraft(owner,packageVersionId,draftInput,randomUUID()),{ code:'INVALID_STATE' });
    versions.push(draft);
  }
  await assert.rejects(catalog.list(fixture.roles.staff),{ code:'FORBIDDEN' });
  await assert.rejects(catalog.policy(fixture.roles.otherTenantOwner,versions[0].packageVersionId),{ code:'NOT_FOUND' });
  console.log('D02 Backend/wizard: stale suggestion, policy confirmation, publication gate and role scope.');

  const submits = versions.map((version,index)=>({
    key:`intake-${run}-${index}`,
    input:{ packageVersionId:version.packageVersionId,payoutAccountId:link.payoutAccountId,amountVnd:10_000_000,
      termMonths:12,consentPolicyVersion:'DEMO-1' }
  }));
  const results = await Promise.allSettled(submits.map(({ input,key })=>applications.submit(borrower,input,key)));
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
  const loser = results.find(result=>result.status==='rejected');
  assert.equal(loser.reason.code,'APPLICATION_IN_PROGRESS');
  assert.equal(loser.reason.message,'Bạn đang có gói vay cần xử lý, vui lòng đợi');
  const winner = results.findIndex(result=>result.status==='fulfilled');
  const retry = await applications.submit(borrower,submits[winner].input,submits[winner].key);
  assert.equal(retry.id,results[winner].value.id);
  assert.equal((await applications.borrowerList(borrower)).length,1);
  const pinned = await admin.query(`SELECT f.fhs_total,app.proposed_monthly_payment_vnd
    FROM fintrust.lending_application_states app JOIN fintrust.lending_financial_states f
      ON (app.borrower_id,app.borrower_revision)=(f.borrower_id,f.revision)
    WHERE app.borrower_id=$1`,[borrower.userId]);
  assert.deepEqual(pinned.rows,[{ fhs_total:84,proposed_monthly_payment_vnd:'933334' }]);
  assert.deepEqual((await applications.eligibility(borrower,versions[0].packageVersionId)).code,'APPLICATION_IN_PROGRESS');
  console.log('D06 Backend/intake: two concurrent package requests, one application and idempotent retry.');

  if (process.env.FINTRUST_LENDING_BANK_SIMULATOR_SMOKE === '1') {
  const { createLendingBankSimulator } = await import('../src/lending-bank-simulator.mjs');
  const simulated = { providerKey:`payout-${run}`,operation:'PAYOUT',accountRef:'a'.repeat(64),
    amountVnd:50_000_000,scenario:'UNKNOWN' };
  const bank = createLendingBankSimulator(pool);
  const ambiguous = await Promise.all([bank.submit(simulated),bank.submit(simulated)]);
  assert.ok(ambiguous.every(result=>result.status==='UNKNOWN' && result.providerReference===null));
  const restartedBank = createLendingBankSimulator(pool);
  const receipt = await restartedBank.reconcile(simulated.providerKey);
  assert.equal(receipt.status,'SUCCESS');
  assert.deepEqual(receipt,await bank.reconcile(simulated.providerKey));
  await assert.rejects(restartedBank.submit({ ...simulated,amountVnd:51_000_000 }),{ message:'BANK_SIMULATOR_KEY_CONFLICT' });
  const ledger = await admin.query('SELECT count(*)::int AS count FROM fintrust.lending_bank_simulator_operations WHERE provider_key=$1',
    [simulated.providerKey]);
  assert.equal(ledger.rows[0].count,1);
  console.log('D06 Backend/bank provider: ambiguous acknowledgement, durable readback and one provider ledger entry.');
  }
} finally {
  await Promise.all([pool.end(),admin.end()]);
}
