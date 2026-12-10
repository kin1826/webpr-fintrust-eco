import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mergeObligations } from '../src/lending-financial-demo.mjs';
import { createLendingNarrative, renderLendingReport } from '../src/lending-report-demo.mjs';
import { annualRateBps, scheduledPayments } from '../src/lending-schedule-demo.mjs';
import { createLendingSorobanLocal } from '../src/lending-soroban-local.mjs';
import { fingerprint, opaqueRef, policyProjection } from '../src/lending-wire.mjs';
import { processLendingReview } from '../src/lending-review-worker.mjs';
import { calculateLocally } from '../src/score-engine-v04.mjs';

test('preserves every FHS v0.4 vector and exposes the two assessed components', () => {
  const vectors = JSON.parse(readFileSync(new URL('../../../blockchain/scoring/vectors.json', import.meta.url)));
  for (const { id, input, expected } of vectors.vectors) {
    const { status, score, components } = calculateLocally(input);
    assert.deepEqual({ status, score },expected,id);
    if (status === 'READY') {
      assert.equal(Math.floor((7*components.cashFlow+3*components.repaymentCapacity+5)/10),score,id);
      assert.ok(Object.values(components).every(value=>Number.isInteger(value) && value>=0 && value<=100),id);
    } else {
      assert.equal(components,undefined,id);
    }
    if (id === 'plan-84') assert.deepEqual(components,{ cashFlow:88, repaymentCapacity:73 });
  }
});

const observation = (source, sourceRef, canonicalRef, monthlyObligationVnd, days = 0) => ({
  source, sourceRef, canonicalRef, outstandingVnd:monthlyObligationVnd*10, monthlyObligationVnd,
  scoringPaymentVnd:monthlyObligationVnd, activeOverdueDays:days, lateInstallments:days ? 1 : 0,
  observedAt:'2026-12-10T03:00:00.000Z'
});

test('counts a verified FinTrust-bank debt match once and retains both source references', () => {
  const bankMatch = observation('BANK','external-a','loan-1',2_000_000,3);
  const fintrust = observation('FINTRUST','internal-a','loan-1',1_000_000,4);
  const external = observation('BANK','external-b','bank:external-b',500_000,2);
  const result = mergeObligations([bankMatch,bankMatch,external,fintrust]);
  assert.equal(result.monthlyObligationVnd,1_500_000);
  assert.equal(result.outstandingVnd,15_000_000);
  assert.equal(result.activeOverdueDays,4);
  assert.equal(result.lateInstallments,2);
  assert.deepEqual(result.provenance[1].observations.map(item=>item.sourceRef),['internal-a','external-a']);
  assert.throws(()=>mergeObligations([bankMatch,{ ...bankMatch,monthlyObligationVnd:9 }]),
    { code:'PRECONDITION_FAILED' });
});

test('proposed payment and schedule share the same VND rounding', () => {
  assert.equal(annualRateBps('12.2500'),1225);
  assert.equal(annualRateBps('12.251'),null);
  const terms = { amountVnd:10_000_000, termMonths:12, annualInterestPct:12 };
  const equal = scheduledPayments({ ...terms,repaymentMethod:'EQUAL_PRINCIPAL' });
  assert.deepEqual(equal[0],{ amountVnd:933_334,principalVnd:833_334,interestVnd:100_000 });
  for (const repaymentMethod of ['EQUAL_PRINCIPAL','AMORTIZED_FIXED']) {
    const schedule = scheduledPayments({ ...terms,repaymentMethod });
    assert.equal(schedule.length,terms.termMonths);
    assert.equal(schedule.reduce((amount, installment)=>amount+installment.principalVnd,0),terms.amountVnd);
    assert.ok(schedule.every(installment=>installment.amountVnd===installment.principalVnd+installment.interestVnd));
  }
});

const assessment = {
  source:'FINTRUST_SYNTHETIC_VN', modelVersion:'FHS-DEMO-5-V1',
  amountVnd:10_000_000, termMonths:12, score:84, minFhs:84, outcome:'CONTRACT_FAIL', reasonCodes:['CASH_FLOW'],
  components:{ cashFlow:88, repaymentCapacity:73, privateNote:'never-include' },
  name:'never-include', realBankAccount:'never-include', rawReport:'never-include'
};
const env = { FINTRUST_LENDING_GEMINI_KEY:'synthetic-key', FINTRUST_LENDING_GEMINI_MODEL:'gemini-demo' };
const options = { assessment, applicationId:'b0000000-0000-4000-8000-000000000020',
  versionNumber:1, generatedAt:new Date('2026-12-10T03:00:00Z') };

test('a simulated Gemini HTTP 429 renders both scoped PDFs with the pinned outcome', async () => {
  let calls = 0;
  const createNarrative = createLendingNarrative(env,async (endpoint, request)=>{
    calls++;
    assert.match(endpoint,/^https:\/\/generativelanguage\.googleapis\.com\//);
    assert.equal(request.headers['x-goog-api-key'],env.FINTRUST_LENDING_GEMINI_KEY);
    assert.ok(!request.body.includes('never-include'));
    const body = JSON.parse(request.body);
    assert.equal(JSON.parse(body.contents[0].parts[0].text).outcome,'CONTRACT_FAIL');
    return new Response('',{ status:429 });
  });
  const narrative = await createNarrative(assessment);
  assert.equal(calls,1);
  assert.equal(narrative.source,'TEMPLATE_FALLBACK');
  assert.equal(narrative.fallbackReason,'RATE_LIMITED');
  const admin = renderLendingReport({ ...options,narrative,audience:'ADMIN' }).toString();
  const lender = renderLendingReport({ ...options,narrative,audience:'LENDER' }).toString();
  for (const pdf of [admin,lender]) {
    assert.match(pdf,/^%PDF-1\.4/);
    assert.match(pdf,/TEMPLATE_FALLBACK/);
    assert.match(pdf,/startxref\n[0-9]+\n%%EOF/);
  }
  assert.match(admin,/CASH_FLOW/);
  assert.match(lender,/CASH_FLOW/);
  assert.match(lender,/Package floor: 84/);
  await assert.rejects(createNarrative({ ...assessment,source:'REAL' }),TypeError);
  assert.equal(calls,1);
});

test('valid Gemini narrative reaches Admin and Lender PDFs while Staff receives the reduced PDF', async () => {
  const createNarrative = createLendingNarrative(env,async ()=>Response.json({
    candidates:[{ finishReason:'STOP',content:{ parts:[{ text:'{"summary":"Cần xem xét hồ sơ."}' }] } }]
  }));
  const narrative = await createNarrative(assessment);
  assert.equal(narrative.source,'GEMINI');
  const admin = renderLendingReport({ ...options,narrative,audience:'ADMIN' }).toString();
  const lender = renderLendingReport({ ...options,narrative,audience:'LENDER' }).toString();
  assert.match(admin,/Can xem xet ho so/);
  assert.match(lender,/Can xem xet ho so/);
  assert.match(lender,/GEMINI/);
  const staff = renderLendingReport({...options,narrative,audience:'STAFF'}).toString();
  assert.match(staff,/TEMPLATE_FALLBACK/);
  assert.doesNotMatch(staff,/Can xem xet ho so|CASH_FLOW|Package floor|Repayment capacity/);
});

test('an uncertain RPC enters reconciliation and retry reads back without a second evaluate', async () => {
  const applicationId='b0000000-0000-4000-8000-000000000031';
  const borrowerId='b0000000-0000-4000-8000-000000000032';
  const row={application_id:applicationId,borrower_id:borrowerId,organization_id:'b0000000-0000-4000-8000-000000000033',
    package_id:'b0000000-0000-4000-8000-000000000034',version_number:1,min_fhs:70,
    rules:{minCashFlow:60,minRepaymentCapacity:60,minSavings:null,minReserve:null,minIncomeStability:null,
      maxActiveOverdueDays:0,maxLateInstallments:1,maxMonthlyObligationVnd:5_000_000},
    min_vnd:1_000_000,max_vnd:50_000_000,min_months:6,max_months:24,amount_vnd:10_000_000,term_months:12,
    borrower_revision:'7',snapshot_issued_at:new Date(Math.floor(Date.now()/1000)*1000-2_000),
    snapshot_expires_at:new Date(Math.floor(Date.now()/1000)*1000+898_000),fhs_total:84,cash_flow_score:88,
    repayment_capacity_score:73,outstanding_vnd:'35000000',monthly_obligation_vnd:'2500000',
    proposed_monthly_payment_vnd:'933334',active_overdue_days:0,late_installments:0,deployment_ref:'rpc-fixture',outcome:null};
  const job={application_id:applicationId,kind:'EVALUATE',lease_token:null,lease_expires_at:null,
    completed_at:null,attempts:0,last_error:null};
  const stateStatuses=[];
  const attempts=new Map();
  let insertCalls=0;
  let evaluateCalls=0;
  let dueAt=0;
  let decision=null;
  const seenQueries=[];
  const query=async (sql,values=[])=>{
    seenQueries.push(sql);
    if (sql==='BEGIN'||sql==='COMMIT'||sql==='ROLLBACK') return {rows:[]};
    if (sql.includes('WITH next AS')) {
      if (job.kind!=='EVALUATE'||job.completed_at||dueAt>Date.now()) return {rows:[]};
      job.lease_token=`lease-${job.attempts+1}`;job.lease_expires_at=new Date(Date.now()+60_000);job.attempts+=1;
      return {rows:[{...job}]};
    }
    if (sql.includes('SELECT s.*,f.*,p.*')) return {rows:[row]};
    if (sql.includes('SELECT 1 FROM fintrust.lending_review_jobs')) {
      return {rows:[{ok:1}]};
    }
    if (sql.includes('INSERT INTO fintrust.lending_evaluation_attempts')) {
      insertCalls+=1;
      const [application,attempt,deployment,request,requestXdr,print]=values;
      if (!attempts.has(attempt)) attempts.set(attempt,{application_id:application,attempt,deployment_ref:deployment,
        request,request_xdr:requestXdr,fingerprint:print,decision:null});
      return {rows:[attempts.get(attempt)]};
    }
    if (sql.includes('SELECT * FROM fintrust.lending_evaluation_attempts')) return {rows:[...attempts.values()]};
    if (sql.includes('SET processing_status=\'EVALUATING\'')) { stateStatuses.push('EVALUATING');return {rows:[]}; }
    if (sql.includes("processing_status='REPORT_PENDING'")) { stateStatuses.push('REPORT_PENDING');return {rows:[]}; }
    if (sql.includes('SET processing_status=$2')) { stateStatuses.push(values[1]);return {rows:[]}; }
    if (sql.includes('UPDATE fintrust.lending_evaluation_attempts SET decision=')) {
      const saved=attempts.get(values[1]);if(saved)saved.decision=values.at(-1);return {rows:[]};
    }
    if (sql.includes("UPDATE fintrust.lending_review_jobs SET last_error=$2")) {
      job.last_error=values[1];dueAt=Date.now()+5_000;job.lease_token=null;job.lease_expires_at=null;return {rows:[]};
    }
    if (sql.includes("UPDATE fintrust.lending_review_jobs SET kind='REPORT'")) {
      job.kind='REPORT';job.last_error=null;job.lease_token=null;job.lease_expires_at=null;return {rows:[]};
    }
    return {rows:[]};
  };
  const pool={query,async connect(){return {query,release(){}};}};
  const adapter={deploymentRef:'rpc-fixture',async syncRevision(){},
    async readDecision(){return decision;},
    async evaluate(request){
      evaluateCalls+=1;
      decision={outcome:1,reasons:[],fingerprint:fingerprint(request),policy_ref:request.policy_ref,
        borrower_revision:request.snapshot.borrower_revision,evaluated_at:String(Math.floor(Date.now()/1000))};
      throw Error('RPC_UNAVAILABLE');
    }};

  assert.equal(await processLendingReview(pool,{adapter}),true);
  assert.ok(stateStatuses.includes('RPC_RETRY'),JSON.stringify({job,stateStatuses,insertCalls,evaluateCalls,
    seenQueries:seenQueries.slice(-8).map(sql=>sql.replace(/\s+/g,' ').trim())}));
  assert.equal(job.last_error,'RPC_RETRY');
  assert.equal(evaluateCalls,1);
  dueAt=0; // Simulate the scheduled retry becoming eligible.
  assert.equal(await processLendingReview(pool,{adapter}),true);
  assert.equal(evaluateCalls,1);
  assert.equal(insertCalls,1,'retry reuses the existing durable attempt');
  assert.equal(attempts.size,1);
  assert.deepEqual(attempts.get(1).decision,decision);
  assert.ok(stateStatuses.includes('REPORT_PENDING'));
  assert.equal(job.kind,'REPORT');
});

test('Backend adapter reads back real local Soroban PASS, FAIL and DATA_REQUIRED', {
  skip: !process.env.FINTRUST_LENDING_RUNNER || !process.env.FINTRUST_LENDING_WASM
}, async () => {
  const adapter = createLendingSorobanLocal(process.env);
  const fixture = JSON.parse(readFileSync(new URL('../../../packages/contracts/v0.2/lending-demo.fixture.json',import.meta.url)));
  const cases = [
    { fixture:fixture.cases[0], outcome:1, reasons:[] },
    { fixture:fixture.cases[1], outcome:2, reasons:[2] },
    { fixture:fixture.cases[0], minSavings:50, error:'DATA_REQUIRED' }
  ];
  for (const [index, demo] of cases.entries()) {
    const policy = demo.fixture.policy;
    const row = {
      package_id:demo.fixture.submit.response.data.packageId,version_number:index+1,min_fhs:policy.minFhs,
      rules: { ...policy.rules,...(demo.minSavings?{ minSavings:demo.minSavings }:{}) },
      min_vnd:1_000_000,max_vnd:50_000_000,min_months:6,max_months:24
    };
    const { ref:policyRef } = policyProjection(row);
    const borrowerRef = opaqueRef('borrower',fixture.roles.borrower.userId);
    const request = {
      application_ref:opaqueRef('application',demo.fixture.submit.response.data.id), attempt:index+1,
      borrower_ref:borrowerRef, policy_ref:policyRef, amount_vnd:'10000000', term_months:12,
      snapshot:{
        borrower_ref:borrowerRef, borrower_revision:'1', policy_ref:policyRef, issued_at:'1796871600', expires_at:'1796872500',
        fhs_total:84, component_scores:{cash_flow:88,debt_capacity:73,savings:null,reserve:null,income_stability:null},
        active_overdue_days:0,late_installments:0,current_monthly_obligation_vnd:'2500000',
        outstanding_debt_vnd:'35000000',proposed_monthly_payment_vnd:'933334'
      }
    };
    await adapter.confirmPolicy(row);
    assert.equal(await adapter.readDecision(request),null);
    if (demo.error) {
      await assert.rejects(adapter.evaluate(request,row),{ message:demo.error });
      assert.equal(await adapter.readDecision(request),null);
      continue;
    }
    const invoked = await adapter.evaluate(request,row);
    const readback = await adapter.readDecision(request);
    assert.deepEqual(readback,invoked);
    assert.equal(readback.fingerprint,fingerprint(request));
    assert.equal(readback.outcome,demo.outcome);
    assert.deepEqual(readback.reasons,demo.reasons);
  }
});
