import { createApplicationReports } from '../src/application-reports-v02.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { PDFDocument } from 'pdf-lib';
import { createApplicationsService } from '../src/applications-v02.mjs';
import { bankPolicy, createBankLinkService } from '../src/bank-link-v04.mjs';
import { createCatalogService } from '../src/catalog-v02.mjs';
import { createLendingBankSimulator } from '../src/lending-bank-simulator.mjs';
import { createLendingLifecycle } from '../src/lending-lifecycle.mjs';
import { createLendingLookup, processLendingLookup } from '../src/lending-lookup.mjs';
import { processLendingPolicySync } from '../src/lending-policy-demo.mjs';
import { processLendingReview } from '../src/lending-review-worker.mjs';
import { createLendingSorobanLocal } from '../src/lending-soroban-local.mjs';
import { first } from '../src/phase04-db.mjs';
import { createScoreEngine } from '../src/score-engine-v04.mjs';
import { createScoreService } from '../src/score-v04.mjs';

const connection = name => {
  const url=new URL(process.env[name]);
  assert.match(url.pathname,/^\/fintrust_lending_smoke_lookup$/);
  assert.match(url.searchParams.get('host'),/^\/(private\/)?tmp\/fintrust-lending-smoke\./);
  return url.href;
};
const db = new Pool({connectionString:connection('FINTRUST_LENDING_SMOKE_ADMIN_URL')});
const pool = new Pool({connectionString:connection('FINTRUST_LENDING_SMOKE_RUNTIME_URL')});
const {wizard,roles:{owner}}=JSON.parse(readFileSync(new URL('../../../packages/contracts/v0.2/lending-demo.fixture.json',import.meta.url)));
const adapter=createLendingSorobanLocal(process.env);
const apps=createApplicationsService(pool);
const reports=createApplicationReports(pool);
const banks=createBankLinkService(pool);
const lookup=createLendingLookup(pool);
const scores=createScoreService(pool,createScoreEngine({...process.env,FINTRUST_SCORE_ENGINE:'soroban-local'}),null);
const catalog=createCatalogService(pool);
const lifecycle=createLendingLifecycle(pool,{simulator:createLendingBankSimulator(pool),demoControls:true});
const run=randomUUID();

async function publish(name, floor, mode, maxDtiBps, exceptionLimits) {
  const draft=await catalog.draft(owner,{...wizard.draftInput,name:`${name} ${run.slice(0,8)}`,
    minFts:floor,disbursementMode:mode,rules:{...wizard.draftInput.rules,
      minCashFlow:null,minRepaymentCapacity:65,minSavings:65,minReserve:65,minIncomeStability:100,
      maxMonthlyObligationVnd:20e6,...(exceptionLimits?{exceptionLimits}:{}),...(maxDtiBps == null ? {} : {maxProjectedDtiBps:maxDtiBps})}},randomUUID());
  await catalog.publish(owner,draft.packageVersionId,randomUUID(),{...wizard.publishInput,automaticDelegationAccepted:mode==='AUTO'});
  assert.equal(await processLendingPolicySync(pool,adapter),true);
  return draft.packageVersionId;
}

async function review(appId, status) {
  for (let step=0; step<6; step+=1) {
    const row=await first(db,'SELECT * FROM fintrust.lending_application_states WHERE application_id=$1',[appId]);
    if (row.status===status) return row;
    if (!await processLendingReview(pool,{adapter,aiEnabled:false})) break;
  }
  const state=await first(db,`SELECT s.status,s.outcome,j.last_error FROM fintrust.lending_application_states s
    JOIN fintrust.lending_review_jobs j USING(application_id) WHERE s.application_id=$1`,[appId]);
  assert.fail(`Expected ${status}, received ${JSON.stringify(state)}`);
}

try {
  const initialOffer=await publish('FTS Lookup Initial',70,'AUTO');
  const lookupOffer=await publish('FTS Lookup Verification',90,'MANUAL');
  const dtiOffer=adapter.dtiDeploymentRef ? await publish('Projected DTI Verification',90,'MANUAL',2500) : null;
  const dtiWorseOffer=dtiOffer ? await publish('Projected DTI Lower Income',70,'MANUAL',3000) : null;
  if (dtiOffer) {
    const pinned=await first(db,`SELECT p.rules,s.deployment_ref FROM fintrust.lending_policies p
      JOIN fintrust.lending_policy_sync s ON s.policy_id=p.id WHERE p.package_version_id=$1`,[dtiOffer]);
    assert.equal(pinned.rules.maxProjectedDtiBps,2500);
    assert.equal(pinned.deployment_ref,adapter.dtiDeploymentRef);
  }
  const exceptionOffer=await publish('Soft Rule Exception',90,'AUTO',null,{FTS_FLOOR:80});
  const {code:sourceKey}=await first(db,`SELECT o.code FROM fintrust.organizations o
    JOIN fintrust.package_versions p ON p.organization_id=o.id WHERE p.id=$1`,[initialOffer]);
  const admin={role:'PLATFORM_ADMIN',userId:(await first(db,"SELECT id FROM fintrust.users WHERE kind='PLATFORM_ADMIN' LIMIT 1")).id};
  await db.query(`INSERT INTO fintrust.lending_lookup_sandbox_sources(source_key,supports_lookup)
    VALUES($1,true) ON CONFLICT(source_key) DO UPDATE SET supports_lookup=true`,[sourceKey]);

  const incomeReport=amount=>({windowEndMonth:'2026-11',monthlyIncomeHistoryVnd:Array(6).fill(amount)});
  const scenarios=[
    {label:'better',observation:{income:incomeReport(21e6)},expected:96,outcome:'CONTRACT_PASS'},
    {label:'worse',observation:{reserve:{reserveBalanceVnd:0}},expected:56,outcome:'CONTRACT_FAIL'},
    {label:'soft-exception',observation:{},expected:81,outcome:'CONTRACT_FAIL',offer:exceptionOffer}
  ];
  if (dtiOffer) scenarios.push(
    {label:'dti-better',observation:{income:incomeReport(21e6)},expected:96,outcome:'CONTRACT_PASS',actualDti:'19,62%',offer:dtiOffer,limit:'25,00%'},
    {label:'dti-worse',observation:{income:incomeReport(12e6),reserve:{reserveBalanceVnd:0}},expected:40,outcome:'CONTRACT_FAIL',
      actualDti:'34,33%',offer:dtiWorseOffer,limit:'30,00%',baselineOutcome:'CONTRACT_PASS'},
    {label:'dti-missing',observation:{income:incomeReport(21e6)},expected:96,outcome:'CONTRACT_PASS',
      actualDti:'19,62%',offer:dtiOffer,limit:'25,00%',baselineOutcome:'DATA_REQUIRED'}
  );
  for (const {label,observation,expected,outcome,actualDti,offer,limit,baselineOutcome="CONTRACT_FAIL"} of scenarios) {
    const borrower={userId:randomUUID(),role:'BORROWER'};
    const key=`lookup-${label}-${run}`;
    await db.query(`INSERT INTO fintrust.users(id,email,display_name,kind,fixture_key)
      VALUES($1,$2,'FTS Lookup Smoke','BORROWER',$3)`,[borrower.userId,`${key}@example.invalid`,key]);
    await db.query(`INSERT INTO fintrust.borrowers(user_id,identity_status,identity_verified_at)
      VALUES($1,'VERIFIED',clock_timestamp())`,[borrower.userId]);
    await db.query(`INSERT INTO fintrust.lending_lookup_sandbox_observations(source_key,borrower_fixture_key,observation,observation_v2)
      VALUES($1,$2,'{}',$3)`,[sourceKey,key,observation]);
    const session=await banks.start(borrower,{bankCode:'BIDV',accountNumber:'0000000001'});
    const link=await banks.confirm(borrower,session.id,{accepted:true,consentPolicyVersion:bankPolicy});
    const score=await scores.calculate(borrower,{});
    assert.equal(score.score,92);
    assert.equal(score.engineSource,'soroban-local');
    const submit=(packageVersionId,amountVnd)=>apps.submit(borrower,{
      packageVersionId,amountVnd,termMonths:12,payoutAccountId:link.payoutAccountId,consentPolicyVersion:'DEMO-1'
    },randomUUID());

    const initial=await submit(initialOffer,10e6);
    assert.equal((await lookup.borrowerList(borrower)).find(row=>row.applicationId===initial.id),undefined);
    await review(initial.id,'AWAITING_TERMS_ACCEPTANCE');
    const terms=await lifecycle.terms(borrower,initial.id);
    await lifecycle.accept(borrower,initial.id,{termsVersionId:terms.id},randomUUID());
    assert.equal((await first(db,'SELECT status FROM fintrust.lending_loans WHERE application_id=$1',[initial.id])).status,'ACTIVE');

    const second=await submit(offer??lookupOffer,2e6);
    if (!actualDti || baselineOutcome!=='DATA_REQUIRED') {
      const expectedStatus=baselineOutcome==='CONTRACT_PASS'?'PENDING_BANK_CONFIRMATION':'WAITING_FINTRUST_ADMIN';
      await review(second.id,expectedStatus);
      assert.equal((await lookup.borrowerList(borrower)).find(row=>row.applicationId===second.id),undefined);
      if (expectedStatus==='WAITING_FINTRUST_ADMIN') {
        const detail=await apps.adminDetail(admin,second.id,true);
        const pdf=await reports.metadata(admin,'admin',second.id);
        await reports.confirm(admin,'admin',second.id,pdf.pdfVersionId);
        const decision={decision:'APPROVE',reason:'Smoke chính sách ngoại lệ đã cấu hình',reportVersionId:pdf.pdfVersionId};
        if (label==='soft-exception') {
          const approved=await apps.decide(admin,second.id,decision,randomUUID());
          assert.equal(approved.status,'PENDING_BANK_CONFIRMATION');
          assert.equal(approved.adjudication.outcome,'CONTRACT_FAIL');
          assert.equal(await first(db,'SELECT 1 FROM fintrust.lending_bank_authorizations WHERE application_id=$1',[second.id]),undefined);
          const lenderPdf=await reports.metadata(owner,'lender',second.id);
          await reports.confirm(owner,'lender',second.id,lenderPdf.pdfVersionId);
          const bank=await lifecycle.bankDecide(owner,second.id,{decision:'AGREE',reason:'Smoke quyết định ngân hàng',
            reportVersionId:lenderPdf.pdfVersionId},randomUUID());
          assert.equal(bank.status,'AWAITING_TERMS_ACCEPTANCE');
        } else {
          await assert.rejects(apps.decide(admin,second.id,decision,randomUUID()),{code:'EXCEPTION_NOT_PERMITTED'});
        }
        assert.equal(detail.assessment.assessedTotal,81);
      }
      console.log(`Conditional lookup ${label}: ${expectedStatus}, no lookup triggered.`);
      continue;
    }

    if (baselineOutcome==='DATA_REQUIRED') {
      // Simulate an unavailable income observation in the pinned round-one data.
      await db.query(`UPDATE fintrust.lending_financial_states f
        SET fts_inputs=jsonb_set(f.fts_inputs,'{monthlyIncomeHistoryVnd,0}','null')
        FROM fintrust.lending_application_states s WHERE s.application_id=$1
          AND (f.borrower_id,f.revision)=(s.borrower_id,s.borrower_revision)`,[second.id]);
    }
    assert.equal(await processLendingReview(pool,{adapter,aiEnabled:false}),true);
    const request=(await lookup.borrowerList(borrower)).find(row=>row.applicationId===second.id);
    assert.equal(request.status,'AWAITING_CONSENT');
    await lookup.consent(borrower,request.id,{decision:'GRANT'});
    assert.equal(await processLendingLookup(pool),true);
    await review(second.id,outcome==='CONTRACT_PASS'?'PENDING_BANK_CONFIRMATION':'WAITING_FINTRUST_ADMIN');
    const final=(await lookup.borrowerList(borrower)).find(row=>row.id===request.id);
    assert.equal(final.status,'COMPLETED');
    assert.deepEqual(final.rounds.map(row=>[row.round,row.fts,row.outcome]),[[1,81,baselineOutcome],[2,expected,outcome]]);
    const attempts=(await db.query(`SELECT request FROM fintrust.lending_evaluation_attempts
      WHERE application_id=$1 ORDER BY attempt`,[second.id])).rows;
    assert.equal(attempts.length,2);
    assert.deepEqual(attempts[0].request.snapshot.component_scores,
      {cash_flow:67,debt_capacity:65,savings:65,reserve:100,income_stability:100});
    assert.equal((await first(db,'SELECT score FROM fintrust.fts_assessments WHERE id=$1',[score.assessmentId])).score,'92');
    assert.equal((await first(db,'SELECT fts_score_at_submission FROM fintrust.applications WHERE id=$1',[second.id])).fts_score_at_submission,'81');
    const result=await first(db,`SELECT f.facts,p.pdf_bytes FROM fintrust.lending_report_inputs f
      JOIN fintrust.report_pdf_versions p USING(application_id) WHERE f.application_id=$1`,[second.id]);
    assert.equal(result.facts.score,expected);
    assert.equal(result.facts.modelVersion,'FTS-DEMO-0.2');
    const form=(await PDFDocument.load(result.pdf_bytes)).getForm();
    assert.equal(form.getTextField('fts_total').getText(),String(expected));
    const text=form.getTextField('component_details').getText();
    for (const label of ['FTS-DEMO-0.2','Trả nợ (30%)','Tích lũy (25%)','Quỹ dự phòng (25%)','Ổn định thu nhập (20%)']) {
      assert.ok(text.includes(label),label);
    }
    const detail=await apps.adminDetail(admin,second.id,true);
    assert.equal(detail.assessment.assessedTotal,expected);
    assert.deepEqual(detail.workflow.rounds.map(row=>[row.modelVersion,row.fts]),[
      ['FTS-DEMO-0.2',81],['FTS-DEMO-0.2',expected]
    ]);
    assert.equal(detail.workflow.rounds[1].components.reserve,observation.reserve?0:100);

    const manual=await lookup.adminCreate(admin,{borrowerId:borrower.userId,bankId:request.bankId,
      purpose:'Kiểm thử phạm vi tra cứu',scopes:Object.keys(observation).map(key=>key.toUpperCase())},randomUUID());
    await lookup.consent(borrower,manual.id,{decision:'GRANT'});
    assert.equal(await processLendingLookup(pool),true);
    const manualResult=(await lookup.adminList(admin,manual.id)).find(row=>row.id===manual.id);
    assert.equal(manualResult.status,'COMPLETED');
    assert.deepEqual(manualResult.data,observation);
    const dti=detail.workflow.rounds.map(round=>round.checks.find(check=>check.code==='PROJECTED_DTI'));
    if (actualDti) {
      const missing=baselineOutcome==='DATA_REQUIRED';
      const initialStatus={DATA_REQUIRED:'DATA_REQUIRED',CONTRACT_PASS:'PASS',CONTRACT_FAIL:'FAIL'}[baselineOutcome];
      assert.deepEqual(dti.map(check=>[check.actual,check.requirement,check.status]),
        [[missing?null:'27,47%',`≤ ${limit}`,initialStatus],[actualDti,`≤ ${limit}`,outcome==='CONTRACT_PASS'?'PASS':'FAIL']]);
      assert.equal(attempts[0].request.verified_income_six_month_total_vnd,missing?null:'90000000');
      assert.equal(attempts[1].request.verified_income_six_month_total_vnd,
        String(observation.income.monthlyIncomeHistoryVnd[0]*6));
      assert.equal(result.facts.projectedDti.actual,actualDti);
      const explanation=form.getTextField('explanation').getText();
      assert.ok(explanation.includes(actualDti));
      assert.ok(explanation.includes(limit));
      assert.deepEqual(detail.assessment.projectedDti,result.facts.projectedDti);
      const preview=await first(db,`SELECT checks FROM fintrust.lending_preview_events
        WHERE application_id=$1 AND phase='CONTRACT_RESULT'`,[second.id]);
      assert.equal(preview.checks.find(check=>check.code==='PROJECTED_DTI').status,dti[1].status);
      console.log(`Projected DTI ${label}: ${dti[0].actual??'missing'} → ${actualDti}, limit ${limit}, ${dti[0].status} → ${dti[1].status}.`);
    } else {
      assert.deepEqual(dti,[undefined,undefined]);
      assert.equal(result.facts.projectedDti,undefined);
    }
    console.log(`FTS v2 ${label}: baseline 81 → ${expected}, ${outcome}, pinned attempts, PDF and scoped Admin lookup.`);
  }
} finally {
  await pool.end();
  await db.end();
}
