import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function smokePhase07({send,sqlAdmin,adminContext,lender,outsider}) {
  async function call(method,path,context={},body,status=200,key=randomUUID()) {
    const res = await send(method,path,{...context,body,requestKey:key});
    assert.equal(res.status,status,`${method} ${path}: ${res.json.error?.code ?? 'ok'}`);
    return status < 400 ? res.json.data : res.json.error.code;
  }
  const credentials = {email:`payout-${randomUUID().slice(0,12)}@gmail.com`,password:'FinTrustDemo!190381'};
  await call('POST','/auth/register',{}, {kind:'BORROWER',credentials,displayName:'Payout Test'},201);
  const login = await call('POST','/auth/login',{},credentials);
  const borrower = {token:login.token};
  const root = '/borrower';
  const profile = await call('PUT',root+'/profile',borrower,{
    fullName:'Payout Test', dateOfBirth:'1996-03-07', phone:'0912345678', occupationSummary:'Kiểm thử'
  });
  const identity = await call('POST',root+'/identity/sessions',borrower,{profileVersion:profile.profileVersion});
  const identityPath = root+'/identity/sessions/'+identity.id;
  for (const side of ['front','back']) await call('PUT',identityPath+'/captures/'+side,borrower,{captured:true});
  await call('POST',identityPath+'/complete',borrower,{confirmed:true});
  const bankSession = await call('POST',root+'/bank-link/sessions',borrower,{bankCode:'BIDV',accountNumber:'0000000001'});
  await call('POST',root+'/bank-link/sessions/'+bankSession.id+'/confirm',borrower,{
    accepted:true,consentPolicyVersion:'FINTRUST-BANK-DEMO-1'
  });
  assert.equal((await call('POST',root+'/score/calculate',borrower)).score,84);
  const linked = await call('GET',root+'/onboarding',borrower);
  const account = linked.accounts.find(item=>item.primary).id;
  const organizations = await call('GET','/public/packages');
  const pkg = organizations.find(item=>item.organizationName.includes('Hải Đăng'));
  assert.ok(pkg,'published Hải Đăng package');
  assert.equal((await call('GET',root+'/disbursement-summary',borrower)).totalDisbursedVnd,0);
  async function bankReview(amountVnd,decision) {
    const app = await call('POST',root+'/applications',borrower,{
      packageVersionId:pkg.packageVersionId,payoutAccountId:account,amountVnd,termMonths:12,consentPolicyVersion:'DEMO-1'
    },201);
    const admin = `/admin/applications/${app.id}`;
    const bank = `/lender/applications/${app.id}`;
    const appPath = root+`/applications/${app.id}`;
    assert.ok((await call('GET','/admin/review-queue',adminContext)).some(a=>a.id===app.id));
    assert.ok((await call('GET','/inbox',lender)).some(a=>a.applicationId===app.id));
    const report = await call('GET',admin+'/report',adminContext);
    await call('PUT',`${admin}/report/versions/${report.pdfVersionId}/viewed`,adminContext);
    const input = {decision,reason:'Smoke review',reportVersionId:report.pdfVersionId};
    await call('POST',bank+'/decision',lender,input,409);
    await call('POST',admin+'/decision',adminContext,{...input,decision:'APPROVE'});
    await call('POST',bank+'/decision',outsider,input,404);
    assert.equal(await call('POST',bank+'/decision',lender,input,409),'REPORT_VIEW_REQUIRED');
    await call('PUT',`${bank}/report/versions/${report.pdfVersionId}/viewed`,lender);
    const result = await call('POST',bank+'/decision',lender,input);
    assert.equal(result.status,decision === 'AGREE' ? 'AWAITING_TERMS_ACCEPTANCE' : 'BANK_DECLINED');
    return {app,bank,appPath};
  }
  const {app,bank,appPath} = await bankReview(20000000,'AGREE');
  const terms = await call('GET',appPath+'/terms',borrower);
  assert.equal(terms.amountVnd,20000000);
  const accept = body=>call('POST',appPath+'/terms/accept',borrower,body);
  const canonical = {termsVersionId:terms.id};
  const results = await Promise.all([accept(canonical),accept(canonical)]);
  assert.deepEqual(results[0],results[1]);
  const receipt = results[0].receipt;
  assert.equal(receipt.applicationId,app.id);
  assert.equal(receipt.payoutAccountId,account);
  assert.equal(results[0].application.status,'DISBURSED');
  assert.deepEqual(await call('GET',bank+'/receipt',lender),receipt);
  assert.equal((await call('GET',root+'/disbursement-summary',borrower)).totalDisbursedVnd,20000000);
  await call('POST','/auth/logout',borrower);
  await call('GET',appPath,borrower,undefined,401);
  const again = await call('POST','/auth/login',{},credentials);
  borrower.token = again.token;
  assert.deepEqual((await call('GET',appPath,borrower)).receipt,receipt);

  const refused = await bankReview(21000000,'DECLINE');
  assert.equal((await call('GET',refused.appPath,borrower)).application.status,'BANK_DECLINED');
  await call('GET',refused.appPath+'/terms',borrower,undefined,404);
  const expired = await bankReview(22000000,'AGREE');
  const expiring = await call('GET',expired.appPath+'/terms',borrower);
  sqlAdmin(`UPDATE fintrust.terms_versions SET offered_at=now()-interval '2 days',expires_at=now()-interval '1 day'
    WHERE id='${expiring.id}'`);
  await call('POST',expired.appPath+'/terms/accept',borrower,{termsVersionId:expiring.id},409);
  assert.equal((await call('GET',expired.appPath,borrower)).application.status,'TERMS_EXPIRED');
  assert.equal((await call('GET',root+'/disbursement-summary',borrower)).totalDisbursedVnd,20000000);
  console.log('PASS Phase 07 · new signup to payout, bank PDF gate and tenant, concurrent retry, receipt, decline and expiry');
}
