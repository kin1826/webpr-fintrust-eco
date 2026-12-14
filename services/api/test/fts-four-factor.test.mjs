import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateFourFactor, currentScoreModel, normalizeFourFactorInput } from '../src/score-engine-fts.mjs';
import { createScoreEngine } from '../src/score-engine-v04.mjs';
import { combineLookupObservations } from '../src/lending-lookup-financial.mjs';

const model = currentScoreModel;
const history = (...amounts) => amounts.length === 1 ? Array(6).fill(amounts[0]) : amounts;
const sample = {
  monthlyIncomeHistoryVnd:history(15_000_000),
  monthlyEssentialExpenseVnd:6_000_000,
  monthlyExpenseExcludingDebtVnd:9_000_000,
  reserveBalanceVnd:36_000_000,
  monthlyDebtPaymentVnd:3_000_000,
};
const v04 = { monthlyIncomeVnd:18_000_000,monthlyEssentialExpenseVnd:7_500_000,hasDebt:true,
  outstandingDebtVnd:35_000_000,remainingDebtMonths:14 };
const metric = (input,name) => calculateFourFactor({...sample,...input}).components[name];

test('approved formula uses essential expenses for EF and debits the payment once for SR',()=>{
  const vn01 = calculateFourFactor(sample);
  assert.deepEqual(vn01.metrics,{ dtiPct:20,srPct:20,efMonths:6,cvPct:0 });
  assert.deepEqual(vn01.components,{ cashFlow:80,repaymentCapacity:85,savings:85,reserve:100,incomeStability:100 });
  assert.equal(vn01.score,92);
  const vn04 = calculateFourFactor({...sample,monthlyIncomeHistoryVnd:history(12e6,18e6,12e6,18e6,12e6,18e6),
    monthlyExpenseExcludingDebtVnd:7.5e6,reserveBalanceVnd:24e6,monthlyDebtPaymentVnd:6e6 });
  assert.deepEqual(vn04.metrics,{ dtiPct:40,srPct:10,efMonths:4,cvPct:20 });
  assert.equal(vn04.score,63);
});

test('exact threshold comparisons, half-up rounding and incomplete observations',()=>{
  for (const [limit,point,below] of [[15,100,85],[25,85,65],[35,65,40],[50,40,0]]) {
    const amount=limit*150_000;
    assert.equal(metric({monthlyDebtPaymentVnd:amount},'repaymentCapacity'),point);
    assert.equal(metric({monthlyDebtPaymentVnd:amount+1},'repaymentCapacity'),below);
  }
  for (const [limit,point,below] of [[25,100,85],[15,85,65],[5,65,40],[0,40,0]]) {
    const amount=12_000_000-limit*150_000;
    assert.equal(metric({monthlyExpenseExcludingDebtVnd:amount},'savings'),point);
    assert.equal(metric({monthlyExpenseExcludingDebtVnd:amount+1},'savings'),below);
  }
  for (const [limit,point,below] of [[6,100,85],[3,85,65],[1,65,40],[0.5,40,0]]) {
    assert.equal(metric({reserveBalanceVnd:limit*6_000_000},'reserve'),point);
    assert.equal(metric({reserveBalanceVnd:limit*6_000_000-1},'reserve'),below);
  }
  for (const [limit,point,below] of [[5,100,85],[15,85,65],[30,65,40],[50,40,0]]) {
    const delta=limit*150_000;
    const around = d => history(...Array.from({length:6},(_,i)=>15_000_000+(i%2?d:-d)));
    assert.equal(metric({monthlyIncomeHistoryVnd:around(delta)},'incomeStability'),point);
    assert.equal(metric({monthlyIncomeHistoryVnd:around(delta+1)},'incomeStability'),below);
  }
  assert.equal(calculateFourFactor({...sample,monthlyDebtPaymentVnd:0,monthlyExpenseExcludingDebtVnd:15e6}).score,85);
  for (const input of [
    {...sample,monthlyIncomeHistoryVnd:[1,2,3]}, {...sample,monthlyIncomeHistoryVnd:[1,2,3,4,5,null]},
    {...sample,monthlyIncomeHistoryVnd:history(0)}, {...sample,monthlyEssentialExpenseVnd:0},
    {...sample,monthlyDebtPaymentVnd:null}, {...sample,reserveBalanceVnd:null},
    {...sample,monthlyExpenseExcludingDebtVnd:sample.monthlyEssentialExpenseVnd-1},
  ]) assert.deepEqual(calculateFourFactor(input),{status:'INSUFFICIENT_DATA',score:null});
  assert.equal(calculateFourFactor({...sample,monthlyIncomeHistoryVnd:history(0,1,2,3,4,5)}).status,'READY');
});

test('lookup recalculates increases and decreases from raw observations and retains the original snapshot',()=>{
  const baseline = {
    model_version:model,fts_inputs:{...normalizeFourFactorInput(sample),windowEndMonth:'2026-11'},
    source_items:[{observations:[{source:'BANK',sourceRef:'baseline',canonicalRef:'bank:baseline',
      outstandingVnd:30e6,monthlyObligationVnd:3e6,scoringPaymentVnd:3e6,activeOverdueDays:0,
      lateInstallments:0,observedAt:'2026-12-14T00:00:00Z'}]}],
  };
  const before=structuredClone(baseline);
  const combine=observed => combineLookupObservations(baseline,observed,'sandbox','2026-12-14T00:01:00Z');
  const improved=combine({income:{windowEndMonth:'2026-11',monthlyIncomeHistoryVnd:history(21e6)}});
  assert.equal(improved.score.score,100);
  assert.deepEqual(improved.fields,['income']);
  const worsened=combine({reserve:{reserveBalanceVnd:0,score:100}});
  assert.equal(worsened.score.score,67);
  assert.equal(worsened.score.components.reserve,0);
  const noComparable=combine({income:{windowEndMonth:'2026-10',monthlyIncomeHistoryVnd:history(21e6)},savings:{score:100}});
  assert.equal(noComparable.score.score,92);
  assert.deepEqual(noComparable.fields,[]);
  assert.deepEqual(baseline,before);
});

test('local Soroban WASM agrees with the engine and still evaluates v1', {
  skip: !process.env.FINTRUST_SCORE_WASM || !process.env.FINTRUST_SCORE_RUNNER
},async()=>{
  const engine=createScoreEngine({...process.env, FINTRUST_SCORE_ENGINE:'soroban-local'});
  for (const input of [
    sample,{...sample,monthlyDebtPaymentVnd:2_250_001}, {...sample,monthlyDebtPaymentVnd:0,reserveBalanceVnd:0},
    {...sample,monthlyIncomeHistoryVnd:history(0,1,2,3,4,5)}, {...sample,monthlyIncomeHistoryVnd:history(0)},
    {...sample,monthlyIncomeHistoryVnd:history(Number.MAX_SAFE_INTEGER,0,0,0,0,0), reserveBalanceVnd:Number.MAX_SAFE_INTEGER},
    {...sample,monthlyIncomeHistoryVnd:null}, {...sample,reserveBalanceVnd:null}
  ]) assert.deepEqual(await engine.calculate(input,model),calculateFourFactor(input));
  assert.equal((await engine.calculate(v04)).score,84);
});
