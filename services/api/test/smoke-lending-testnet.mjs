import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { createLendingStellarTestnet } from '../src/lending-stellar-testnet.mjs';
import { opaqueRef,policyProjection } from '../src/lending-wire.mjs';

const url=new URL(process.env.FINTRUST_LENDING_SMOKE_RUNTIME_URL);
assert.match(url.searchParams.get('host'),/^\/(private\/)?tmp\/fintrust-lending-smoke\./);
const pool=new Pool({connectionString:url.href});
const secret=execFileSync('stellar',['keys','secret','fintrust-demo-writer'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
const adapter=createLendingStellarTestnet(pool,{...process.env,FINTRUST_LENDING_TESTNET_SIGNER_SECRET:secret,
  FINTRUST_LENDING_TESTNET_FIXTURES:'synthetic-lending-smoke'});
try {
  const row={
    package_id:randomUUID(),borrower_id:randomUUID(),version_number:1,
    bank_source:'FINTRUST_SYNTHETIC_VN',borrower_fixture_key:'synthetic-lending-smoke',min_fts:70,
    min_vnd:1,max_vnd:20000000,min_months:1,max_months:24,rules:{
      minCashFlow:null,minRepaymentCapacity:null,minSavings:null,minReserve:null,minIncomeStability:null,
      maxMonthlyObligationVnd:5000000,maxProjectedDtiBps:3500,maxActiveOverdueDays:null,maxLateInstallments:null
    }
  };
  for (let retry=0; ; retry+=1) {
    try { await adapter.confirmPolicy(row); break; }
    catch(error) {
      if (retry>=20 || error.message!=='RPC_CONFIRMATION_PENDING') throw error;
      await new Promise(resolve=>setTimeout(resolve,2200));
    }
  }
  const policy=policyProjection(row).ref;
  const borrower=opaqueRef('borrower',row.borrower_id);
  const now=Math.floor(Date.now()/1000);
  const request = (id,income,round=1)=>({
    application_ref:opaqueRef('application',id),attempt:round,borrower_ref:borrower,policy_ref:policy,
    amount_vnd:'10000000',term_months:12,verified_income_six_month_total_vnd:income,
    snapshot:{active_overdue_days:0,borrower_ref:borrower,borrower_revision:String(round),policy_ref:policy,
      component_scores:{cash_flow:80,debt_capacity:85,income_stability:100,reserve:100,savings:85},
      current_monthly_obligation_vnd:'3000000',proposed_monthly_payment_vnd:'1000000',outstanding_debt_vnd:'16000000',
      issued_at:String(now-15),expires_at:String(now+540),fts_total:92,late_installments:0}
  });
  const lookupId=randomUUID();
  for (const [name,req,outcome,reasons] of [
    ['PASS',request(randomUUID(),'90000000'),1,[]],['FAIL',request(randomUUID(),'60000000'),2,[12]],
    ['ROUND_1',request(lookupId,null),3,[]],['ROUND_2',request(lookupId,'90000000',2),1,[]]
  ]) {
    let result;
    for (let retry=0; retry<35; retry+=1) {
      try { result=await adapter.evaluateLookup(req,row); break; }
      catch(error) {
        if (!['RPC_CONFIRMATION_PENDING','RPC_READ_UNAVAILABLE'].includes(error.message)) throw error;
        await new Promise(resolve=>setTimeout(resolve,2200));
      }
    }
    assert.ok(result,name);
    assert.deepEqual([result.outcome,result.reasons],[outcome,reasons]);
    assert.deepEqual(await adapter.evaluateLookup(req,row),result);
    console.log(JSON.stringify({case:name,outcome,reasons,...result.evidence}));
  }
} finally { await pool.end(); }
