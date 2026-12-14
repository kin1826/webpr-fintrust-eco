import { PDFDocument } from 'pdf-lib';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { Pool } from 'pg';
import { inflateRawSync } from 'node:zlib';
import { createAuthService, SupabaseAuthClient } from '../src/auth-v02.mjs';

const api=process.env.FINTRUST_LENDING_SMOKE_API ?? 'http://127.0.0.1:4519/api/v2';
const dbUrl=new URL(process.env.FINTRUST_LENDING_SMOKE_DB);
const authUrl=new URL(process.env.FINTRUST_LENDING_SMOKE_AUTH);
assert.ok(['127.0.0.1','localhost'].includes(dbUrl.hostname));
assert.equal(authUrl.hostname,'127.0.0.1');
assert.equal(new URL(api).hostname,'127.0.0.1');
const samples={};
const db=new Pool({connectionString:dbUrl.href});
const fixtureAuth = createAuthService({ db, auth: new SupabaseAuthClient({
  url: authUrl.origin, publishableKey: process.env.FINTRUST_LENDING_SMOKE_AUTH_KEY,
}) });
const fixture=JSON.parse(await readFile(new URL('../../../packages/contracts/v0.2/lending-demo.fixture.json',import.meta.url)));

async function call(path,{method='GET',token,body,key,status=200,code}={}) {
  const response=await fetch(api+path,{method,signal:AbortSignal.timeout(15000),
    headers:{...(token?{Authorization:'Bearer '+token}:{}),...(key?{'Idempotency-Key':key}:{}),
      ...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  if (response.headers.get('content-type')==='application/pdf') {
    assert.equal(response.status,status,path);
    return Buffer.from(await response.arrayBuffer());
  }
  if (response.headers.get('content-type')?.includes('spreadsheetml')) {
    assert.equal(response.status,status,path);
    return { bytes:Buffer.from(await response.arrayBuffer()), headers:Object.fromEntries(response.headers) };
  }
  const json=await response.json();
  assert.equal(response.status,status,`${method} ${path}: ${JSON.stringify(json)}`);
  if (code) assert.equal(json.error.code,code);
  return json.data;
}
const post=(path,token,body,options={})=>call(path,{method:'POST',token,key:randomUUID(),body,...options});
const credential=()=>({email:`lending-run-${randomUUID()}@gmail.com`,password:randomUUID()});
async function register(kind, displayName) {
  const credentials=credential();
  // Provision existing lender identities only in the isolated smoke database.
  const profile = kind === 'LENDER'
    ? await fixtureAuth.register({kind,displayName,credentials,organizationName:displayName,organizationKind:'BANK'})
    : await post('/auth/register',null,{kind,displayName,credentials},{status:201});
  return {credentials,...profile};
}
const login=async credentials=>(await post('/auth/login',null,credentials)).token;
async function adminLogin() {
  const credentials=credential();
  const response=await fetch(new URL('/auth/v1/signup',authUrl),{method:'POST',headers:{'Content-Type':'application/json',
    apikey:process.env.FINTRUST_LENDING_SMOKE_AUTH_KEY},
    body:JSON.stringify(credentials)});
  assert.ok(response.ok);
  const {user}=await response.json();
  await db.query(`INSERT INTO fintrust.users(auth_subject,email,display_name,kind)
    VALUES($1,$2,'Lending demo Admin','PLATFORM_ADMIN')`,[user.id,credentials.email]);
  return {token:await login(credentials),credentials};
}
let sampleSequence = 0;
async function borrower(sourceAccountNumber) {
  // Keep the scenario while giving each independently registered borrower its own bank account.
  const accountNumber=String(9100000000 + ++sampleSequence);
  const sample=await db.query(`INSERT INTO fintrust.demo_bank_accounts(ref,bank_code,account_number,scenario_code,dataset_version,label)
    SELECT 'LENDING-SMOKE-' || $1,bank_code,$1,scenario_code,dataset_version,label
    FROM fintrust.demo_bank_accounts WHERE bank_code='BIDV' AND account_number=$2`,[accountNumber,sourceAccountNumber]);
  assert.equal(sample.rowCount,1);
  const user=await register('BORROWER','Borrower QA');
  const token=await login(user.credentials);
  const {profileVersion}=await call('/borrower/profile',{method:'PUT',token,body:{
    fullName:'Borrower QA',dateOfBirth:'1994-07-15',phone:'0912345678',occupationSummary:'Kiểm thử'}});
  const session=await post('/borrower/identity/sessions',token,{profileVersion});
  const identity='/borrower/identity/sessions/'+session.id;
  for(const side of ['front','back']) await call(identity+'/captures/'+side,{method:'PUT',token,body:{captured:true}});
  await post(identity+'/complete',token,{confirmed:true});
  const b=await post('/borrower/bank-link/sessions',token,{bankCode:'BIDV',accountNumber});
  const link=await post('/borrower/bank-link/sessions/'+b.id+'/confirm',token,
    {accepted:true,consentPolicyVersion:'FINTRUST-BANK-DEMO-2'});
  const score=await post('/borrower/score/calculate',token);
  return {token,link,score,userId:user.userId,credentials:user.credentials,accountNumber};
}
async function until(get,match,label) {
  for(let i=0;i<250;i+=1) {
    const value=await get();
    if(match(value)) return value;
    await delay(100);
  }
  assert.fail('Timed out: '+label);
}

try {
  const health=await call('/health');
  const engine=health.lendingDemo.profiles[0];
  const lender=await register('LENDER','Lending QA lender');
  await db.query("UPDATE fintrust.organizations SET status='ACTIVE' WHERE id=$1 AND status='DRAFT'",[lender.organization.id]);
  const owner=await login(lender.credentials);
  const adminUser=await adminLogin();
  const admin=adminUser.token;
  async function addMember(role) {
    const user=await register('LENDER','Lending QA '+role);
    const {rows:[member]}=await db.query(`INSERT INTO fintrust.members(organization_id,user_id,role)
      VALUES($1,$2,$3) RETURNING id`,[lender.organization.id,user.userId,role]);
    await db.query('DELETE FROM fintrust.members WHERE organization_id=$1 AND user_id=$2',
      [user.organization.id,user.userId]);
    return {token:await login(user.credentials),memberId:member.id,userId:user.userId,credentials:user.credentials};
  }
  const manager=await addMember('LENDER_MANAGER');
  const staff=await addMember('LENDER_STAFF');
  const outsider=await register('LENDER','Lending QA other tenant');
  await db.query("UPDATE fintrust.organizations SET status='ACTIVE' WHERE id=$1",[outsider.organization.id]);
  const other=await login(outsider.credentials);
  async function offer(label,minCashFlow,mode='MANUAL') {
    const draftBody={...fixture.wizard.draftInput,name:'QA '+label,disbursementMode:mode,
      rules:{...fixture.wizard.draftInput.rules,minCashFlow:null,
        maxMonthlyObligationVnd:minCashFlow===81?3_500_000:5_000_000,
        exceptionLimits:{FTS_FLOOR:55,PROJECTED_OBLIGATION:5_000_000}}};
    const created=await post('/lender/package-versions',owner,draftBody);
    const edited=await call('/lender/package-versions/'+created.packageVersionId,{
      method:'PATCH',token:owner,key:randomUUID(),body:{...draftBody,name:'QA reviewed '+label}
    });
    const path='/lender/package-versions/'+edited.packageVersionId;
    const pending=await post(path+'/publish',owner,{...fixture.wizard.publishInput,automaticDelegationAccepted:mode==='AUTO'});
    assert.equal(pending.status,'PENDING_POLICY_SYNC');
    const policy=await until(()=>call(path+'/policy',{token:owner}),p=>p.syncStatus==='SYNCED','policy sync');
    assert.equal(policy.confirmedBy,lender.userId);
    assert.equal(policy.automaticDelegationAccepted,mode==='AUTO');
    const published=await call('/public/packages/'+created.id);
    assert.equal(published.packageVersionId,edited.packageVersionId);
    await call(path,{method:'PATCH',token:owner,key:randomUUID(),body:draftBody,status:409});
    return published;
  }
  const passOffer=await offer('TH1',80);
  const failOffer=await offer('TH2',81);
  const comparison=await post('/public/packages/compare',null,{packageIds:[failOffer.id,passOffer.id]});
  assert.deepEqual(comparison.packages.map(item=>item.id),[failOffer.id,passOffer.id]);
  const ollamaEnabled=process.env.FINTRUST_OLLAMA_ENABLED==='1';
  assert.ok((ollamaEnabled ? ['AI_PROVIDER','RULE_BASED'] : ['RULE_BASED']).includes(comparison.source));
  await post('/public/packages/compare',null,{packageIds:[failOffer.id,failOffer.id]},{status:400,code:'VALIDATION'});
  await post('/public/packages/compare',null,{packageIds:[failOffer.id,randomUUID()]},{status:404,code:'NOT_FOUND'});
  const pass=await borrower('0000000001');
  const fail=await borrower('0000000001');
  const low=await borrower('0000000003');
  assert.equal(pass.score.score,92);
  assert.equal(fail.score.score,92);
  assert.equal(low.score.score,60);
  const passPrecheck=await call(`/borrower/application-eligibility?packageVersionId=${passOffer.packageVersionId}`,{token:pass.token});
  assert.equal(passPrecheck.canSubmit,true);
  assert.deepEqual(passPrecheck.floor,{score:92,minFts:84,meetsFloor:true});
  const lowPrecheck=await call(`/borrower/application-eligibility?packageVersionId=${passOffer.packageVersionId}`,{token:low.token});
  assert.equal(lowPrecheck.canSubmit,true);
  assert.deepEqual(lowPrecheck.floor,{score:60,minFts:84,meetsFloor:false});
  const applicationInput=(borrower,offer,amountVnd=10_000_000)=>({
    packageVersionId:offer.packageVersionId,amountVnd,termMonths:12,payoutAccountId:borrower.link.payoutAccountId,
    consentPolicyVersion:'DEMO-1'
  });
  const submit=(borrower,offer,key=randomUUID(),opts={})=>post('/borrower/applications',borrower.token,
    applicationInput(borrower,offer),{key,status:201,...opts});
  const key=randomUUID();
  const [concurrent,duplicate]=await Promise.allSettled([submit(pass,passOffer,key),submit(pass,failOffer)]);
  const winner=concurrent.status==='fulfilled'?concurrent.value:duplicate.value;
  assert.ok(winner);
  assert.equal([concurrent,duplicate].filter(v=>v.status==='fulfilled').length,1);
  await submit(pass,failOffer,randomUUID(),{status:409,code:'APPLICATION_IN_PROGRESS'});
  let th1=concurrent.status==='fulfilled'?winner:null;
  let th1Borrower=pass;
  if (!th1) {
    th1Borrower=await borrower('0000000001');
    th1=await submit(th1Borrower,passOffer,key);
  }
  assert.deepEqual(await submit(th1Borrower,passOffer,key),th1);
  await call('/borrower/applications',{method:'POST',token:th1Borrower.token,key,
    body:applicationInput(th1Borrower,failOffer),status:409,code:'IDEMPOTENCY_CONFLICT'});
  const streamAbort = new AbortController();
  const stream = await fetch(api+'/admin/demo-preview/events?scope=applications',{
    headers:{Authorization:'Bearer '+admin},signal:AbortSignal.any([streamAbort.signal,AbortSignal.timeout(5000)])
  });
  const reader = stream.body.getReader();
  const th2=await submit(fail,failOffer);
  const submittedAt = Date.now();
  try {
    let frames = '';
    let event;
    do {
      const chunk = await reader.read();
      assert.ok(!chunk.done,'Scoped application stream ended before delivering the submit invalidation');
      frames += Buffer.from(chunk.value).toString('utf8');
      event = frames.split('\n\n').slice(0,-1).find(frame=>frame.includes(th2.id));
    } while (!event);
    assert.ok(event.includes('event: invalidate'));
    const payload = JSON.parse(event.split('\n').find(line=>line.startsWith('data: ')).slice(6));
    assert.deepEqual(Object.keys(payload).sort(),['applicationId','id']);
    assert.equal(payload.applicationId,th2.id);
    console.log(JSON.stringify({remakeScopedSseMs:Date.now()-submittedAt}));
  } finally {
    streamAbort.abort();
  }
  const initialFeed=await call('/admin/applications?q='+th2.id,{token:admin});
  assert.equal(initialFeed.summary.total,1);
  assert.equal(initialFeed.items[0].id,th2.id);
  assert.ok(['PENDING','FAIL'].includes(initialFeed.items[0].contract.status));
  const initialDetail=await call('/admin/applications/'+th2.id,{token:admin});
  assert.equal(initialDetail.application.id,th2.id);
  assert.ok(['PENDING','READY'].includes(initialDetail.assessment.reportStatus));
  assert.ok(!initialDetail.loan && !initialDetail.commission);
  const unscoped = (await adminLogin()).token;
  assert.equal((await call('/admin/applications?q='+th2.id,{token:unscoped})).summary.total,0);
  const auditOnly=await call('/admin/applications/'+th2.id,{token:unscoped});
  assert.ok(auditOnly.audit && !auditOnly.assessment);
  await call('/admin/applications',{token:owner,status:403,code:'FORBIDDEN'});
  await call('/admin/applications?status=bad',{token:admin,status:422,code:'VALIDATION'});

  const loanProfile={fields:{borrower_name:'Nguyễn Minh Ánh',borrower_confirmed:true,
    monthly_income:'11000000',loan_purpose:'Mua thiết bị học tập'}};
  const profileBody={...applicationInput(low,passOffer),loanProfile};
  const profileKey=randomUUID();
  await post('/borrower/applications',low.token,{...profileBody,loanProfile:{fields:{borrower_confirmed:'true'}}},
    {status:422,code:'VALIDATION'});
  await post('/borrower/applications',low.token,{...profileBody,loanProfile:{fields:{borrower_confirmed:true,loan_amount_vnd:'1'}}},
    {status:422,code:'VALIDATION'});
  const th3=await post('/borrower/applications',low.token,profileBody,{key:profileKey,status:201});
  assert.deepEqual(await post('/borrower/applications',low.token,profileBody,{key:profileKey,status:201}),th3);
  await post('/borrower/applications',low.token,{...profileBody,loanProfile:{fields:{...loanProfile.fields,monthly_income:'10'}}},
    {key:profileKey,status:409,code:'IDEMPOTENCY_CONFLICT'});
  const profilePath=(role,id)=>`/${role}/applications/${id}/loan-application/pdf`;
  const profilePdf=await call(profilePath('borrower',th3.id),{token:low.token});
  const rendered=await PDFDocument.load(profilePdf);
  assert.equal(rendered.getPageCount(),3);
  const form=rendered.getForm();
  assert.equal(form.getTextField('borrower_name').getText(),'Nguyễn Minh Ánh');
  assert.equal(form.getTextField('form_number_p3').getText(),th3.id);
  assert.equal(form.getTextField('loan_amount_vnd').getText(),'10000000');
  await call(profilePath('borrower',th3.id),{token:fail.token,status:404,code:'NOT_FOUND'});
  await call(profilePath('borrower',th1.id),{token:th1Borrower.token,status:404,code:'NOT_FOUND'});
  await call(profilePath('admin',th3.id),{token:admin});
  await call(profilePath('lender',th3.id),{token:owner,status:404,code:'NOT_FOUND'});
  if (process.env.FINTRUST_OL_PDF_OUTPUT) await writeFile(process.env.FINTRUST_OL_PDF_OUTPUT,profilePdf);

  const th2Approve=await submit(await borrower('0000000001'),failOffer);
  const th3Decline=await submit(await borrower('0000000003'),passOffer);
  const filteredFeed='/admin/applications?organizationId='+lender.organization.id+'&sort=oldest&limit=2';
  const expectedSubmittedCount = concurrent.status === 'fulfilled' ? 5 : 6;
  const firstPage=await call(filteredFeed,{token:admin});
  const secondPage=await call(filteredFeed+'&cursor='+firstPage.nextCursor,{token:admin});
  assert.equal(firstPage.summary.total,expectedSubmittedCount);
  assert.equal(secondPage.summary.total,expectedSubmittedCount);
  assert.equal(new Set([...firstPage.items,...secondPage.items].map(item=>item.id)).size,4);
  const manualFeed=await call(filteredFeed+'&mode=MANUAL',{token:admin});
  assert.equal(manualFeed.summary.total,expectedSubmittedCount);
  assert.equal((await call(filteredFeed+'&mode=AUTO',{token:admin})).summary.total,0);

  const inboxFor=async (token,id)=>(await call('/inbox',{token})).filter(item=>item.applicationId===id);
  for (const token of [owner,manager.token]) {
    const inbox=await inboxFor(token,th1.id);
    const intake=inbox.filter(item=>item.event==='APPLICATION_ANALYZING');
    assert.equal(intake.length,1);
    assert.deepEqual(Object.keys(intake[0]).sort(),['applicationId','createdAt','event','id','readAt','reportId','status']);
    assert.equal(intake[0].status,'ANALYZING');
    assert.equal(intake[0].reportId,null);
  }
  for (const token of [staff.token,other,admin,th1Borrower.token]) {
    assert.ok(!(await inboxFor(token,th1.id)).some(item=>item.event==='APPLICATION_ANALYZING'));
  }
  const {rows:intakeRecipients}=await db.query(`SELECT user_id FROM fintrust.notifications
    WHERE application_id=$1 AND event_key=$2 ORDER BY user_id`,[th1.id,'APPLICATION_ANALYZING:'+th1.id]);
  assert.deepEqual(intakeRecipients.map(row=>row.user_id),[lender.userId,manager.userId].sort());
  assert.equal(th1.status,'ANALYZING');
  const adminApp=id=>call('/admin/applications/'+id,{token:admin});
  const lenderApp=id=>'/lender/applications/'+id;
  const adminReport=id=>'/admin/applications/'+id+'/report';
  async function wait(id,outcome) {
    const row=await until(()=>adminApp(id),x=>x.adjudication?.processingStatus==='COMPLETE',outcome);
    assert.equal(row.adjudication.outcome,outcome);
    return row;
  }
  const a=await wait(th1.id,'CONTRACT_PASS');
  assert.equal(a.status,'PENDING_BANK_CONFIRMATION');
  assert.equal(a.decisions.fintrust.source,'CONTRACT_AUTOMATION');
  const bankDetail = await call(lenderApp(th1.id),{token:owner});
  assert.equal(bankDetail.id,th1.id);
  assert.ok(bankDetail.borrowerName);
  assert.ok(bankDetail.packageName);
  assert.equal(bankDetail.lenderContractStatus,'PASS');
  assert.ok(bankDetail.lenderChecks.some(check=>check.code==='AMOUNT' && check.status==='PASS'));
  assert.ok(!bankDetail.lenderChecks.some(check=>['PROJECTED_OBLIGATION','ACTIVE_OVERDUE','LATE_HISTORY'].includes(check.code)));
  const b=await wait(th2.id,'CONTRACT_FAIL');
  if (ollamaEnabled) {
    if (process.env.FINTRUST_OLLAMA_SMOKE_STUB==='1') {
      assert.ok(['PENDING','READY'].includes(b.assessment.aiStatus));
      assert.equal(b.assessment.reportStatus,'READY');
      const ai=await until(()=>adminApp(th2.id),x=>x.assessment.aiStatus==='READY','safe Ollama narration');
      assert.equal(ai.assessment.reportSource,'TEMPLATE_FALLBACK');
      assert.equal(ai.documents.assessmentReport.versionId,b.documents.assessmentReport.versionId);
    }
    const enhanced=await post(adminReport(th2.id)+'/versions',admin,{}, {status:201});
    assert.ok(['AI_PROVIDER','TEMPLATE_FALLBACK'].includes(enhanced.source));
    console.log(JSON.stringify({ollamaReportSource:enhanced.source,ollamaCompareSource:comparison.source}));
    const pdf=await call(enhanced.pdfPath.replace('/api/v2',''),{token:admin});
    const rendered=(await PDFDocument.load(pdf)).getForm();
    assert.equal(rendered.getTextField('explanation').getText(),enhanced.summary);
    assert.equal(rendered.getTextField('assessment_result').getText(),'CONTRACT_FAIL');
  }
  assert.deepEqual(b.adjudication.reasonCodes,['PROJECTED_OBLIGATION']);
  assert.equal(b.status,'WAITING_FINTRUST_ADMIN');
  const c=await wait(th3.id,'CONTRACT_FAIL');
  assert.equal(c.status,'WAITING_FINTRUST_ADMIN');
  assert.equal(c.adjudication.source,'CONTRACT');
  assert.ok(c.adjudication.reasonCodes.includes('FTS_FLOOR'));
  assert.equal(a.assessment.contractStatus,'PASS');
  assert.equal(b.assessment.checks.find(check=>check.code==='PROJECTED_OBLIGATION').status,'FAIL');
  assert.equal(c.assessment.checks.find(check=>check.code==='FTS_FLOOR').status,'FAIL');
  assert.ok(c.assessment.checks.find(check=>check.code==='FTS_FLOOR').actual <
    c.assessment.checks.find(check=>check.code==='FTS_FLOOR').requirement);
  assert.equal(c.documents.assessmentReport.status,'READY');
  assert.equal(c.documents.loanApplication.path,'/api/v2'+profilePath('admin',c.id));
  assert.equal(c.availableActions.canDecide,false);
  if (ollamaEnabled) {
    const aiDetail=await until(()=>adminApp(th2.id),entry=>['READY','FALLBACK'].includes(entry.assessment.aiStatus),'AI narrative');
    assert.equal(aiDetail.assessment.reportStatus,'READY');
    assert.equal(aiDetail.assessment.contractStatus,'FAIL');
  }


  if (process.env.FINTRUST_OLLAMA_SMOKE_STUB==='1') {
    const fallback=await until(()=>adminApp(th3.id),x=>x.assessment.aiStatus==='FALLBACK','Ollama failure fallback');
    assert.equal(fallback.assessment.contractStatus,'FAIL');
    assert.equal(fallback.assessment.reportStatus,'READY');
  }
  const queue=await call('/admin/review-queue',{token:admin});
  assert.ok(queue.some(row=>row.id===th2.id) && queue.some(row=>row.id===th3.id));
  assert.ok(!queue.some(row=>row.id===th1.id));
  for (const [app,outcome,decision] of [
    [th2,'CONTRACT_FAIL','DECLINE'],[th3,'CONTRACT_FAIL','APPROVE'],
    [th2Approve,'CONTRACT_FAIL','APPROVE'],[th3Decline,'CONTRACT_FAIL','DECLINE']
  ]) {
    await wait(app.id,outcome);
    assert.ok(!(await inboxFor(owner,app.id)).some(item=>item.event==='REPORT_READY'));
    assert.deepEqual(await call(lenderApp(app.id),{token:owner}),
      {id:app.id,status:'ANALYZING',message:'FinTrust đang phân tích hồ sơ.'});
    await call(lenderApp(app.id)+'/report',{token:owner,status:404,code:'NOT_FOUND'});
    const report=await call(adminReport(app.id),{token:admin});
    const reportPath=report.pdfPath.replace('/api/v2','');
    const lenderPdf=reportPath.replace('/admin/','/lender/');
    await call(lenderPdf,{token:owner,status:404,code:'NOT_FOUND'});
    const viewed=reportPath.replace(/\/pdf$/,'/viewed');
    await call(viewed.replace('/admin/','/lender/'),{method:'PUT',token:owner,status:404,code:'NOT_FOUND'});
    const pdf=await call(reportPath,{token:admin});
    const body={decision,reason:'Kiểm thử xét duyệt có lý do',reportVersionId:report.pdfVersionId};
    await post('/admin/applications/'+app.id+'/decision',admin,body,{status:409,code:'REPORT_VIEW_REQUIRED'});
    await call(viewed,{method:'PUT',token:admin});
    const decided=await post('/admin/applications/'+app.id+'/decision',admin,body);
    assert.equal(decided.decisions.fintrust.reason,body.reason);
    if (decision==='APPROVE') {
      const metadataPath=lenderApp(app.id)+'/report';
      const latest=await call(metadataPath,{token:owner});
      const latestPdf=latest.pdfPath.replace('/api/v2','');
      const lenderViewed=latestPdf.replace(/\/pdf$/,'/viewed');
      assert.equal(latest.pdfVersion,report.pdfVersion+1);
      const finalForm=(await PDFDocument.load(await call(latestPdf,{token:owner}))).getForm();
      assert.equal(finalForm.getTextField('fintrust_decision').getText(),'APPROVE · FINTRUST_EXCEPTION');
      assert.equal(finalForm.getTextField('decision_reason').getText(),body.reason);
      for (const token of [owner,manager.token]) {
        const metadata=await call(metadataPath,{token});
        assert.equal(metadata.audience,'LENDER');
        assert.equal(metadata.source,'TEMPLATE_FALLBACK');
        assert.equal(metadata.narrativeModel,null);
        assert.equal(metadata.score,app.id===th3.id?60:92);
        const binary=await call(lenderPdf,{token});
        assert.notDeepEqual(binary,pdf);
        const form=(await PDFDocument.load(binary)).getForm();
        assert.equal(form.getTextField('report_audience').getText(),'LENDER');
        assert.equal(form.getTextField('fts_floor').getText(),'84');
        assert.equal(form.getTextField('assessment_source').getText(),'CONTRACT');
        assert.equal(form.getTextField('fintrust_decision').getText(),
          'Chờ quyết định của FinTrust tại thời điểm phát hành');
        if (process.env.FINTRUST_OL_REPORT_OUTPUT && outcome==='CONTRACT_FAIL') {
          await writeFile(process.env.FINTRUST_OL_REPORT_OUTPUT,binary);
        }
        const notices=await inboxFor(token,app.id);
        assert.equal(notices.filter(item=>item.event==='APPLICATION_ANALYZING').length,1);
        assert.equal(notices.filter(item=>item.event==='REPORT_READY' && item.reportId===metadata.id).length,1);
      }
      for (const token of [staff.token,other]) {
        await call(metadataPath,{token,status:404,code:'NOT_FOUND'});
        await call(lenderPdf,{token,status:404,code:'NOT_FOUND'});
        await call(lenderViewed,{method:'PUT',token,status:404,code:'NOT_FOUND'});
      }
      await call(lenderApp(app.id)+'/assignment',{method:'PUT',token:owner,body:{memberId:staff.memberId}});
      const reduced=await call(metadataPath,{token:staff.token});
      assert.equal(reduced.score,null);
      assert.equal(reduced.components,null);
      assert.equal(reduced.source,'TEMPLATE_FALLBACK');
      const staffPdf=await call(lenderPdf,{token:staff.token});
      const staffForm=(await PDFDocument.load(staffPdf)).getForm();
      assert.equal(staffForm.getTextField('report_audience').getText(),'STAFF');
      assert.equal(staffForm.getTextField('fts_total').getText() ?? '', '');
      assert.equal(staffForm.getTextField('reason_codes').getText() ?? '', '');
      if (app.id===th3.id) {
        await call(profilePath('lender',app.id),{token:owner});
        await call(profilePath('lender',app.id),{token:other,status:404,code:'NOT_FOUND'});
      }
      if (app.id!==th3.id) await call(lenderViewed,{method:'PUT',token:staff.token});
      await call(lenderPdf,{token:other,status:404,code:'NOT_FOUND'});
    } else {
      assert.equal(decided.status,'FINTRUST_DECLINED');
      const finalReport=await call(adminReport(app.id),{token:admin});
      const finalForm=(await PDFDocument.load(await call(finalReport.pdfPath.replace('/api/v2',''),{token:admin}))).getForm();
      assert.equal(finalForm.getTextField('fintrust_decision').getText(),'DECLINE · FINTRUST_ADMIN');
      await call(lenderPdf,{token:owner,status:404,code:'NOT_FOUND'});
      assert.ok(!(await inboxFor(owner,app.id)).some(item=>item.event==='REPORT_READY'));
    }
  }
  const proof=await db.query(`SELECT a.application_id,a.deployment_ref,a.fingerprint,a.decision
    FROM fintrust.lending_evaluation_attempts a WHERE a.application_id=ANY($1::uuid[])`,
  [[th1.id,th2.id,th3.id,th2Approve.id,th3Decline.id]]);
  assert.equal(proof.rows.length,5,'all five submitted applications have one evaluated attempt');
  assert.ok(proof.rows.every(row=>row.fingerprint===row.decision.fingerprint));
  assert.equal(proof.rows.find(row=>row.application_id===th1.id)?.decision.outcome,1);
  assert.equal(proof.rows.find(row=>row.application_id===th2.id)?.decision.outcome,2);
  for (const id of [th3.id,th3Decline.id]) {
    const result=proof.rows.find(row=>row.application_id===id).decision;
    assert.equal(result.outcome,2);
    assert.ok(result.reasons.includes(1),'Soroban reason 1 is FTS_FLOOR');
  }
  const lenderReport=await call(lenderApp(th3.id)+'/report',{token:owner});
  const handoffDetail=await call('/admin/applications/'+th3.id,{token:admin});
  const handoff=handoffDetail.timeline.find(event=>event.phase==='HANDOFF');
  assert.equal(handoff?.status,'SENT');
  assert.equal(handoff.from,'FINTRUST');
  assert.equal(handoff.to,'LENDER');
  assert.equal(handoff.documentPath,handoffDetail.documents.assessmentReport.path);
  assert.match(handoff.message,new RegExp('phiên bản '+handoffDetail.documents.assessmentReport.version));
  const bankDecision={decision:'AGREE',reason:'HTTP sample',reportVersionId:lenderReport.pdfVersionId};
  const bankDecisionPath=lenderApp(th3.id)+'/decision';
  await post(bankDecisionPath,other,bankDecision,{status:404,code:'NOT_FOUND'});
  await post(lenderApp(th1.id)+'/decision',staff.token,bankDecision,{status:404,code:'NOT_FOUND'});
  await post(bankDecisionPath,staff.token,bankDecision,{status:409,code:'REPORT_VIEW_REQUIRED'});
  await call(lenderReport.pdfPath.replace('/api/v2','').replace(/\/pdf$/,'/viewed'),{method:'PUT',token:staff.token});
  await post(bankDecisionPath,staff.token,bankDecision);
  const termsPath='/borrower/applications/'+th3.id+'/terms';
  const terms=await call(termsPath,{token:low.token});
  await post(termsPath+'/accept',low.token,{termsVersionId:terms.id});
  async function sample(name,path,options) {
    const data=await call(path,options);
    samples[name]={method:options.method ?? 'GET',path,status:200,
      ...(options.body === undefined ? {} : {body:options.body}),response:{ok:true,data}};
    return data;
  }
  const lowAuth={token:low.token};
  const loanList=await sample('loanList','/borrower/loans',lowAuth);
  const liveLoan=loanList.find(row=>row.applicationId===th3.id);
  const loanPath='/borrower/loans/'+liveLoan.id;
  const loanDetail=await sample('loanDetail',loanPath,lowAuth);
  assert.equal(loanDetail.id,liveLoan.id);
  assert.equal(loanDetail.loan.id,liveLoan.id);
  const schedule=await sample('installments',loanPath+'/installments',lowAuth);
  const firstDue=schedule[0];
  assert.equal(firstDue.loanId,liveLoan.id);
  assert.equal(firstDue.sequence,1);
  const payment=await sample('payment',loanPath+'/installments/'+firstDue.id+'/payments',
    {...lowAuth,method:'POST',key:randomUUID(),body:{}});
  assert.equal(payment.status,'SUCCESS');
  assert.equal(payment.receipt.reference,payment.payment.providerReference);
  const autoPath=loanPath+'/autopay';
  assert.equal((await sample('autopayGet',autoPath,lowAuth)).status,'FREE');
  const enableBody={feeVnd:19000,authorizationVersion:'AUTOPAY-DEMO-1',authorized:true};
  const enableOptions={...lowAuth,method:'POST',key:randomUUID(),body:enableBody};
  assert.equal((await sample('autopayEnable',autoPath,enableOptions)).status,'ACTIVE');
  const cancelOptions={...lowAuth,method:'POST',body:{}};
  assert.equal((await sample('autopayCancel',autoPath+'/cancel',cancelOptions)).status,'CANCELLED');
  assert.equal((await sample('autopayReplayAfterCancel',autoPath,enableOptions)).status,'CANCELLED');
  const reauthorized=await sample('autopayNewKeyAfterCancel',autoPath,{...enableOptions,key:randomUUID()});
  assert.equal(reauthorized.status,'ACTIVE');
  assert.equal(reauthorized.feeStatus,'SUCCESS');
  await call(autoPath+'/cancel',cancelOptions);
  const secondDue=schedule[1];
  const reminderDay=new Date(Date.parse(secondDue.dueOn)-3*86400000).toISOString().slice(0,10);
  await post('/admin/demo/jobs',admin,{businessDay:reminderDay});
  const notice=(await call('/inbox',lowAuth)).find(item=>item.installmentId===secondDue.id);
  assert.equal(notice.loanId,liveLoan.id);
  assert.equal(notice.event,'INSTALLMENT_REMINDER_3D');
  assert.equal(notice.businessDay,reminderDay);
  await sample('inbox','/inbox',lowAuth);
  assert.equal((await sample('inboxRead','/inbox/'+notice.id+'/read',{...lowAuth,method:'PUT'})).installmentId,secondDue.id);
  await call(loanPath,{token:fail.token,status:404,code:'NOT_FOUND'});
  const filter='?from=2020-01-01&to=2090-01-01';
  const lenderDashboard=await sample('lenderDashboard','/lender/dashboard'+filter,{token:owner});
  const adminDashboard=await sample('adminDashboard','/admin/dashboard'+filter+'&organizationId='+lender.organization.id,{token:admin});
  assert.deepEqual(lenderDashboard.items,adminDashboard.items);
  assert.deepEqual(lenderDashboard.totals,adminDashboard.totals);
  assert.deepEqual(adminDashboard.revenue,{totalReceivedVnd:19_000,commissionReceivedVnd:0,
    autopayReceivedVnd:19_000,commissionOutstandingVnd:50_000});
  assert.equal(lenderDashboard.revenue,undefined);
  await call('/admin/dashboard'+filter,{token:owner,status:403,code:'FORBIDDEN'});
  assert.equal(lenderDashboard.totals.totalDisbursedVnd,10_000_000);
  await call('/lender/dashboard'+filter,{token:staff.token,status:403,code:'FORBIDDEN'});
  assert.equal((await call('/lender/dashboard'+filter,{token:other})).items.length,0);
  for (const [audience,token,query] of [['lender',owner,filter],['admin',admin,filter+'&organizationId='+lender.organization.id]]) {
    const path='/'+audience+'/dashboard.xlsx'+query;
    const {bytes,headers}=await call(path,{token});
    let offset=0;
    let sheet;
    while (bytes.readUInt32LE(offset)===0x04034b50) {
      const length=bytes.readUInt32LE(offset+18), nameLength=bytes.readUInt16LE(offset+26);
      const start=offset+30+nameLength+bytes.readUInt16LE(offset+28);
      if (bytes.toString('utf8',offset+30,offset+30+nameLength)==='xl/worksheets/sheet1.xml') {
        sheet=inflateRawSync(bytes.subarray(start,start+length)).toString();
      }
      offset=start+length;
    }
    assert.ok(sheet?.includes('2020-01-01') && sheet.includes('2090-01-01'));
    for (const item of lenderDashboard.items) assert.ok(sheet.includes(item.applicationId));
    assert.match(sheet,/totalDisbursedVnd.*10000000/);
    samples[audience+'Excel']={method:'GET',path,status:200,contentType:headers['content-type'],
      contentDisposition:headers['content-disposition'],sheet};
  }
  if (process.env.FINTRUST_BLOCKCHAIN_MODE==='mock') {
    const targetDay=new Date(Date.parse(secondDue.dueOn)+86400000).toISOString().slice(0,10);
    const today=(await call('/admin/demo/clock',{token:admin})).businessDate;
    const offsetDays=Math.round((Date.parse(targetDay)-Date.parse(today))/86400000);
    await post('/admin/demo/clock',admin,{offsetDays});
    const proofRows=async ()=>(await db.query(`SELECT lp.kind,lp.proof_key,bp.status,bp.tx_hash,j.status AS job_status
      FROM fintrust.lending_lifecycle_proofs lp
      LEFT JOIN fintrust.blockchain_proofs bp ON bp.job_id=lp.outbox_job_id
      LEFT JOIN fintrust.outbox_jobs j ON j.id=bp.job_id WHERE lp.application_id=$1 ORDER BY lp.kind`,[th3.id])).rows;
    let proofs=[];
    for(let i=0;i<200;i++) {
      proofs=await proofRows();
      if (proofs.length===2 && proofs.every(row=>row.status==='CONFIRMED')) break;
      await delay(250);
    }
    assert.deepEqual(proofs.map(row=>row.kind),['DISBURSEMENT','OVERDUE_DAY']);
    assert.ok(proofs.every(row=>row.status==='CONFIRMED' && row.job_status==='DONE' && /^[0-9a-f]{64}$/.test(row.tx_hash)));
    await post('/admin/demo/jobs',admin,{businessDay:targetDay});
    assert.deepEqual(await proofRows(),proofs);
    await post('/admin/demo/clock',admin,{offsetDays:0});
    console.log(JSON.stringify({lifecycleProofAdapter:'mock',proofs}));
  }
  let autoPreviewCases;
  let uiOffer=passOffer;
  let uiBorrower;
  if (process.env.FINTRUST_RUN_AUTO01_SMOKE==='1') {
    assert.equal(engine,'soroban-local');
    uiOffer=await offer('AUTO-01',80,'AUTO');
    const autoSamples={};
    async function capture(name,path,opts) {
      const data=await call(path,opts);
      autoSamples[name]={path,method:opts.method ?? 'GET',status:opts.status ?? 200,
        ...(opts.body ? {body:opts.body} : {}),response:{ok:true,data}};
      return data;
    }
    const successBorrower=await borrower('0000000001');
    const pendingBorrower=await borrower('0000000001');
    const failedBorrower=await borrower('0000000001');
    // Fixture controls are scoped to this disposable database and the three synthetic borrowers.
    await db.query(`CREATE TABLE public.auto01_fixture(borrower_id uuid PRIMARY KEY, scenario text NOT NULL);
      CREATE FUNCTION public.auto01_hold_job() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
        SET search_path=pg_catalog AS $body$
      BEGIN
        IF EXISTS (SELECT 1 FROM public.auto01_fixture f JOIN fintrust.applications a ON a.borrower_id=f.borrower_id
          WHERE a.id=NEW.application_id) THEN NEW.available_at=clock_timestamp()+interval '1 hour'; END IF;
        RETURN NEW;
      END $body$;
      CREATE TRIGGER auto01_hold_job BEFORE INSERT ON fintrust.lending_review_jobs
        FOR EACH ROW EXECUTE FUNCTION public.auto01_hold_job();
      CREATE FUNCTION public.auto01_bank_scenario() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
        SET search_path=pg_catalog AS $body$
      DECLARE scenario_to_use text;
      BEGIN
        SELECT f.scenario INTO scenario_to_use FROM public.auto01_fixture f
          JOIN fintrust.applications a ON a.borrower_id=f.borrower_id WHERE a.id=NEW.application_id;
        IF FOUND THEN
          NEW.scenario=scenario_to_use;
          NEW.recovery_after=clock_timestamp()+interval '1 hour';
        END IF;
        RETURN NEW;
      END $body$;
      CREATE TRIGGER auto01_bank_scenario BEFORE INSERT ON fintrust.lending_payouts
        FOR EACH ROW EXECUTE FUNCTION public.auto01_bank_scenario();`);
    await db.query("INSERT INTO public.auto01_fixture VALUES ($1,'SUCCESS'),($2,'UNKNOWN'),($3,'FAILED')",
      [successBorrower.userId,pendingBorrower.userId,failedBorrower.userId]);
    async function autoCase(borrower,scenario) {
      const requestKey=randomUUID();
      const key=label=>scenario.toLowerCase()+label;
      const token=borrower.token;
      const app=await capture(key('Submit'),'/borrower/applications',{method:'POST',token,key:requestKey,
        body:applicationInput(borrower,uiOffer),status:201});
      assert.equal(app.status,'ANALYZING');
      assert.equal(app.ftsFloorAssessment.score,92);
      const id=app.id, lenderPath=lenderApp(id), borrowerPath='/borrower/applications/'+id;
      assert.deepEqual(await capture(key('LenderIntake'),lenderPath,{token:owner}),
        {id,status:'ANALYZING',message:'FinTrust đang phân tích hồ sơ.'});
      await call(lenderPath+'/report',{token:owner,status:404,code:'NOT_FOUND'});
      const noticeCard = (await call('/lender/applications',{token:owner})).find(item=>item.id===id);
      assert.deepEqual(noticeCard,{id,status:'ANALYZING',message:'FinTrust đang phân tích hồ sơ.'});
      assert.equal((await inboxFor(token,id))[0]?.message,'Đã nhận hồ sơ · FinTrust đang phân tích');
      for (const operator of [owner,manager.token]) {
        assert.equal((await inboxFor(operator,id))[0]?.message,'Có hồ sơ mới · FinTrust đang phân tích');
      }
      await db.query('UPDATE fintrust.lending_review_jobs SET available_at=clock_timestamp() WHERE application_id=$1',[id]);
      await wait(id,'CONTRACT_PASS');
      const approved=await capture(key('AdminFollow'),'/admin/applications/'+id,{token:admin});
      assert.equal(approved.status,'AWAITING_TERMS_ACCEPTANCE');
      assert.equal(approved.decisions.fintrust.source,'CONTRACT_AUTOMATION');
      assert.equal(approved.decisions.fintrust.decision,'APPROVE');
      assert.equal(approved.decisions.bank.source,'BANK_DELEGATION');
      assert.ok(!(await call('/admin/review-queue',{token:admin})).some(row=>row.id===id));
      const report=await call(lenderPath+'/report',{token:owner});
      await call(lenderPath+'/report',{token:other,status:404,code:'NOT_FOUND'});
      await call(lenderPath+'/report',{token:staff.token,status:404,code:'NOT_FOUND'});
      const decisions=await db.query(`SELECT fingerprint,decision FROM fintrust.lending_evaluation_attempts
        WHERE application_id=$1`,[id]);
      assert.equal(decisions.rowCount,1);
      assert.equal(decisions.rows[0].decision.fingerprint,decisions.rows[0].fingerprint);
      assert.equal(decisions.rows[0].decision.outcome,1);
      assert.deepEqual(decisions.rows[0].decision.reasons,[]);
      const termsPath=borrowerPath+'/terms';
      const terms=await capture(key('Terms'),termsPath,{token});
      assert.equal(terms.status,'OFFERED');
      const options={method:'POST',key:randomUUID(),token,body:{termsVersionId:terms.id}};
      const accepted=await capture(key('Accept'),termsPath+'/accept',options);
      const expected={SUCCESS:'DISBURSED',UNKNOWN:'PAYOUT_UNKNOWN',FAILED:'PAYOUT_FAILED'}[scenario];
      assert.equal(accepted.application.status,expected);
      assert.equal(Boolean(accepted.receipt),scenario==='SUCCESS');
      const afterTerms=await capture(key('TermsAccepted'),termsPath,{token});
      assert.equal(afterTerms.status,'ACCEPTED');
      assert.ok(afterTerms.acceptedAt);
      const payoutPath='/admin/applications/'+id+'/payout/reconcile';
      if (scenario==='UNKNOWN') {
        assert.ok(!(await inboxFor(token,id)).some(item=>item.event==='LOAN_DISBURSED'));
        assert.equal((await inboxFor(token,id)).find(item=>item.event==='PAYOUT_UNKNOWN')?.message,'Đang đối soát');
        assert.equal((await call(borrowerPath,{token})).receipt,null);
        assert.equal((await call('/borrower/loans',{token})).length,0);
        assert.equal((await call('/borrower/application-eligibility?packageVersionId='+uiOffer.packageVersionId,{token})).code,
          'APPLICATION_IN_PROGRESS');
        await capture(key('Reconcile'),payoutPath,{method:'POST',token:admin});
      }
      await Promise.all([call(termsPath+'/accept',options),post(payoutPath,admin),post(payoutPath,admin)]);
      assert.deepEqual(await submit(borrower,uiOffer,requestKey),app);
      await post('/admin/demo/jobs',admin,{});
      const final=await capture(key('Final'),borrowerPath,{token});
      assert.equal(final.application.status,scenario==='FAILED'?'PAYOUT_FAILED':'DISBURSED');
      assert.equal(Boolean(final.receipt),scenario!=='FAILED');
      const {rows:[totals]}=await db.query(`SELECT
        (SELECT count(*)::int FROM fintrust.lending_loans WHERE application_id=$1) AS loans,
        (SELECT count(*)::int FROM fintrust.lending_installments i JOIN fintrust.lending_loans l ON l.id=i.loan_id
          WHERE l.application_id=$1) AS installments,
        (SELECT count(*)::int FROM fintrust.lending_commissions WHERE application_id=$1) AS commissions,
        (SELECT amount_vnd::int FROM fintrust.lending_commissions WHERE application_id=$1) AS commission,
        (SELECT count(*)::int FROM fintrust.lending_bank_simulator_operations WHERE provider_key='lending-payout:' || $1::uuid) AS provider,
        (SELECT count(*)::int FROM fintrust.admin_decisions WHERE application_id=$1) AS manual,
        (SELECT closed_at IS NOT NULL FROM fintrust.lending_application_states WHERE application_id=$1) AS closed,
        (SELECT max(f.revision)>s.borrower_revision FROM fintrust.lending_financial_states f
          JOIN fintrust.lending_application_states s ON s.borrower_id=f.borrower_id
          WHERE s.application_id=$1 GROUP BY s.borrower_revision) AS revised`,[id]);
      assert.deepEqual(totals,scenario==='FAILED'
        ? {loans:0,installments:0,commissions:0,commission:null,provider:1,manual:0,closed:true,revised:false}
        : {loans:1,installments:12,commissions:1,commission:50000,provider:1,manual:0,closed:true,revised:true});
      const borrowerEvents=await inboxFor(token,id);
      const assertEvent=(items,event,message)=>{
        const matching=items.filter(item=>item.event===event);
        assert.equal(matching.length,1,event);
        assert.equal(matching[0].applicationId,id);
        assert.equal(matching[0].message,message);
        return matching[0];
      };
      assertEvent(borrowerEvents,'FINTRUST_APPROVED','FinTrust đã tự động duyệt');
      assertEvent(borrowerEvents,'LOAN_TERMS_READY','Điều khoản đã sẵn sàng · Xem và chấp thuận');
      assertEvent(borrowerEvents,'TERMS_ACCEPTED','Đã chấp thuận điều khoản');
      assertEvent(borrowerEvents,'PAYOUT_PENDING','Đang giải ngân');
      let loanId;
      if (scenario==='FAILED') {
        assertEvent(borrowerEvents,'PAYOUT_FAILED','Giải ngân chưa thành công');
        assert.ok(!borrowerEvents.some(item=>item.event==='LOAN_DISBURSED'));
      } else {
        const notice=assertEvent(borrowerEvents,'LOAN_DISBURSED','Khoản vay đã giải ngân');
        loanId=notice.loanId;
        assert.equal((await call('/borrower/loans/'+loanId,{token})).applicationId,id);
      }
      for (const [role,actor] of [['borrower',token],['owner',owner],['manager',manager.token],['admin',admin]]) {
        const items=await inboxFor(actor,id);
        assert.equal(new Set(items.map(item=>item.event)).size,items.length);
        if (role!=='borrower') assertEvent(items,'FINTRUST_APPROVED','Hồ sơ đã được FinTrust duyệt');
        if (['owner','manager'].includes(role)) {
          assert.equal(items.find(item=>item.event==='REPORT_READY')?.reportId,report.id);
          if (scenario!=='FAILED') assertEvent(items,'LOAN_DISBURSED','Đã giải ngân tự động');
          else assert.ok(!items.some(item=>item.event==='LOAN_DISBURSED'));
        }
        autoSamples[key(role+'Inbox')]={path:'/inbox',method:'GET',status:200,response:{ok:true,data:items},
          sampleScope:{applicationId:id}};
      }
      assert.equal((await inboxFor(staff.token,id)).length,0);
      assert.equal((await inboxFor(other,id)).length,0);
      return {id,loanId,status:final.application.status,contractFingerprint:decisions.rows[0].fingerprint};
    }
    const success=await autoCase(successBorrower,'SUCCESS');
    const unknown=await autoCase(pendingBorrower,'UNKNOWN');
    const failed=await autoCase(failedBorrower,'FAILED');
    autoPreviewCases={success,unknown,failed};
    await db.query(`DROP TRIGGER auto01_hold_job ON fintrust.lending_review_jobs;
      DROP TRIGGER auto01_bank_scenario ON fintrust.lending_payouts;
      DROP FUNCTION public.auto01_hold_job(), public.auto01_bank_scenario();
      DROP TABLE public.auto01_fixture;`);
    uiBorrower=await borrower('0000000001');
    assert.equal(uiBorrower.score.score,92);
    if (process.env.FINTRUST_AUTO01_SAMPLES) await writeFile(process.env.FINTRUST_AUTO01_SAMPLES,
      JSON.stringify(autoSamples,null,2)+'\n');
    console.log(JSON.stringify({AUTO01:'PASS',packageId:uiOffer.id,packageVersionId:uiOffer.packageVersionId,
      success,unknown,failed}));
  }
  const previewPath='/admin/demo-preview/events';
  await call(previewPath,{status:401,code:'UNAUTHENTICATED'});
  await call(previewPath,{token:owner,status:403,code:'FORBIDDEN'});
  const invalidCursor=await fetch(api+previewPath,{headers:{Authorization:'Bearer '+admin,'Last-Event-ID':'-1'}});
  assert.equal(invalidCursor.status,422);
  assert.equal((await invalidCursor.json()).error.code,'VALIDATION');

  async function readPreview({cursor,untilEvent,onOpen}) {
    const controller=new AbortController();
    const response=await fetch(api+previewPath,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(6000)]),
      headers:{Authorization:'Bearer '+admin,...(cursor ? {'Last-Event-ID':cursor} : {})}});
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type'),/^text\/event-stream/);
    const reader=response.body.getReader();
    const decoder=new TextDecoder();
    const result=[];
    let pending='';
    try {
      await onOpen?.();
      for (;;) {
        const {value,done}=await reader.read();
        assert.equal(done,false);
        pending+=decoder.decode(value,{stream:true});
        const frames=pending.split('\n\n');
        pending=frames.pop();
        for(const frame of frames) {
          if (!frame.startsWith('id: ')) continue;
          const [id,kind,data]=frame.split('\n');
          assert.equal(kind,'event: preview');
          const event=JSON.parse(data.slice('data: '.length));
          assert.equal(id,'id: '+event.id);
          assert.ok(BigInt(event.id)>BigInt(result.at(-1)?.id ?? cursor ?? '0'));
          assert.deepEqual(Object.keys(event).sort(),
            ['applicationId','id','occurredAt','packageName','phase','status',...(event.checks ? ['checks'] : [])].sort());
          for (const check of event.checks ?? []) assert.deepEqual(Object.keys(check).sort(),['code','status']);
          result.push(event);
          if (untilEvent(event)) return result;
        }
      }
    } finally {
      controller.abort();
      reader.releaseLock();
    }
  }

  const reconnectBorrower=await borrower('0000000001');
  const reconnectKey=randomUUID();
  let reconnectApp;
  const initial=await readPreview({untilEvent:event=>event.applicationId===th3.id && event.phase==='CONTRACT_RESULT'});
  const next=await readPreview({cursor:initial.at(-1).id,
    async onOpen() {
      await delay(1000);
      reconnectApp=await submit(reconnectBorrower,passOffer,reconnectKey);
      assert.deepEqual(await submit(reconnectBorrower,passOffer,reconnectKey),reconnectApp);
    },
    untilEvent:event=>event.applicationId===reconnectApp.id && event.phase==='CONTRACT_RESULT'});
  const preview=[...initial,...next];
  const eventsFor=id=>preview.filter(event=>event.applicationId===id);
  const eventStatuses=id=>eventsFor(id).map(event=>event.status);
  for (const id of [th1.id,th2.id,th3.id,th2Approve.id,th3Decline.id,reconnectApp.id]) {
    assert.equal(eventsFor(id).filter(event=>event.phase==='SUBMITTED').length,1);
  }
  const floorResult=eventsFor(th3.id).find(event=>event.phase==='CONTRACT_RESULT');
  assert.equal(floorResult.status,'CONTRACT_FAIL');
  assert.ok(floorResult.checks.some(check=>check.code==='FTS_FLOOR' && check.status==='FAIL'));
  assert.ok(floorResult.checks.some(check=>check.code==='SAVINGS' && check.status==='SKIPPED'));
  assert.deepEqual(eventsFor(th3.id).find(event=>event.status==='FINTRUST_APPROVED').checks,floorResult.checks);
  assert.ok(eventStatuses(th3Decline.id).includes('FINTRUST_DECLINED'));
  assert.ok(!eventsFor(th3Decline.id).some(event=>['BANK_REVIEW','TERMS','PAYOUT'].includes(event.phase)));
  assert.ok(eventStatuses(th1.id).includes('PENDING_BANK_CONFIRMATION'));
  if (autoPreviewCases) {
    assert.deepEqual(eventStatuses(autoPreviewCases.success.id),['ANALYZING','EVALUATING','CONTRACT_PASS',
      'PENDING_BANK_CONFIRMATION','AWAITING_TERMS_ACCEPTANCE','ACCEPTED','PAYOUT_PENDING','DISBURSED']);
    assert.ok(eventStatuses(autoPreviewCases.unknown.id).includes('PAYOUT_UNKNOWN'));
    assert.ok(eventStatuses(autoPreviewCases.failed.id).includes('PAYOUT_FAILED'));
    assert.ok(!eventStatuses(autoPreviewCases.failed.id).includes('DISBURSED'));
  }
  if (process.env.FINTRUST_PREVIEW_EXPECT_TIMEOUT==='1') {
    const failures=preview.filter(event=>event.status==='RPC_RETRY');
    assert.equal(failures.length,1);
    assert.equal(failures[0].phase,'EVALUATING');
    assert.equal(failures[0].checks,undefined);
    const retryEvents=eventsFor(failures[0].applicationId);
    assert.ok(retryEvents.findIndex(event=>event.phase==='CONTRACT_RESULT')>retryEvents.indexOf(failures[0]));
  }
  console.log(JSON.stringify({demoPreview:'PASS',events:preview.length,firstCursor:initial.at(-1).id,
    resumedAt:next[0].id,timeoutEvents:preview.filter(event=>event.status==='RPC_RETRY').length}));
  const samplesPath=process.env.FINTRUST_LENDING_SMOKE_SAMPLES;
  if (samplesPath) await writeFile(samplesPath,JSON.stringify(samples,null,2)+'\n');
  console.log(JSON.stringify({apiContract:'PASS',loanId:liveLoan.id,installmentId:firstDue.id,reminderInstallmentId:secondDue.id}));
  const hidden=await post('/lender/package-versions/'+failOffer.packageVersionId+'/hide',owner);
  assert.equal(hidden.status,'HIDDEN');
  await call('/public/packages/'+failOffer.id,{status:404,code:'NOT_FOUND'});
  assert.equal((await adminApp(th2.id)).packageVersionId,failOffer.packageVersionId);

  // A low FTS is a business result. The missing-data two-round path is
  // exercised by smoke-fts-lookup.mjs in the PostgreSQL regression suite.
  const lowLookups=await call('/admin/applications/'+th3.id+'/lookup-requests',{token:admin});
  assert.deepEqual(lowLookups,[]);
  await call('/admin/lookup-requests',{token:owner,status:403,code:'FORBIDDEN'});

  const uiSessionPath=process.env.FINTRUST_LENDING_UI_SESSION_FILE;
  if (uiSessionPath) await writeFile(uiSessionPath,JSON.stringify({
    baseUrl:api+'/',packageId:uiOffer.id,packageVersionId:uiOffer.packageVersionId,
    organizationId:lender.organization.id,staffMemberId:staff.memberId,
    bank:{bankCode:'BIDV',accountNumber:uiBorrower?.accountNumber ?? '0000000003'},
    logins:{owner:lender.credentials,manager:manager.credentials,staff:staff.credentials,admin:adminUser.credentials,
      ...(uiBorrower ? {borrower:uiBorrower.credentials} : {})}
  },null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify({engine,TH1:{id:th1.id,outcome:'CONTRACT_PASS',fingerprint:proof.rows.find(row=>row.application_id===th1.id).fingerprint},
    TH2:{id:th2.id,outcome:'CONTRACT_FAIL',fingerprint:proof.rows.find(row=>row.application_id===th2.id).fingerprint},
    TH3:{id:th3.id,outcome:'CONTRACT_FAIL',reason:'FTS_FLOOR',
      evaluateAttempts:proof.rows.filter(row=>row.application_id===th3.id).length},contractAttempts:proof.rows.length,
    concurrency:'one application',preHandoff:'PDF denied',admin:{TH2Approve:th2Approve.id,TH3Decline:th3Decline.id},reports:['TEMPLATE_FALLBACK'],OL02:'PASS',comparison:comparison.source,
    inbox:'one analysis notice per active owner/manager and separate handoff notice',publishHide:'PASS'}));
} finally {
  await db.end();
}
