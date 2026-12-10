import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { Pool } from 'pg';
import { inflateRawSync } from 'node:zlib';

const api=process.env.FINTRUST_LENDING_SMOKE_API ?? 'http://127.0.0.1:4519/api/v2';
const dbUrl=new URL(process.env.FINTRUST_LENDING_SMOKE_DB);
const authUrl=new URL(process.env.FINTRUST_LENDING_SMOKE_AUTH);
assert.ok(['127.0.0.1','localhost'].includes(dbUrl.hostname));
assert.equal(authUrl.hostname,'127.0.0.1');
assert.equal(new URL(api).hostname,'127.0.0.1');
const samples={};
const db=new Pool({connectionString:dbUrl.href});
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
  const fields=kind==='LENDER'?{organizationName:displayName,organizationKind:'BANK'}:{};
  return {credentials,...await post('/auth/register',null,{kind,displayName,credentials,...fields},{status:201})};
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
async function borrower(accountNumber) {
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
    {accepted:true,consentPolicyVersion:'FINTRUST-BANK-DEMO-1'});
  const score=await post('/borrower/score/calculate',token);
  return {token,link,score};
}
async function until(get,match,label) {
  for(let i=0;i<100;i+=1) {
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
  async function offer(label,minCashFlow) {
    const draftBody={...fixture.wizard.draftInput,name:'QA '+label,disbursementMode:'MANUAL',
      rules:{...fixture.wizard.draftInput.rules,minCashFlow}};
    const created=await post('/lender/package-versions',owner,draftBody);
    const edited=await call('/lender/package-versions/'+created.packageVersionId,{
      method:'PATCH',token:owner,key:randomUUID(),body:{...draftBody,name:'QA reviewed '+label}
    });
    const path='/lender/package-versions/'+edited.packageVersionId;
    const pending=await post(path+'/publish',owner,{...fixture.wizard.publishInput,automaticDelegationAccepted:false});
    assert.equal(pending.status,'PENDING_POLICY_SYNC');
    const policy=await until(()=>call(path+'/policy',{token:owner}),p=>p.syncStatus==='SYNCED','policy sync');
    assert.equal(policy.confirmedBy,lender.userId);
    const published=await call('/public/packages/'+created.id);
    assert.equal(published.packageVersionId,edited.packageVersionId);
    await call(path,{method:'PATCH',token:owner,key:randomUUID(),body:draftBody,status:409});
    return published;
  }
  const passOffer=await offer('TH1',88);
  const failOffer=await offer('TH2',89);
  const pass=await borrower('0000000001');
  const fail=await borrower('0000000001');
  const low=await borrower('0000000003');
  assert.equal(pass.score.score,84);
  assert.equal(fail.score.score,84);
  assert.equal(low.score.score,32);
  const passPrecheck=await call(`/borrower/application-eligibility?packageVersionId=${passOffer.packageVersionId}`,{token:pass.token});
  assert.equal(passPrecheck.canSubmit,true);
  assert.deepEqual(passPrecheck.floor,{score:84,minFhs:84,meetsFloor:true});
  const lowPrecheck=await call(`/borrower/application-eligibility?packageVersionId=${passOffer.packageVersionId}`,{token:low.token});
  assert.equal(lowPrecheck.canSubmit,true);
  assert.deepEqual(lowPrecheck.floor,{score:32,minFhs:84,meetsFloor:false});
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
  const th2=await submit(fail,failOffer);
  const th3=await submit(low,passOffer);
  const th2Approve=await submit(await borrower('0000000001'),failOffer);
  const th3Decline=await submit(await borrower('0000000003'),passOffer);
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
  assert.equal((await call(lenderApp(th1.id),{token:owner})).id,th1.id);
  const b=await wait(th2.id,'CONTRACT_FAIL');
  assert.deepEqual(b.adjudication.reasonCodes,['CASH_FLOW']);
  assert.equal(b.status,'WAITING_FINTRUST_ADMIN');
  const c=await wait(th3.id,'FLOOR_NOT_MET');
  assert.equal(c.status,'WAITING_FINTRUST_ADMIN');
  assert.equal(c.adjudication.source,'BACKEND_FLOOR');

  const queue=await call('/admin/review-queue',{token:admin});
  assert.ok(queue.some(row=>row.id===th2.id) && queue.some(row=>row.id===th3.id));
  assert.ok(!queue.some(row=>row.id===th1.id));
  for (const [app,outcome,decision] of [
    [th2,'CONTRACT_FAIL','DECLINE'],[th3,'FLOOR_NOT_MET','APPROVE'],
    [th2Approve,'CONTRACT_FAIL','APPROVE'],[th3Decline,'FLOOR_NOT_MET','DECLINE']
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
      const lenderViewed=viewed.replace('/admin/','/lender/');
      const expectedSource=outcome==='FLOOR_NOT_MET'?'TEMPLATE_FALLBACK':'GEMINI';
      for (const token of [owner,manager.token]) {
        const metadata=await call(metadataPath,{token});
        assert.equal(metadata.audience,'LENDER');
        assert.equal(metadata.source,expectedSource);
        assert.equal(metadata.narrativeModel,expectedSource==='GEMINI'?'gemini-smoke':null);
        assert.equal(metadata.score,outcome==='FLOOR_NOT_MET'?32:84);
        const binary=await call(lenderPdf,{token});
        assert.notDeepEqual(binary,pdf);
        assert.match(binary.toString(),/LENDER ASSESSMENT/);
        assert.match(binary.toString(),/Package floor: 84/);
        assert.match(binary.toString(),new RegExp(expectedSource));
        if (expectedSource==='GEMINI') {
          assert.equal(metadata.summary,'Đã phân tích hồ sơ mô phỏng.');
          assert.match(binary.toString(),/da phan tich ho so mo phong/i);
        }
        else assert.match(binary.toString(),/FHS was below the package floor/);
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
      const staffPdf=(await call(lenderPdf,{token:staff.token})).toString();
      assert.match(staffPdf,/TEMPLATE_FALLBACK/);
      assert.doesNotMatch(staffPdf,/Package floor|CASH_FLOW|da phan tich ho so mo phong/i);
      if (app.id!==th3.id) await call(lenderViewed,{method:'PUT',token:staff.token});
      await call(lenderPdf,{token:other,status:404,code:'NOT_FOUND'});
    } else {
      assert.equal(decided.status,'FINTRUST_DECLINED');
      await call(lenderPdf,{token:owner,status:404,code:'NOT_FOUND'});
      assert.ok(!(await inboxFor(owner,app.id)).some(item=>item.event==='REPORT_READY'));
    }
  }
  const proof=await db.query(`SELECT a.application_id,a.deployment_ref,a.fingerprint,a.decision
    FROM fintrust.lending_evaluation_attempts a WHERE a.application_id=ANY($1::uuid[])`,
  [[th1.id,th2.id,th3.id,th2Approve.id,th3Decline.id]]);
  assert.equal(proof.rows.length,3,'TH3 has zero evaluate attempts');
  assert.ok(proof.rows.every(row=>row.fingerprint===row.decision.fingerprint));
  assert.equal(proof.rows.find(row=>row.application_id===th1.id)?.decision.outcome,1);
  assert.equal(proof.rows.find(row=>row.application_id===th2.id)?.decision.outcome,2);
  assert.ok(!proof.rows.some(row=>[th3.id,th3Decline.id].includes(row.application_id)));
  const lenderReport=await call(lenderApp(th3.id)+'/report',{token:owner});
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
  const samplesPath=process.env.FINTRUST_LENDING_SMOKE_SAMPLES;
  if (samplesPath) await writeFile(samplesPath,JSON.stringify(samples,null,2)+'\n');
  console.log(JSON.stringify({apiContract:'PASS',loanId:liveLoan.id,installmentId:firstDue.id,reminderInstallmentId:secondDue.id}));
  const hidden=await post('/lender/package-versions/'+failOffer.packageVersionId+'/hide',owner);
  assert.equal(hidden.status,'HIDDEN');
  await call('/public/packages/'+failOffer.id,{status:404,code:'NOT_FOUND'});
  assert.equal((await adminApp(th2.id)).packageVersionId,failOffer.packageVersionId);
  const uiSessionPath=process.env.FINTRUST_LENDING_UI_SESSION_FILE;
  if (uiSessionPath) await writeFile(uiSessionPath,JSON.stringify({
    baseUrl:api+'/',packageId:passOffer.id,packageVersionId:passOffer.packageVersionId,
    organizationId:lender.organization.id,staffMemberId:staff.memberId,
    bank:{bankCode:'BIDV',accountNumber:'0000000003'},
    logins:{owner:lender.credentials,staff:staff.credentials,admin:adminUser.credentials}
  },null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify({engine,TH1:{id:th1.id,outcome:'CONTRACT_PASS',fingerprint:proof.rows.find(row=>row.application_id===th1.id).fingerprint},
    TH2:{id:th2.id,outcome:'CONTRACT_FAIL',fingerprint:proof.rows.find(row=>row.application_id===th2.id).fingerprint},
    TH3:{id:th3.id,outcome:'FLOOR_NOT_MET',evaluateCalls:0},contractAttempts:proof.rows.length,
    concurrency:'one application',preHandoff:'PDF denied',admin:{TH2Approve:th2Approve.id,TH3Decline:th3Decline.id},reports:['GEMINI','TEMPLATE_FALLBACK'],
    inbox:'one analysis notice per active owner/manager and separate handoff notice',publishHide:'PASS'}));
} finally {
  await db.end();
}
