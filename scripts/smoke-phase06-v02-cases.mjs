import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

export async function smokePhase06({send,download,sqlAdmin,loginFixture,loginSecondAdmin,adminContext,otherTenant,noShareBorrower}) {
  const borrower = await loginFixture('user-borrower-1');
  const otherBorrower = await loginFixture('user-borrower-2');
  const owner = await loginFixture('user-hd-owner');
  const manager = await loginFixture('user-hd-manager');
  const staff = await loginFixture('user-hd-staff');
  const secondAdmin = await loginSecondAdmin();
  const root = '/borrower/applications';
  async function call(method,path,context={},status=200,code) {
    const result = await send(method,path,context);
    assert.equal(result.status,status,`${method} ${path}: ${result.json.error?.code || 'ok'}`);
    if (code) assert.equal(result.json.error?.code,code);
    return result.json.data;
  }
  const post=(path,context,requestKey,body,status,code)=>call('POST',path,{...context,requestKey,body},status,code);
  const put=(path,context,body,status,code)=>call('PUT',path,{...context,body},status,code);
  const get=(path,context,status,code)=>call('GET',path,context,status,code);
  const seed = sqlAdmin(`SELECT a.id,a.package_version_id,a.payout_account_id,a.organization_id
    FROM fintrust.applications a WHERE a.submitted_at IS NOT NULL LIMIT 1`).trim().split('|');
  const [legacy,packageVersionId,payoutAccountId,organizationId] = seed;
  const draft = sqlAdmin("SELECT id FROM fintrust.package_versions WHERE status='DRAFT' LIMIT 1").trim();
  const foreignAccount = sqlAdmin("SELECT id FROM fintrust.bank_accounts WHERE account_mask='****0002'").trim();
  const staffMember = (await get('/lender/members',owner)).find(m=>m.role==='LENDER_STAFF');
  const managerMember = (await get('/lender/members',owner)).find(m=>m.role==='LENDER_MANAGER');
  const body = {packageVersionId,amountVnd:12000000,termMonths:12,payoutAccountId};

  const packageWizard = '/lender/package-wizard-drafts/new';
  const applicationWizard = '/borrower/application-wizard-drafts/' + packageVersionId;
  const revision = Date.now();
  const requestId = randomUUID();
  const loanDraft = { revision, data: { step: 5, requestId, profile: { loanPurpose: 'Test draft' } } };
  const packageDraft = { revision, data: { step: 2, name: 'G' } };
  assert.deepEqual(await put(packageWizard,owner,packageDraft),packageDraft);
  assert.deepEqual(await get(packageWizard,owner),packageDraft);
  assert.equal(await get(packageWizard,manager),null);
  await get(packageWizard,staff,403,'FORBIDDEN');
  assert.deepEqual(await put(applicationWizard,borrower,loanDraft),loanDraft);
  assert.deepEqual(await get(applicationWizard,borrower),loanDraft);
  assert.equal(await get(applicationWizard,otherBorrower),null);
  await get(applicationWizard,owner,403,'FORBIDDEN');
  assert.deepEqual(await put(applicationWizard,borrower,{revision:revision-1,data:{step:2,requestId}}),loanDraft);
  assert.deepEqual(await put(packageWizard,owner,{revision:revision+1,data:null}),{revision:revision+1,data:null});
  assert.deepEqual(await put(packageWizard,owner,packageDraft),{revision:revision+1,data:null});

  await post(root,owner,'wrong-role',body,403,'FORBIDDEN');
  await post(root,borrower,'draft-version',{...body,packageVersionId:draft},422,'PRECONDITION_FAILED');
  await post(root,borrower,'out-of-bounds',{...body,amountVnd:10},422,'PRECONDITION_FAILED');
  await post(root,borrower,'foreign-account',{...body,payoutAccountId:foreignAccount},404,'NOT_FOUND');
  await post(root,borrower,'unknown-version',{...body,packageVersionId:randomUUID()},404,'NOT_FOUND');
  const mockAccount = (await get('/borrower/onboarding',noShareBorrower)).accounts[0].id;
  await post(root,noShareBorrower,'missing-consent-new-borrower',{...body,payoutAccountId:mockAccount},422,'PRECONDITION_FAILED');
  const share = sqlAdmin(`SELECT id FROM fintrust.consents WHERE purpose='LENDER_SHARE'
    AND borrower_id='${borrower.userId}' AND recipient_org_id='${organizationId}'`).trim();
  sqlAdmin(`UPDATE fintrust.consents SET revoked_at=now() WHERE id='${share}'`);
  await post(root,borrower,'missing-share',body,422,'PRECONDITION_FAILED');
  sqlAdmin(`UPDATE fintrust.consents SET revoked_at=NULL WHERE id='${share}'`);
  assert.equal(sqlAdmin('SELECT count(*) FROM fintrust.applications WHERE submitted_at IS NOT NULL').trim(),'1');

  const [submitted,replayed] = await Promise.all([
    post(root,borrower,requestId,body,201),
    post(root,borrower,requestId,body,201)
  ]);
  assert.deepEqual(submitted,replayed);
  assert.equal(submitted.status,'WAITING_FINTRUST_ADMIN');
  assert.equal(submitted.packageVersionId,packageVersionId);
  assert.equal(submitted.organizationId,organizationId);
  assert.deepEqual(submitted.ftsFloorAssessment,{score:82,minFts:null,outcome:'NO_FLOOR'});
  assert.deepEqual(await get(applicationWizard,borrower),{revision,data:null});
  const lateDraft = await put(applicationWizard,borrower,{...loanDraft,revision:revision+2});
  assert.equal(lateDraft.data,null);
  await post(root,borrower,requestId,{...body,termMonths:13},409,'IDEMPOTENCY_CONFLICT');
  await post(root,borrower,'submit-a-duplicate',body,409,'CONFLICT');
  const id = submitted.id;
  const borrowerPath = `${root}/${id}`;
  const lenderPath = `/lender/applications/${id}`;
  const adminPath = `/admin/applications/${id}`;
  assert.equal((await get(borrowerPath,borrower)).application.id,id);
  assert.ok((await get(root,borrower)).some(app=>app.id===id));
  assert.ok((await get('/lender/applications',owner)).some(app=>app.id===id));
  assert.ok((await get('/admin/review-queue',adminContext)).some(app=>app.id===id));
  await get(borrowerPath,otherBorrower,404,'NOT_FOUND');
  await get(lenderPath,otherTenant,404,'NOT_FOUND');
  await get(lenderPath+'/report',otherTenant,404,'NOT_FOUND');
  await get(lenderPath,staff,404,'NOT_FOUND');
  await get(`/admin/applications/${legacy}/report`,secondAdmin,404,'NOT_FOUND');
  const limited = await get(`/admin/applications/${legacy}`,secondAdmin);
  assert.equal(limited.id,legacy);
  assert.equal(limited.amountVnd,undefined);
  assert.equal(limited.ftsFloorAssessment,undefined);
  assert.ok(Array.isArray(limited.audit));
  const legacyReport = await get(`/admin/applications/${legacy}/report`,adminContext);
  assert.equal(legacyReport.pdfVersion,1);

  const ar = await get(adminPath+'/report',adminContext);
  const lr = await get(lenderPath+'/report',owner);
  assert.equal(ar.id,lr.id);
  assert.equal(ar.pdfVersionId,lr.pdfVersionId);
  assert.equal(ar.viewedAt,null);
  assert.equal(ar.score,82);
  const adminInbox = (await get('/inbox',adminContext)).find(n=>n.applicationId===id);
  const lenderInbox = (await get('/inbox',owner)).find(n=>n.applicationId===id);
  assert.equal(adminInbox.reportId,ar.id);
  assert.equal(lenderInbox.reportId,ar.id);
  assert.ok(!(await get('/inbox',otherTenant)).some(n=>n.applicationId===id));
  await put(`/inbox/${adminInbox.id}/read`,owner,undefined,404,'NOT_FOUND');
  assert.ok((await put(`/inbox/${adminInbox.id}/read`,adminContext)).readAt);
  assert.equal((await get(adminPath+'/report',adminContext)).viewedAt,null);

  const aPdf = await download(ar.pdfPath,adminContext);
  const lPdf = await download(lr.pdfPath+'?download=true',owner);
  assert.equal(aPdf.status,200);
  assert.equal(lPdf.status,200);
  assert.equal(aPdf.contentType,'application/pdf');
  assert.match(aPdf.disposition,/^inline/);
  assert.match(lPdf.disposition,/^attachment/);
  assert.equal(aPdf.etag,lPdf.etag);
  assert.deepEqual(aPdf.bytes,lPdf.bytes);
  assert.ok(aPdf.bytes.toString().includes(id) && aPdf.bytes.toString().startsWith('%PDF-1.4'));
  if (process.env.FINTRUST_SMOKE_PDF) await writeFile(process.env.FINTRUST_SMOKE_PDF,aPdf.bytes,{mode:0o600});
  assert.equal((await download(lr.pdfPath,otherTenant)).status,404);
  assert.equal((await download(lr.pdfPath,staff)).status,404);
  assert.equal((await download(ar.pdfPath,borrower)).status,403);
  const confirm = (report, context, status, code) => put(report.pdfPath.replace(/^\/api\/v2/,'').replace(/\/pdf$/,'/viewed'),context,undefined,status,code);
  await confirm(lr,otherTenant,404,'NOT_FOUND');
  await confirm(lr,staff,404,'NOT_FOUND');
  await put(lenderPath+'/assignment',owner,{memberId:managerMember.id},422,'PRECONDITION_FAILED');
  await put(lenderPath+'/assignment',otherTenant,{memberId:staffMember.id},404,'NOT_FOUND');
  assert.equal((await put(lenderPath+'/assignment',manager,{memberId:staffMember.id})).assignedMemberId,staffMember.id);
  const staffDetail = await get(lenderPath,staff);
  assert.equal(staffDetail.ftsFloorAssessment,null);
  assert.equal(staffDetail.lenderChecks,undefined);
  assert.equal(staffDetail.borrowerName,undefined);
  assert.equal((await get('/lender/applications',staff)).find(app=>app.id===id).ftsFloorAssessment,null);
  const sr = await get(lenderPath+'/report',staff);
  assert.equal(sr.score,null);
  assert.equal(sr.components,null);
  assert.deepEqual((await download(sr.pdfPath,staff)).bytes,aPdf.bytes);
  await confirm(sr,staff);
  const staffNotice = (await get('/inbox',staff)).find(n=>n.applicationId===id);
  assert.ok(staffNotice);
  await put(lenderPath+'/assignment',owner,{memberId:null});
  await get(lenderPath+'/report',staff,404,'NOT_FOUND');
  assert.equal((await download(sr.pdfPath,staff)).status,404);
  await confirm(sr,staff,404,'NOT_FOUND');
  await put(`/inbox/${staffNotice.id}/read`,staff,undefined,404,'NOT_FOUND');
  assert.ok(!(await get('/inbox',staff)).some(n=>n.applicationId===id));

  const decisionBody = (report,decision='APPROVE')=>({decision,reason:'Manual smoke decision',reportVersionId:report.pdfVersionId});
  const decide=(context,key,report,status,code,decision)=>post(adminPath+'/decision',context,key,decisionBody(report,decision),status,code);
  await confirm(lr,owner);
  await decide(adminContext,'no-admin-view',ar,409,'REPORT_VIEW_REQUIRED');
  const ownView = await confirm(ar,adminContext);
  assert.deepEqual(await confirm(ar,adminContext),ownView);
  await decide(secondAdmin,'different-actor',ar,409,'REPORT_VIEW_REQUIRED');
  const version2 = await post(adminPath+'/report/versions',adminContext,'pdf-v2',undefined,201);
  assert.equal(version2.pdfVersion,2);
  assert.equal(version2.viewedAt,null);
  assert.notEqual(version2.pdfVersionId,ar.pdfVersionId);
  const latestBankReport = await get(lenderPath+'/report',owner);
  assert.equal(latestBankReport.pdfVersionId,version2.pdfVersionId);
  assert.equal(latestBankReport.viewedAt,null);
  const ownerView = await confirm(latestBankReport,owner);
  assert.ok(ownerView.viewedAt);
  assert.equal((await get(lenderPath+'/report',manager)).viewedAt,null);
  assert.deepEqual((await download(ar.pdfPath,adminContext)).bytes,aPdf.bytes);
  assert.notDeepEqual((await download(version2.pdfPath,adminContext)).bytes,aPdf.bytes);
  await confirm(ar,adminContext,409,'REPORT_VERSION_STALE');
  await decide(adminContext,'old-version',ar,409,'REPORT_VERSION_STALE');
  await decide(adminContext,'fresh-not-read',version2,409,'REPORT_VIEW_REQUIRED');
  await confirm(version2,adminContext);
  const approved = await decide(adminContext,'approve',version2,200);
  assert.equal(approved.status,'PENDING_BANK_CONFIRMATION');
  assert.deepEqual(await decide(adminContext,'approve',version2,200),approved);
  assert.equal((await get(borrowerPath,borrower)).application.status,'PENDING_BANK_CONFIRMATION');
  await post(adminPath+'/report/versions',adminContext,'too-late',undefined,409,'INVALID_STATE');

  const declineInput = {...body,amountVnd:13000000};
  const candidates = await Promise.all(['submit-b','submit-b-other-key'].map(requestKey=>
    send('POST',root,{...borrower,requestKey,body:declineInput})));
  assert.deepEqual(candidates.map(item=>item.status).sort(),[201,409]);
  assert.equal(candidates.find(item=>item.status===409).json.error.code,'CONFLICT');
  const declined = candidates.find(item=>item.status===201).json.data;
  const declineRoot = `/admin/applications/${declined.id}`;
  const declineReport = await get(declineRoot+'/report',secondAdmin);
  await post(declineRoot+'/decision',secondAdmin,'decline-no-view',decisionBody(declineReport,'DECLINE'),409,'REPORT_VIEW_REQUIRED');
  await confirm(declineReport,secondAdmin);
  await post(declineRoot+'/decision',secondAdmin,'decline',decisionBody(declineReport,'DECLINE'),200);
  const outcome = await get(root+'/'+declined.id,borrower);
  assert.equal(outcome.application.status,'FINTRUST_DECLINED');
  assert.equal(outcome.application.publicReason,'FinTrust từ chối hồ sơ mô phỏng.');
  const borrowerInbox = await get('/inbox',borrower);
  assert.ok(borrowerInbox.some(n=>n.applicationId===id && n.event==='FINTRUST_APPROVED'));
  assert.ok(borrowerInbox.some(n=>n.applicationId===declined.id && n.event==='FINTRUST_DECLINED'));

  const evidence = sqlAdmin(`
    SELECT (SELECT count(*) FROM fintrust.applications WHERE id IN ('${id}','${declined.id}') AND package_version_id='${packageVersionId}')||'|'||
      (SELECT count(*) FROM fintrust.assessment_reports WHERE application_id IN ('${id}','${declined.id}'))||'|'||
      (SELECT count(*) FROM fintrust.report_pdf_versions WHERE application_id IN ('${id}','${declined.id}'))||'|'||
      (SELECT count(*) FROM fintrust.audit_events WHERE target_id IN ('${id}','${declined.id}') AND action IN ('FINTRUST_APPROVED','FINTRUST_DECLINED'))||'|'||
      (SELECT count(*) FROM fintrust.admin_decisions d JOIN fintrust.report_pdf_views v ON v.pdf_version_id=d.pdf_version_id
        AND v.actor_id=d.actor_id AND v.scope='FINTRUST_ADMIN'
        WHERE d.application_id IN ('${id}','${declined.id}'))
  `).trim();
  assert.equal(evidence,'2|2|3|2|2');
  console.log(`PASS Phase 06 · pin and dedupe, borrower/tenant/staff/scope isolation, same PDF, actor-specific view, stale version, approve/decline · ${evidence} applications:reports:versions:audits:decisionsWithViews · ${id}`);
}
