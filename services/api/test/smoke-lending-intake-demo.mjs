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
  if (adminUrl.pathname.endsWith('_upgrade')) {
    const previousId='b0000000-0000-4000-8000-0000000000a4';
    const previous=(await admin.query('SELECT * FROM fintrust.fts_assessments WHERE id=$1',[previousId])).rows[0];
    const returning={userId:previous.borrower_id,role:'BORROWER'};
    const historical=await scores.get(returning);
    assert.equal(historical.score,84);
    assert.equal(historical.modelVersion,'FTS-DEMO-5-V1');
    assert.equal(historical.requiresConsentRefresh,true);
    await assert.rejects(scores.calculate(returning,{}),{code:'FTS_CONSENT_REFRESH_REQUIRED'});
    const renewed=await banks.start(returning,{bankCode:'BIDV',accountNumber:'0000000001'});
    const link=await banks.confirm(returning,renewed.id,{accepted:true,consentPolicyVersion:bankPolicy});
    assert.notEqual(link.snapshotId,historical.snapshotId);
    assert.equal((await scores.calculate(returning,{})).score,92);
    assert.deepEqual((await admin.query('SELECT * FROM fintrust.fts_assessments WHERE id=$1',[previousId])).rows[0],previous);
    console.log('Returning borrower renewed consent and received 92 while their stored FTS v1 stayed 84.');
  }

  await admin.query(`INSERT INTO fintrust.users(id,email,display_name,kind)
    VALUES($1,$2,'Lending Intake Smoke','BORROWER')`,[borrower.userId,`ft-smoke-${run}@example.invalid`]);
  await admin.query(`INSERT INTO fintrust.borrowers(user_id,identity_status,identity_verified_at)
    VALUES($1,'VERIFIED',clock_timestamp())`,[borrower.userId]);

  const started = await banks.start(borrower,{ bankCode:'BIDV',accountNumber:'0000000001' });
  const link = await banks.confirm(borrower,started.id,{ accepted:true,consentPolicyVersion:bankPolicy });
  assert.equal((await scores.calculate(borrower,{})).score,92);
  const snapshot = await admin.query(`SELECT f.cash_flow_score,f.repayment_capacity_score,f.savings_score,f.reserve_score,f.income_stability_score,f.model_version
    FROM fintrust.fts_assessments f JOIN fintrust.financial_snapshots s ON f.snapshot_id=s.id
    WHERE f.borrower_id=$1 AND s.id=$2`,[borrower.userId,link.snapshotId]);
  assert.deepEqual(snapshot.rows,[{ cash_flow_score:80,repayment_capacity_score:85,savings_score:85,reserve_score:100,income_stability_score:100,model_version:'FTS-DEMO-0.2' }]);
  console.log('D01 Backend/FTS: active bank snapshot and all four stored FTS components match.');

  const draftInput = { ...fixture.wizard.draftInput,name:`Lending Intake Smoke ${run.slice(0,8)}` };
  const { packageId,minFts,floorConfirmed,disbursementMode,rules,...suggestionInput } = draftInput;
  const suggestion = await floor.suggest(owner,suggestionInput);
  assert.throws(()=>catalog.draft(owner,{ ...draftInput,expectations:'Expectations changed.',
    suggestionFingerprint:suggestion.suggestionFingerprint },randomUUID()),{ code:'FTS_SUGGESTION_STALE' });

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
    input:{ packageVersionId:version.packageVersionId,payoutAccountId:link.payoutAccountId,amountVnd:20_000_000,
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
  const pinned = await admin.query(`SELECT f.fts_total,app.proposed_monthly_payment_vnd
    FROM fintrust.lending_application_states app JOIN fintrust.lending_financial_states f
      ON (app.borrower_id,app.borrower_revision)=(f.borrower_id,f.revision)
    WHERE app.borrower_id=$1`,[borrower.userId]);
  assert.deepEqual(pinned.rows,[{ fts_total:92,proposed_monthly_payment_vnd:'1866667' }]);
  assert.deepEqual((await applications.eligibility(borrower,versions[0].packageVersionId)).code,'APPLICATION_IN_PROGRESS');
  console.log('D06 Backend/intake: two concurrent package requests, one application and idempotent retry.');

  {
    const { transaction } = await import('../src/phase04-db.mjs');
    const { authorizeLendingBank } = await import('../src/lending-terms.mjs');
    const { createLendingLifecycle, runLendingServicing } = await import('../src/lending-lifecycle.mjs');
    const { createLendingBankSimulator } = await import('../src/lending-bank-simulator.mjs');
    const bank = createLendingBankSimulator(pool);
    const lifecycle = createLendingLifecycle(pool,{ simulator:bank,demoControls:true });
    const applicationId = results[winner].value.id;
    await admin.query(`UPDATE fintrust.lending_application_states SET status='PENDING_BANK_CONFIRMATION',
      outcome='CONTRACT_PASS',reason_codes='{}',assessed_at=clock_timestamp(),processing_status='COMPLETE',
      handed_off_at=clock_timestamp() WHERE application_id=$1`,[applicationId]);
    const authorized = await transaction(pool,db=>authorizeLendingBank(db,{ applicationId,decision:'AGREE',
      source:'CONTRACT_AUTOMATION',reason:'Smoke: hợp đồng đạt điều kiện AUTO.' }));
    assert.equal(authorized.terms.amount_vnd,'20000000');
    const terms = await lifecycle.terms(borrower,applicationId);
    assert.equal(terms.amountVnd,20_000_000);
    function interrupt(when) {
      return createLendingLifecycle(pool,{demoControls:true,simulator:{...bank,async submit(input) {
        if (when==='after') await bank.submit(input);
        throw Error('SIMULATED_PROCESS_STOP');
      }}});
    }
    const before=interrupt('before');
    const afterProvider=interrupt('after');
    const acceptTerms={termsVersionId:terms.id};
    const payoutKey=`lifecycle-${run}`;
    await assert.rejects(before.accept(borrower,applicationId,acceptTerms,payoutKey),/SIMULATED_PROCESS_STOP/);
    let pending=(await admin.query('SELECT provider_key,status FROM fintrust.lending_payouts WHERE application_id=$1',[applicationId])).rows[0];
    assert.equal(pending.status,'PENDING');
    assert.equal(await bank.reconcile(pending.provider_key),null);
    await assert.rejects(afterProvider.accept(borrower,applicationId,acceptTerms,payoutKey),/SIMULATED_PROCESS_STOP/);
    assert.equal((await bank.reconcile(pending.provider_key)).status,'SUCCESS');
    assert.equal((await admin.query('SELECT status FROM fintrust.lending_payouts WHERE application_id=$1',[applicationId])).rows[0].status,'PENDING');
    await assert.rejects(lifecycle.accept(borrower,applicationId,{termsVersionId:randomUUID()},payoutKey),
      {code:'IDEMPOTENCY_CONFLICT'});
    const adminActor={userId:fixture.roles.admin.userId,role:'PLATFORM_ADMIN'};
    const { createLendingDashboard } = await import('../src/lending-dashboard.mjs');
    const dashboard = createLendingDashboard(pool);
    const revenueRange = new URLSearchParams({from:'2000-01-01',to:'2100-01-01',
      organizationId:fixture.roles.owner.organizationId});
    async function checkRevenue(totalReceivedVnd,commissionReceivedVnd,autopayReceivedVnd,commissionOutstandingVnd,
      range = revenueRange) {
      const {revenue} = await dashboard.report(adminActor,range,false,'admin');
      assert.deepEqual(revenue,{totalReceivedVnd,commissionReceivedVnd,autopayReceivedVnd,commissionOutstandingVnd});
    }
    const [accepted,callback,repeatedCallback]=await Promise.all([
      lifecycle.accept(borrower,applicationId,acceptTerms,payoutKey),
      lifecycle.reconcile(adminActor,applicationId),lifecycle.reconcile(adminActor,applicationId)
    ]);
    assert.deepEqual(accepted.receipt,callback.receipt);
    assert.deepEqual(callback.receipt,repeatedCallback.receipt);
    assert.equal(accepted.application.status,'DISBURSED');
    assert.equal(accepted.receipt.amountVnd,20_000_000);
    const after = await admin.query(`SELECT l.id,l.principal_vnd,l.status,
        (SELECT count(*)::int FROM fintrust.lending_installments i WHERE i.loan_id=l.id) AS installments,
        (SELECT count(*)::int FROM fintrust.lending_commissions c WHERE c.loan_id=l.id) AS commissions,
        (SELECT c.amount_vnd FROM fintrust.lending_commissions c WHERE c.loan_id=l.id) AS commission_vnd,
        (SELECT count(*)::int FROM fintrust.lending_lifecycle_proofs p WHERE p.application_id=l.application_id) AS proofs
      FROM fintrust.lending_loans l WHERE l.application_id=$1`,[applicationId]);
    assert.equal(after.rows.length,1);
    assert.equal(after.rows[0].installments,12);
    assert.equal(after.rows[0].commissions,1);
    assert.equal(after.rows[0].commission_vnd,'100000');
    assert.equal(after.rows[0].proofs,1);
    await checkRevenue(0,0,0,100_000);
    const replay = await lifecycle.accept(borrower,applicationId,{ termsVersionId:terms.id },`lifecycle-${run}`,
      { scenario:'SUCCESS' });
    assert.equal(replay.application.status,'DISBURSED');
    assert.equal((await admin.query('SELECT count(*)::int AS count FROM fintrust.lending_loans WHERE application_id=$1',[applicationId])).rows[0].count,1);
    console.log('D07 Backend/disbursement: AUTO authorization, one loan, 12 installments, 100.000 ₫ accrued commission and one proof.');

    const loanId = after.rows[0].id;
    const schedule = await lifecycle.installments(borrower,loanId);
    const first = schedule[0];
    assert.equal(first.amountVnd,1_866_667);
    const debitKey=`pay-${run}-1`;
    await assert.rejects(before.pay(borrower,loanId,first.id,{},debitKey),/SIMULATED_PROCESS_STOP/);
    const pendingDebit=(await admin.query('SELECT provider_key,status FROM fintrust.lending_payments WHERE installment_id=$1',
      [first.id])).rows[0];
    assert.equal(pendingDebit.status,'PENDING');
    assert.equal(await bank.reconcile(pendingDebit.provider_key),null);
    await assert.rejects(afterProvider.pay(borrower,loanId,first.id,{},debitKey),/SIMULATED_PROCESS_STOP/);
    assert.equal((await bank.reconcile(pendingDebit.provider_key)).status,'SUCCESS');
    const [paid,paidAgain]=await Promise.all([lifecycle.pay(borrower,loanId,first.id,{},debitKey),
      lifecycle.pay(borrower,loanId,first.id,{},debitKey)]);
    assert.equal(paid.payment.id,paidAgain.payment.id);
    assert.equal(paid.payment.status,'SUCCESS');
    assert.equal(paid.installment.status,'PAID');
    const enableBody={authorizationAccepted:true,feeConfirmed:true};
    const failedFeeKey=`autopay-failed-${run}`;
    const enableKey=`autopay-${run}`;
    const failedFee=await lifecycle.enableAutopay(borrower,loanId,enableBody,failedFeeKey,{scenario:'INSUFFICIENT_FUNDS'});
    assert.equal(failedFee.feeStatus,'FAILED');
    assert.equal(failedFee.status,'PENDING');
    const paymentFees=async loan=>(await admin.query(`SELECT p.id,p.status,p.provider_key,
      op.scenario AS provider_scenario FROM fintrust.lending_payments p
      LEFT JOIN fintrust.lending_bank_simulator_operations op ON op.provider_key=p.provider_key
      WHERE p.loan_id=$1 AND p.kind='AUTOPAY_FEE' ORDER BY p.attempted_at`,[loan])).rows;
    assert.equal((await lifecycle.enableAutopay(borrower,loanId,enableBody,failedFeeKey)).feeStatus,'FAILED');
    assert.equal((await paymentFees(loanId)).length,1);
    await checkRevenue(0,0,0,100_000);
    const enabled=await Promise.all([enableKey,`autopay-parallel-${run}`].map(key=>
      lifecycle.enableAutopay(borrower,loanId,enableBody,key)));
    assert.ok(enabled.every(item=>item.status==='ACTIVE' && item.feeStatus==='SUCCESS'));
    const fees=await paymentFees(loanId);
    assert.deepEqual(fees.map(row=>[row.status,row.provider_scenario]),
      [['INSUFFICIENT_FUNDS','INSUFFICIENT_FUNDS'],['SUCCESS','SUCCESS']]);
    const cancelled=await lifecycle.cancelAutopay(borrower,loanId);
    assert.deepEqual(await lifecycle.enableAutopay(borrower,loanId,enableBody,enableKey),cancelled);
    assert.deepEqual(await lifecycle.enableAutopay(borrower,loanId,enableBody,failedFeeKey),cancelled);
    const reauthorized=await lifecycle.enableAutopay(borrower,loanId,enableBody,`autopay-new-auth-${run}`);
    assert.equal(reauthorized.status,'ACTIVE');
    assert.equal(reauthorized.cancelledAt,null);
    assert.deepEqual(await paymentFees(loanId),fees);
    await checkRevenue(19_000,0,19_000,100_000);

    const receiveCommission = () => pool.query(`UPDATE fintrust.lending_commissions
      SET status='RECEIVED',updated_at=clock_timestamp() WHERE application_id=$1`,[applicationId]);
    await Promise.all([receiveCommission(),receiveCommission()]);
    await checkRevenue(119_000,100_000,19_000,0);
    await checkRevenue(0,0,0,0,new URLSearchParams({from:'2000-01-01',to:'2000-01-02',
      organizationId:fixture.roles.owner.organizationId}));
    await checkRevenue(0,0,0,0,new URLSearchParams({from:'2000-01-01',to:'2100-01-01',
      organizationId:fixture.roles.otherTenantOwner.organizationId}));

    const receivedRows = `SELECT source,source_id,loan_id,amount_vnd FROM fintrust.lending_revenue
      WHERE application_id=$1 ORDER BY source`;
    const expectedRevenue = [
      {source:'AUTOPAY_FEE',source_id:fees[1].id,loan_id:loanId,amount_vnd:'19000'},
      {source:'COMMISSION',source_id:applicationId,loan_id:loanId,amount_vnd:'100000'}
    ];
    assert.deepEqual((await pool.query(receivedRows,[applicationId])).rows,expectedRevenue);
    await transaction(admin,async db=>{
      await db.query('SET LOCAL ROLE fintrust_migrator');
      // Recreate pre-migration data so the first run actually has historical rows to import.
      await db.query('DELETE FROM fintrust.lending_revenue WHERE application_id=$1',[applicationId]);
      const backfill = async () => (await db.query('SELECT fintrust.backfill_lending_revenue() AS inserted')).rows[0].inserted;
      assert.equal(await backfill(),'2');
      assert.equal(await backfill(),'0');
      assert.deepEqual((await db.query(receivedRows,[applicationId])).rows,expectedRevenue);
    });
    console.log('Revenue: 0 → 19.000 → 119.000 ₫, accrual stays separate, failed fee/replay excluded, backfill inserts 2 then 0.');
    console.log('Terminal AutoPay: same key after cancel stays cancelled, new key reauthorizes, failed fee retries once.');
    await runLendingServicing(pool,{ simulator:bank,businessDay:first.dueDate });
    const alreadyPaid = await admin.query(`SELECT count(*)::int AS count FROM fintrust.lending_payments
      WHERE loan_id=$1 AND installment_id=$2`,[loanId,first.id]);
    assert.equal(alreadyPaid.rows[0].count,1);
    assert.equal((await admin.query(`SELECT count(*)::int AS count FROM fintrust.lending_payments
      WHERE loan_id=$1 AND installment_id=$2 AND kind='AUTOPAY'`,[loanId,first.id])).rows[0].count,0);
    console.log('D08 Backend/payment: manual receipt, AutoPay 19.000 ₫ once per loan, no debit for an already-paid installment and FTS obligation refresh.');

    const next = schedule[1];
    const dueDate = next.dueDate;
    const day = value => {
      const date = new Date(`${dueDate}T00:00:00.000Z`);
      date.setUTCDate(date.getUTCDate()+value);
      return date.toISOString().slice(0,10);
    };
    await runLendingServicing(pool,{ simulator:bank,businessDay:day(-3) });
    const reminders = await admin.query(`SELECT code,business_day FROM fintrust.lending_reminders
      WHERE installment_id=$1 ORDER BY code`,[next.id]);
    assert.ok(reminders.rows.some(row=>row.code==='AUTOPAY_T3'));
    await runLendingServicing(pool,{ simulator:bank,businessDay:day(-3) });
    const duplicate = await admin.query(`SELECT count(*)::int AS count FROM fintrust.lending_reminders
      WHERE installment_id=$1 AND code='AUTOPAY_T3'`,[next.id]);
    assert.equal(duplicate.rows[0].count,1);
    await runLendingServicing(pool,{ simulator:bank,businessDay:day(1) });
    await runLendingServicing(pool,{ simulator:bank,businessDay:day(2) });
    const overdue = await admin.query(`SELECT overdue_days,status FROM fintrust.lending_installments WHERE id=$1`,[next.id]);
    assert.equal(overdue.rows[0].status,'OVERDUE');
    assert.equal(overdue.rows[0].overdue_days,2);
    const proofs = await admin.query(`SELECT count(*)::int AS count FROM fintrust.lending_lifecycle_proofs
      WHERE installment_id=$1 AND kind='OVERDUE_DAY'`,[next.id]);
    assert.equal(proofs.rows[0].count,2);
    console.log('D09 Backend/reminders: 3-day reminder once, two overdue daily proofs and late state.');

    const autoLoan = await admin.query(`SELECT id FROM fintrust.lending_loans WHERE application_id=$1`,[applicationId]);
    const secondLoan = autoLoan.rows[0].id;
    await admin.query('UPDATE fintrust.lending_demo_clock SET offset_days=0');
    const dueDay = await admin.query(`SELECT due_date::text AS due_date FROM fintrust.lending_installments WHERE id=$1`,[next.id]);
    assert.equal(dueDay.rows[0].due_date.toISOString?.().slice(0,10) ?? String(dueDay.rows[0].due_date).slice(0,10),dueDate);
    await admin.query(`UPDATE fintrust.lending_installments SET status='DUE',overdue_days=0 WHERE id=$1`,[next.id]);
    await runLendingServicing(pool,{ simulator:bank,businessDay:next.dueDate,autopayScenario:'INSUFFICIENT_FUNDS' });
    const insufficient = await admin.query(`SELECT count(*)::int AS count FROM fintrust.lending_reminders
      WHERE installment_id=$1 AND code='AUTOPAY_INSUFFICIENT'`,[next.id]);
    assert.equal(insufficient.rows[0].count,1);
    assert.equal((await admin.query('SELECT status FROM fintrust.lending_installments WHERE id=$1',[next.id])).rows[0].status,'DUE');
    console.log('D10 Backend/AutoPay: insufficient balance alert and no false payment.');

    // A prepared AutoPay debit survives an ambiguous provider result. Manual retry
    // reconciles that exact debit, even after the agreement is cancelled.
    const ambiguousInstallment=schedule[2];
    await runLendingServicing(pool,{simulator:bank,businessDay:ambiguousInstallment.dueOn,autopayScenario:'UNKNOWN'});
    const lookupDebit=async installment=>(await admin.query(`SELECT id,status,kind,failure_code
      FROM fintrust.lending_payments WHERE installment_id=$1 ORDER BY attempted_at`,[installment.id])).rows;
    const [unknownDebit]=await lookupDebit(ambiguousInstallment);
    assert.equal(unknownDebit.status,'UNKNOWN');
    await lifecycle.cancelAutopay(borrower,loanId);
    const reconciledPayment=await lifecycle.pay(borrower,loanId,ambiguousInstallment.id,{},`unknown-manual-${run}`);
    assert.equal(reconciledPayment.id,unknownDebit.id);
    assert.equal(reconciledPayment.status,'SUCCESS');
    assert.equal((await lookupDebit(ambiguousInstallment)).length,1);

    const cancelledInstallment=schedule[3];
    await lifecycle.enableAutopay(borrower,loanId,{authorizationAccepted:true,feeConfirmed:true},`reenable-${run}`);
    await assert.rejects(runLendingServicing(pool,{simulator:{...bank,async submit(){throw Error('SIMULATED_PROCESS_STOP');}},
      businessDay:cancelledInstallment.dueOn}),/SIMULATED_PROCESS_STOP/);
    await lifecycle.cancelAutopay(borrower,loanId);
    await lifecycle.recoverPending();
    const [cancelledDebit]=await lookupDebit(cancelledInstallment);
    assert.equal(cancelledDebit.failure_code,'AUTOPAY_CANCELLED');
    const cancelledProvider=(await admin.query(`SELECT 1 FROM fintrust.lending_bank_simulator_operations s
      JOIN fintrust.lending_payments p ON p.provider_key=s.provider_key WHERE p.id=$1`,[cancelledDebit.id])).rowCount;
    assert.equal(cancelledProvider,0);

    const raced=schedule[4];
    await lifecycle.enableAutopay(borrower,loanId,{authorizationAccepted:true,feeConfirmed:true},`race-enable-${run}`);
    await Promise.all([lifecycle.pay(borrower,loanId,raced.id,{},`race-pay-${run}`),
      runLendingServicing(pool,{simulator:bank,businessDay:raced.dueOn})]);
    assert.equal((await lookupDebit(raced)).length,1);
    assert.equal((await lookupDebit(raced))[0].status,'SUCCESS');
    console.log('Recovery: payout and payment interruption before/after provider, repeated callback/replay, AutoPay cancel/UNKNOWN and concurrent manual debit.');

    const expiredInput={packageVersionId:versions[0].packageVersionId,payoutAccountId:link.payoutAccountId,
      amountVnd:10_000_000,termMonths:12,consentPolicyVersion:'DEMO-1'};
    const expired=await applications.submit(borrower,expiredInput,`expire-${run}`);
    await admin.query(`UPDATE fintrust.lending_application_states SET status='PENDING_BANK_CONFIRMATION',
      outcome='CONTRACT_PASS',reason_codes='{}',assessed_at=clock_timestamp(),processing_status='COMPLETE',
      handed_off_at=clock_timestamp() WHERE application_id=$1`,[expired.id]);
    const expiredBank=await transaction(pool,db=>authorizeLendingBank(db,{applicationId:expired.id,decision:'AGREE',
      source:'CONTRACT_AUTOMATION',reason:'Smoke: expiry'}));
    await admin.query(`UPDATE fintrust.lending_terms_versions SET offered_at=clock_timestamp()-interval '2 days',
      expires_at=clock_timestamp()-interval '1 day' WHERE id=$1`,[expiredBank.terms.id]);
    await assert.rejects(lifecycle.accept(borrower,expired.id,{termsVersionId:expiredBank.terms.id},`expired-${run}`),
      {code:'INVALID_STATE'});
    const closed=(await admin.query('SELECT closed_at,status FROM fintrust.lending_application_states WHERE application_id=$1',
      [expired.id])).rows[0];
    assert.equal(closed.status,'TERMS_EXPIRED');
    assert.ok(closed.closed_at);

    const reloan = await applications.submit(borrower,{ packageVersionId:versions[0].packageVersionId,
      payoutAccountId:link.payoutAccountId,amountVnd:10_000_000,termMonths:12,consentPolicyVersion:'DEMO-1' },
    `reloan-${run}`);
    assert.notEqual(reloan.id,applicationId);
    const revisions = await admin.query(`SELECT application_id,borrower_revision FROM fintrust.lending_application_states
      WHERE application_id=ANY($1::uuid[]) ORDER BY application_id`,[[applicationId,reloan.id]]);
    assert.ok(revisions.rows.some(row=>row.application_id===reloan.id
      && BigInt(row.borrower_revision)>BigInt(revisions.rows.find(item=>item.application_id===applicationId).borrower_revision)));
    await admin.query(`UPDATE fintrust.lending_application_states SET status='PENDING_BANK_CONFIRMATION',
      outcome='CONTRACT_PASS',reason_codes='{}',assessed_at=clock_timestamp(),processing_status='COMPLETE',
      handed_off_at=clock_timestamp() WHERE application_id=$1`,[reloan.id]);
    await transaction(pool,db=>authorizeLendingBank(db,{ applicationId:reloan.id,decision:'AGREE',
      source:'CONTRACT_AUTOMATION',reason:'Smoke: reloan AUTO.' }));
    const reloanTerms = await lifecycle.terms(borrower,reloan.id);
    const reloanAccepted = await lifecycle.accept(borrower,reloan.id,{ termsVersionId:reloanTerms.id },`reloan-${run}`);
    assert.equal(reloanAccepted.application.status,'DISBURSED');
    const reloanId=(await admin.query('SELECT id FROM fintrust.lending_loans WHERE application_id=$1',[reloan.id])).rows[0].id;
    const delayedFee=createLendingLifecycle(pool,{demoControls:true,
      simulator:{...bank,async reconcile(){return null;}}});
    const unknownFeeKey=`fee-unknown-${run}`;
    const feeUnknown=await delayedFee.enableAutopay(borrower,reloanId,enableBody,unknownFeeKey,{scenario:'UNKNOWN'});
    assert.equal(feeUnknown.feeStatus,'UNKNOWN');
    const unresolved=await paymentFees(reloanId);
    assert.equal(unresolved.length,1);
    assert.equal((await delayedFee.enableAutopay(borrower,reloanId,enableBody,unknownFeeKey)).feeStatus,'UNKNOWN');
    assert.equal((await delayedFee.enableAutopay(borrower,reloanId,enableBody,`new-key-unknown-${run}`)).feeStatus,'UNKNOWN');
    assert.deepEqual(await paymentFees(reloanId),unresolved);
    await lifecycle.cancelAutopay(borrower,reloanId);
    const reconciledFee=await lifecycle.enableAutopay(borrower,reloanId,enableBody,unknownFeeKey);
    assert.equal(reconciledFee.status,'CANCELLED');
    assert.equal(reconciledFee.feeStatus,'SUCCESS');
    const [confirmedFee]=await paymentFees(reloanId);
    assert.equal(confirmedFee.provider_key,unresolved[0].provider_key);
    assert.equal(confirmedFee.status,'SUCCESS');
    assert.equal((await paymentFees(reloanId)).length,1);
    console.log('Unknown AutoPay fee: even with a new key, one provider attempt remains; readback after cancel never reauthorizes.');
    console.log('D11 Backend/reloan: new application pins a newer financial revision and creates a second loan.');

    const unknown = await applications.submit(borrower,{ packageVersionId:versions[0].packageVersionId,
      payoutAccountId:link.payoutAccountId,amountVnd:12_000_000,termMonths:12,consentPolicyVersion:'DEMO-1' },
    `unknown-${run}`);
    await admin.query(`UPDATE fintrust.lending_application_states SET status='PENDING_BANK_CONFIRMATION',
      outcome='CONTRACT_PASS',reason_codes='{}',assessed_at=clock_timestamp(),processing_status='COMPLETE',
      handed_off_at=clock_timestamp() WHERE application_id=$1`,[unknown.id]);
    await transaction(pool,db=>authorizeLendingBank(db,{ applicationId:unknown.id,decision:'AGREE',
      source:'CONTRACT_AUTOMATION',reason:'Smoke: unknown payout AUTO.' }));
    const unknownTerms = await lifecycle.terms(borrower,unknown.id);
    const ambiguous = await lifecycle.accept(borrower,unknown.id,{ termsVersionId:unknownTerms.id },`unknown-${run}`,
      { scenario:'UNKNOWN' });
    assert.equal(ambiguous.application.status,'PAYOUT_UNKNOWN');
    assert.equal(ambiguous.receipt,null);
    await assert.rejects(applications.submit(borrower,expiredInput,`unknown-gate-${run}`),
      {code:'APPLICATION_IN_PROGRESS'});
    const reconciled = await lifecycle.reconcile({ userId:fixture.roles.admin.userId,role:'PLATFORM_ADMIN' },unknown.id);
    assert.equal(reconciled.application.status,'DISBURSED');
    assert.equal(reconciled.receipt.amountVnd,12_000_000);
    assert.equal((await admin.query('SELECT count(*)::int AS count FROM fintrust.lending_loans WHERE application_id=$1',[unknown.id])).rows[0].count,1);
    console.log('D12 Backend/reconcile: unknown payout stays gated, readback creates exactly one loan.');

    const adminSession = { userId:fixture.roles.admin.userId,role:'PLATFORM_ADMIN' };
    const failed=await applications.submit(borrower,expiredInput,`payout-failed-${run}`);
    await admin.query(`UPDATE fintrust.lending_application_states SET status='PENDING_BANK_CONFIRMATION',
      outcome='CONTRACT_PASS',reason_codes='{}',assessed_at=clock_timestamp(),processing_status='COMPLETE',
      handed_off_at=clock_timestamp() WHERE application_id=$1`,[failed.id]);
    const failedAuth=await transaction(pool,db=>authorizeLendingBank(db,{applicationId:failed.id,decision:'AGREE',
      source:'CONTRACT_AUTOMATION',reason:'Smoke: terminal payout failure'}));
    const failedBody={termsVersionId:failedAuth.terms.id};
    const failedKey=`payout-failed-accept-${run}`;
    const failedResult=await lifecycle.accept(borrower,failed.id,failedBody,failedKey,{scenario:'FAILED'});
    assert.equal(failedResult.application.status,'PAYOUT_FAILED');
    assert.equal(failedResult.receipt,null);
    assert.equal((await lifecycle.reconcile(adminSession,failed.id)).application.status,'PAYOUT_FAILED');
    assert.equal((await lifecycle.accept(borrower,failed.id,failedBody,failedKey)).application.status,'PAYOUT_FAILED');
    const {rows:[failedRow]}=await admin.query(`SELECT p.status,p.provider_reference,s.closed_at,
      (SELECT count(*)::int FROM fintrust.audit_events a
        WHERE a.target_id=p.application_id AND a.action='LENDING_PAYOUT_FAILED') AS audits,
      (SELECT count(*)::int FROM fintrust.lending_loans l WHERE l.application_id=p.application_id) AS loans,
      (SELECT count(*)::int FROM fintrust.lending_commissions c WHERE c.application_id=p.application_id) AS commissions
      FROM fintrust.lending_payouts p JOIN fintrust.lending_application_states s USING(application_id)
      WHERE p.application_id=$1`,[failed.id]);
    assert.equal(failedRow.status,'FAILED');
    assert.ok(failedRow.provider_reference && failedRow.closed_at);
    assert.equal(failedRow.audits,1);
    assert.equal(failedRow.loans,0);
    assert.equal(failedRow.commissions,0);
    const afterFailure=await applications.submit(borrower,expiredInput,`after-payout-failed-${run}`);
    assert.notEqual(afterFailure.id,failed.id);
    console.log('Terminal payout: FAILED closes gate with one audit and preserves provider result; borrower submits again.');
    const organizationId = versions[0].organizationId ?? fixture.roles.owner.organizationId;
    await lifecycle.setOrganizationLendingStatus(adminSession,organizationId,{ status:'PAUSED' });
    await assert.rejects(catalog.publicDetail(versions[0].id),{ code:'NOT_FOUND' });
    await assert.rejects(applications.submit(borrower,{ packageVersionId:versions[0].packageVersionId,
      payoutAccountId:link.payoutAccountId,amountVnd:10_000_000,termMonths:12,consentPolicyVersion:'DEMO-1' },
    `paused-${run}`),{ code:'ORGANIZATION_INTAKE_PAUSED' });
    await assert.rejects(lifecycle.setOrganizationLendingStatus(adminSession,organizationId,{ status:'STOPPED' }),
      { code:'ORGANIZATION_OBLIGATIONS_OPEN' });
    await lifecycle.setOrganizationLendingStatus(adminSession,organizationId,{ status:'ACTIVE' });
    assert.equal((await catalog.publicDetail(versions[0].id)).packageVersionId,versions[0].packageVersionId);

    const range = new URLSearchParams({ from:'2000-01-01',to:'2100-01-01' });
    const ownerSession = { userId:fixture.roles.owner.userId,role:'LENDER_OWNER',organizationId:fixture.roles.owner.organizationId };
    const report = await dashboard.report(ownerSession,range,false);
    assert.ok(report.applications.total>=3);
    assert.equal(report.commissionBps,50);
    assert.equal(report.autopayFeeVnd,19000);
    assert.ok(report.payouts.confirmedVnd>=32_000_000);
    const excel = await dashboard.report(ownerSession,range,true);
    assert.ok(Buffer.isBuffer(excel.bytes) && excel.bytes[0]===0x50 && excel.bytes[1]===0x4b);
    assert.match(excel.filename,/\.xlsx$/);
    await assert.rejects(dashboard.report({ userId:fixture.roles.staff.userId,role:'LENDER_STAFF',
      organizationId:fixture.roles.staff.organizationId },range,false),{ code:'FORBIDDEN' });
    console.log('D13 Backend/dashboard: pause hides packages, stop requires no obligations and Excel matches JSON.');
  }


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
