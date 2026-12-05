import assert from 'node:assert/strict';

export async function smokePhase04({send, sqlAdmin, ownerA, ownerB, ownerContext, adminContext, ownerBEmail, ownerPassword, adminDecision}) {
  const draftPath = '/lender/package-versions';
  const invitePath = '/lender/invitations';
  const acceptPath = invitePath + '/accept';
  const membersPath = '/lender/members';
  const catalog = '/public/packages';
  const draftBody = {
    packageId:null,name:'Gói Linh Hoạt Phase 04',minAmountVnd:1000000,maxAmountVnd:5000000,
    minTermMonths:3,maxTermMonths:12,annualInterestPct:12.5,repaymentMethod:'AMORTIZED_FIXED'
  };
  async function call(method,path,options,status,code) {
    const result=await send(method,path,options);
    assert.equal(result.status,status,`${method} ${path}: ${result.json.error?.code || 'ok'}`);
    if(code) assert.equal(result.json.error?.code,code);
    return result.json.data;
  }
  const ownerBLogin=await call('POST','/auth/login',{body:{email:ownerBEmail,password:ownerPassword}},200);
  const b={token:ownerBLogin.token};
  const post=(context,key,body)=>({...context,requestKey:key,body});

  await call('POST',draftPath,post(b,'before-approve',draftBody),403,'FORBIDDEN');
  await call('POST',invitePath,post(b,'before-approve',{email:'demo-invite@gmail.com',role:'LENDER_STAFF'}),403,'FORBIDDEN');
  await call('POST','/lender/organization/submit',{...b,body:{summary:'Phase 04 second tenant'}},200);
  await call('POST',`/admin/organizations/${ownerB.organization.id}/decision`,
    post(adminContext,'approve-tenant-b',{action:'APPROVE',reason:'Second tenant test'}),200);

  const email='phase04-staff-local@gmail.com';
  const issue=post(ownerContext,'invite-1',{email,role:'LENDER_STAFF'});
  const inv=await call('POST',invitePath,issue,200);
  assert.deepEqual(await call('POST',invitePath,issue,200),inv);
  await call('POST',invitePath,post(ownerContext,'invite-1',{email,role:'LENDER_MANAGER'}),409,'IDEMPOTENCY_CONFLICT');
  const listed=await call('GET',invitePath,ownerContext,200);
  assert.ok(listed.some(item=>item.id===inv.id && !Object.hasOwn(item,'invitationToken')));
  assert.equal(sqlAdmin(`SELECT count(*) FROM fintrust.idempotency_requests WHERE response ? 'invitationToken'`).trim(),'0');
  const acceptInput={invitationToken:inv.invitationToken,credentials:{email,password:ownerPassword},displayName:'Local Phase 04 Staff'};
  const accept=post({},'accept-1',acceptInput);
  await call('POST',acceptPath,post({},'wrong-email',{...acceptInput,credentials:{...acceptInput.credentials,email:'other-tenant@gmail.com'}}),403,'FORBIDDEN');
  const expiredEmail='phase04-expired-local@gmail.com';
  const expired=await call('POST',invitePath,post(ownerContext,'invite-expired',{email:expiredEmail,role:'LENDER_STAFF'}),200);
  sqlAdmin(`UPDATE fintrust.invitations SET expires_at=clock_timestamp()-interval '1 second' WHERE id='${expired.id}'`);
  await call('POST',acceptPath,post({},'expired-invite',{...acceptInput,invitationToken:expired.invitationToken,
    credentials:{email:expiredEmail,password:ownerPassword}}),409,'INVALID_STATE');
  assert.equal((await call('GET',invitePath,ownerContext,200)).find(item=>item.id===expired.id).status,'EXPIRED');
  const joined=await call('POST',acceptPath,accept,200);
  assert.equal(joined.organizationId,ownerA.organization.id);
  assert.equal(joined.role,'LENDER_STAFF');
  assert.deepEqual(await call('POST',acceptPath,accept,200),joined);
  await call('POST',acceptPath,post({},'accept-2',acceptInput),409,'INVALID_STATE');
  const staffLogin=await call('POST','/auth/login',{body:acceptInput.credentials},200);
  const staff={token:staffLogin.token};
  await call('GET',membersPath,staff,403,'FORBIDDEN');
  await call('POST',draftPath,post(staff,'staff-draft',draftBody),403,'FORBIDDEN');
  await call('PATCH',membersPath+'/'+joined.id,post(b,'cross-member',{status:'REVOKED'}),404,'NOT_FOUND');
  const manager=await call('PATCH',membersPath+'/'+joined.id,post(ownerContext,'promote',{role:'LENDER_MANAGER'}),200);
  assert.equal(manager.role,'LENDER_MANAGER');
  assert.ok((await call('GET',membersPath,staff,200)).some(row=>row.id===joined.id && row.role==='LENDER_MANAGER'));
  await call('POST',invitePath,post(staff,'manager-invite',issue.body),403,'FORBIDDEN');
  await call('PATCH',membersPath+'/'+joined.id,post(staff,'manager-edit',{role:'LENDER_STAFF'}),403,'FORBIDDEN');
  const later=await call('POST',invitePath,post(b,'invite-existing-lender',{email,role:'LENDER_STAFF'}),200);
  await call('POST',acceptPath,post({},'other-tenant-accept',{...acceptInput,invitationToken:later.invitationToken}),409,'CONFLICT');

  const draft=post(staff,'draft-1',draftBody);
  const version=await call('POST',draftPath,draft,200);
  assert.equal(version.status,'DRAFT');
  assert.deepEqual(await call('POST',draftPath,draft,200),version);
  assert.ok((await call('GET',draftPath,staff,200)).some(row=>row.packageVersionId===version.packageVersionId));
  assert.deepEqual(await call('GET',catalog+'?q='+encodeURIComponent(version.name),{},200),[]);
  await call('GET',catalog+'/'+version.id,{},404,'NOT_FOUND');
  await call('POST',draftPath,post(b,'cross-draft',{...draftBody,packageId:version.id}),404,'NOT_FOUND');
  const publishPath=`${draftPath}/${version.packageVersionId}/publish`;
  await call('POST',publishPath,post(b,'cross-publish'),404,'NOT_FOUND');
  const [first,repeat]=await Promise.all([
    call('POST',publishPath,post(staff,'publish-a'),200),
    call('POST',publishPath,post(ownerContext,'publish-b'),200)
  ]);
  assert.deepEqual(first,repeat);
  assert.equal(first.id,version.id);
  assert.equal(first.packageVersionId,version.packageVersionId);
  assert.equal(sqlAdmin(`SELECT count(*) FROM fintrust.audit_events
    WHERE target_id='${version.packageVersionId}' AND action='PACKAGE_VERSION_PUBLISHED'`).trim(),'1');
  assert.deepEqual(await call('GET',catalog+'/'+version.id,{},200),first);
  assert.deepEqual(await call('GET',catalog+`?organizationId=${ownerA.organization.id}&q=linh&amountVnd=1000000&termMonths=12&maxAnnualInterestPct=12.5`,{},200),[first]);
  assert.deepEqual(await call('GET',catalog+'?q=phase+04&maxAnnualInterestPct=12.4',{},200),[]);
  await call('GET',catalog+'?amountVnd=not-a-number',{},422,'VALIDATION');

  const revision=await call('POST',draftPath,post(ownerContext,'revision',{...draftBody,packageId:version.id,annualInterestPct:13}),200);
  assert.equal(revision.id,version.id);
  assert.equal(revision.versionNumber,2);
  assert.equal((await call('GET',catalog+'/'+version.id,{},200)).packageVersionId,version.packageVersionId);
  const next=await call('POST',`${draftPath}/${revision.packageVersionId}/publish`,post(ownerContext,'publish-revision'),200);
  assert.equal(next.id,version.id);
  assert.notEqual(next.packageVersionId,version.packageVersionId);
  assert.deepEqual(await call('GET',catalog+'/'+version.id,{},200),next);
  await call('POST',publishPath,post(ownerContext,'cannot-republish'),409,'INVALID_STATE');

  await call('POST',adminDecision,post(adminContext,'phase04-suspend',{action:'SUSPEND',reason:'Hide catalog'}),200);
  await call('GET',catalog+'/'+version.id,{},404,'NOT_FOUND');
  await call('POST',draftPath,post(staff,'suspended-draft',draftBody),403,'FORBIDDEN');
  await call('POST',adminDecision,post(adminContext,'phase04-reactivate',{action:'REACTIVATE',reason:'Show catalog'}),200);
  assert.deepEqual(await call('GET',catalog+'/'+version.id,{},200),next);

  assert.equal((await call('PATCH',membersPath+'/'+joined.id,post(ownerContext,'revoke',{status:'REVOKED'}),200)).status,'REVOKED');
  await call('GET','/auth/session',staff,401,'UNAUTHENTICATED');
  await call('POST',draftPath,post(staff,'revoked-draft',draftBody),401,'UNAUTHENTICATED');
  await call('POST','/auth/login',{body:acceptInput.credentials},403,'FORBIDDEN');
  console.log(`PASS Phase 04 · membership/replay/revocation, tenant isolation, concurrent publish, draft/suspended visibility, public filters · package ${next.id} version ${next.packageVersionId}`);
}
