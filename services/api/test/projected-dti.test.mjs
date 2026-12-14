import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLendingFixtureAdapter } from '../src/lending-fixture-adapter.mjs';
import { lendingDraftInput } from '../src/lending-policy-demo.mjs';
import { createLendingSorobanLocal } from '../src/lending-soroban-local.mjs';
import { lookupFingerprint, policyProjection } from '../src/lending-wire.mjs';
import { projectedDti, verifiedIncomeTotal } from '../src/projected-dti.mjs';

const rules = {
  minCashFlow:null,minRepaymentCapacity:null,minSavings:null,minReserve:null,minIncomeStability:null,
  maxActiveOverdueDays:null,maxLateInstallments:null,maxMonthlyObligationVnd:5_000_000,maxProjectedDtiBps:4_000
};
const row = {
  package_id:'test-dti-package',version_number:1,min_fts:60,min_vnd:1,max_vnd:20_000_000,
  min_months:1,max_months:24,rules
};
const borrower = 'ab'.repeat(32);
const baseRequest = (policy,id, income = '60000000', payment = '1000000') => {
  const ref=policyProjection(policy).ref;
  return {
    application_ref:id.toString(16).padStart(64,'0'), policy_ref:ref,borrower_ref:borrower,term_months:12,
    amount_vnd:'10000000',attempt:1,verified_income_six_month_total_vnd:income,
    snapshot:{
      borrower_ref:borrower,policy_ref:ref,borrower_revision:'1',
      issued_at:'1796904000',expires_at:'1796904900',fts_total:85,outstanding_debt_vnd:'20000000',
      current_monthly_obligation_vnd:'3000000',proposed_monthly_payment_vnd:payment,active_overdue_days:0,late_installments:0,
      component_scores:{cash_flow:80,debt_capacity:85,savings:85,reserve:100,income_stability:100}
    }
  };
};
const draft = {disbursementMode:'MANUAL',rules};
const terms = {maxTermMonths:24,annualInterestPct:12,minAmountVnd:1_000_000};

test('DTI policies normalize two-decimal percentages through integer basis points',()=>{
  assert.equal(lendingDraftInput(draft,terms).rules.maxProjectedDtiBps,4000);
  for (const limit of [0,10_000,null]) {
    assert.equal(lendingDraftInput({...draft,rules:{...rules,maxProjectedDtiBps:limit}},terms).rules.maxProjectedDtiBps,limit);
  }
  for (const limit of [-1,10_001,3500.1,'3500']) {
    assert.throws(()=>lendingDraftInput({...draft,rules:{...rules,maxProjectedDtiBps:limit}},terms),{code:'VALIDATION'});
  }
  const {maxProjectedDtiBps:_,...legacy}=rules;
  assert.deepEqual(lendingDraftInput({...draft,rules:legacy},terms).rules,legacy);
});

test('exception limits restrict configuration to bounded soft rules',()=>{
  const limits={FTS_FLOOR:60,PROJECTED_DTI:4500,PROJECTED_OBLIGATION:5_000_000,LATE_HISTORY:1};
  assert.deepEqual(lendingDraftInput({...draft,rules:{...rules,exceptionLimits:limits}},terms).rules.exceptionLimits,limits);
  assert.equal(lendingDraftInput(draft,terms).rules.exceptionLimits,undefined);
  for (const invalid of [{AMOUNT:5_000_000},{TERM:12},{ACTIVE_OVERDUE:1},{PROJECTED_DTI:10_001},{FTS_FLOOR:-1}]) {
    assert.throws(()=>lendingDraftInput({...draft,rules:{...rules,exceptionLimits:invalid}},terms),{code:'VALIDATION'});
  }
});

test('published DTI uses exact income, and a displayed tie can still exceed the threshold',()=>{
  const request=baseRequest(row,1);
  assert.equal(verifiedIncomeTotal({monthlyIncomeHistoryVnd:Array(6).fill('10000000')}),'60000000');
  assert.equal(verifiedIncomeTotal({monthlyIncomeHistoryVnd:Array(6).fill('0')}),'0');
  assert.equal(verifiedIncomeTotal({monthlyIncomeHistoryVnd:[null,'10','10','10','10','10']}),null);
  assert.equal(projectedDti(request,4000).comparison,'PASS');
  const above=projectedDti(baseRequest(row,2,'60000000','1000001'),4000);
  assert.equal(above.actual,'40,00%');
  assert.equal(above.comparison,'FAIL');
  assert.equal(above.roundedToLimit,true);
  assert.equal(projectedDti(baseRequest(row,3,null),4000).comparison,'DATA_REQUIRED');
  assert.equal(projectedDti(baseRequest(row,4,'0'),4000).comparison,'DATA_REQUIRED');
  assert.equal(projectedDti(request,null),null);
});

async function checkAdapter(adapter) {
  await adapter.confirmPolicy(row);
  const equality=baseRequest(row,1);
  const first=await adapter.evaluateLookup(equality,row);
  assert.deepEqual([first.outcome,first.reasons],[1,[]]);
  assert.equal(first.fingerprint,lookupFingerprint(equality));
  const above=baseRequest(row,2,'60000000','1000001');
  const aboveResult=await adapter.evaluateLookup(above,row);
  assert.deepEqual([aboveResult.outcome,aboveResult.reasons],[2,[12]]);
  assert.deepEqual(await adapter.evaluateLookup(above,row),aboveResult);
  const next={...above,attempt:2,verified_income_six_month_total_vnd:'72000000',
    snapshot:{...above.snapshot,borrower_revision:'2',issued_at:'1796904010',expires_at:'1796904910'}};
  assert.deepEqual((await adapter.evaluateLookup(next,row,above)).reasons,[]);
  const lowerIncome={...equality,attempt:2,verified_income_six_month_total_vnd:'48000000',
    snapshot:{...equality.snapshot,borrower_revision:'2',issued_at:'1796904010',expires_at:'1796904910'}};
  assert.deepEqual((await adapter.evaluateLookup(lowerIncome,row,equality)).reasons,[12]);
  for (const [id,income] of [[3,null],[4,'0']]) {
    const missing=baseRequest(row,id,income);
    const result=await adapter.evaluateLookup(missing,row);
    assert.deepEqual([result.outcome,result.reasons],[3,[]]);
  }
  const cap={...row,version_number:2,rules:{...rules,maxMonthlyObligationVnd:4_000_000}};
  const both=await adapter.evaluateLookup(baseRequest(cap,5,'60000000','1000001'),cap);
  assert.deepEqual([both.outcome,both.reasons],[2,[7,12]]);
  const cashCap=await adapter.evaluateLookup(baseRequest(cap,6,'72000000','1000001'),cap);
  assert.deepEqual([cashCap.outcome,cashCap.reasons],[2,[7]]);
}

test('explicit fixture adapter enforces PROJECTED_DTI and PROJECTED_OBLIGATION independently',async()=>{
  await checkAdapter(createLendingFixtureAdapter());
});

test('Soroban enforces exact limits, missing income and fresh verified income in round two',{
  skip:!process.env.FINTRUST_LENDING_DTI_WASM,
},async()=>{
  await checkAdapter(createLendingSorobanLocal(process.env));
});
