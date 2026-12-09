import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function smokePhase05({ send, sqlAdmin, borrowerLogin, borrowerCredentials, otherCredentials, ownerContext, restartApi }) {
  const root = '/borrower';
  const view = root+'/onboarding';
  const score = root+'/score';
  const identity = root+'/identity/verify';
  const consents = root+'/consents';
  const consentInput = {purpose:'BANK_READ',recipientOrganizationId:null,policyVersion:'DEMO-1',scopes:['balances','transactions']};
  async function call(method,path,options,status=200,code) {
    const result = await send(method,path,options);
    assert.equal(result.status,status,`${method} ${path}: ${result.json.error?.code || 'ok'}`);
    if (code) assert.equal(result.json.error?.code,code);
    return result.json.data;
  }
  const own = { token: borrowerLogin.token };
  const actor = borrowerLogin.session.userId;
  const otherLogin = await call('POST','/auth/login',{body:otherCredentials});
  const other = { token:otherLogin.token };
  const request = (context,requestKey,body) => ({...context,requestKey,body});
  const get = (path,context) => call('GET',path,context);
  const post = (path,context,key,body,status,code) => call('POST',path,request(context,key,body),status,code);
  const noScore = {score:null,readiness:'INSUFFICIENT_DATA',assessedAt:null,band:null,
    snapshotId:null,modelVersion:null,assessmentId:null,engineSource:null};
  const empty = {identityStatus:'UNVERIFIED',consentStatus:'MISSING',syncStatus:'NOT_SYNCED',accounts:[]};

  await call('GET',view,{},401,'UNAUTHENTICATED');
  await call('GET',view,ownerContext,403,'FORBIDDEN');
  await call('GET',score,ownerContext,403,'FORBIDDEN');
  await post(identity,ownerContext,null,{scenario:'PASS'},403,'FORBIDDEN');
  await post(consents,ownerContext,'wrong-role',consentInput,403,'FORBIDDEN');
  assert.deepEqual(await get(view,own),empty);
  assert.deepEqual(await get(score,own),noScore);
  await post(consents,own,'before-id',consentInput,422,'PRECONDITION_FAILED');
  const retry = await post(identity,own,null,{scenario:'RETRY'});
  assert.deepEqual(retry,{...empty,identityStatus:'RETRY_REQUIRED'});
  assert.deepEqual(await post(identity,own,null,{scenario:'RETRY'}),retry);
  const passes = await Promise.all(Array.from({length:3},()=>post(identity,own,null,{scenario:'PASS'})));
  assert.deepEqual(passes[0],passes[1]);
  assert.deepEqual(passes[0],passes[2]);
  const verified = passes[0];
  assert.equal(verified.identityStatus,'VERIFIED');
  assert.equal(verified.accounts.length,1);
  assert.deepEqual(await post(identity,own,null,{scenario:'RETRY'}),verified);
  assert.deepEqual(await get(view,other),empty);

  const accountId = verified.accounts[0].id;
  const link = id => `${root}/bank-accounts/${id}/link`;
  await post(link(accountId),own,'missing-consent-id',{consentId:randomUUID(),primary:true},404,'NOT_FOUND');
  await post(link(accountId),own,'missing-consent',{primary:true},422,'VALIDATION');
  await post(consents,own,'wrong-policy',{...consentInput,policyVersion:'unapproved'},422,'VALIDATION');
  await post(consents,own,null,consentInput,422,'VALIDATION');
  assert.equal(sqlAdmin(`SELECT count(*) FROM fintrust.financial_snapshots WHERE borrower_id='${actor}'`).trim(),'0');

  const [a,b,c] = await Promise.all([
    post(consents,own,'consent-a',consentInput),
    post(consents,own,'consent-a',consentInput),
    post(consents,own,'consent-b',{...consentInput,scopes:['transactions','balances']})
  ]);
  assert.deepEqual(a,b);
  assert.deepEqual(a,c);
  assert.equal((await get(view,own)).consentStatus,'ACTIVE');

  const otherAccount = (await post(identity,other,null,{scenario:'PASS'})).accounts[0].id;
  const foreign = await post(consents,other,'other-consent',consentInput);
  await post(link(otherAccount),own,'foreign-account',{consentId:a.id,primary:true},404,'NOT_FOUND');
  await post(link(accountId),own,'foreign-consent',{consentId:foreign.id,primary:true},404,'NOT_FOUND');
  await post(link(accountId),ownerContext,'forbidden-link',{consentId:a.id,primary:true},403,'FORBIDDEN');
  const input = {consentId:a.id,primary:true};
  const results = await Promise.all([
    post(link(accountId),own,'link-a',input),
    post(link(accountId),own,'link-a',input),
    post(link(accountId),own,'link-b',input)
  ]);
  const linked = results[0];
  assert.deepEqual(linked,results[1]);
  assert.deepEqual(linked,results[2]);
  assert.equal(linked.syncStatus,'SYNCED');
  assert.equal(linked.accounts[0].linked,true);
  assert.equal(linked.accounts[0].primary,true);
  await post(link(accountId),own,'link-a',{...input,primary:false},409,'IDEMPOTENCY_CONFLICT');
  assert.equal((await get(score,own)).score,82);
  assert.deepEqual(await get(score,other),noScore);
  assert.equal((await get(view,other)).syncStatus,'NOT_SYNCED');

  sqlAdmin(`UPDATE fintrust.consents SET granted_at=now()-interval '32 days',expires_at=now()-interval '1 day' WHERE id='${a.id}'`);
  await post(link(accountId),own,'link-a',input,422,'PRECONDITION_FAILED');
  assert.equal((await get(view,own)).consentStatus,'EXPIRED');
  const renewed = await post(consents,own,'consent-renew',consentInput);
  assert.notEqual(renewed.id,a.id);
  await post(link(accountId),own,'retry-renewed',{consentId:renewed.id,primary:true});
  sqlAdmin(`UPDATE fintrust.consents SET revoked_at=now() WHERE id='${renewed.id}'`);
  assert.equal((await get(view,own)).consentStatus,'REVOKED');
  await post(link(accountId),own,'revoked-consent',{consentId:renewed.id,primary:true},422,'PRECONDITION_FAILED');

  sqlAdmin(`
    SET ROLE fintrust_runtime;
    DO $$
    BEGIN
      BEGIN
        INSERT INTO fintrust.financial_snapshots
           (borrower_id, source_version, captured_at, synthetic_inputs, bank_account_id, bank_read_consent_id)
        VALUES ('${actor}', 'mock-bank-v1:${accountId}', now(), '{}', '${accountId}', '${renewed.id}')
        ON CONFLICT (borrower_id,source_version) DO NOTHING;
        RAISE EXCEPTION 'Expected DB to reject snapshot with revoked consent';
      EXCEPTION WHEN check_violation THEN
        IF SQLERRM <> 'Active mock bank consent is required before snapshot' THEN RAISE; END IF;
      END;
    END $$;
  `);

  const dbResult = sqlAdmin(`
    SELECT (SELECT count(*) FROM fintrust.bank_accounts WHERE borrower_id='${actor}')||'|'||
           (SELECT count(*) FROM fintrust.consents WHERE borrower_id='${actor}')||'|'||
           (SELECT count(*) FROM fintrust.financial_snapshots s JOIN fintrust.consents c ON c.id=s.bank_read_consent_id
            WHERE s.borrower_id='${actor}' AND s.bank_account_id='${accountId}' AND c.id='${a.id}')||'|'||
           (SELECT count(*) FROM fintrust.fhs_assessments WHERE borrower_id='${actor}')||'|'||
           (SELECT count(*) FROM fintrust.audit_events WHERE actor_user_id='${actor}' AND action='MOCK_BANK_SNAPSHOT_CAPTURED')
  `).trim();
  assert.equal(dbResult,'1|2|1|1|1');

  await restartApi();
  const afterRestart = await get(view,own);
  assert.equal(afterRestart.syncStatus,'SYNCED');
  assert.equal(afterRestart.accounts[0].id,accountId);
  assert.equal(afterRestart.consentStatus,'REVOKED');
  assert.equal((await get(score,own)).score,82);
  await call('POST','/auth/logout',own);
  await call('GET',view,own,401,'UNAUTHENTICATED');
  const loggedAgain = await call('POST','/auth/login',{body:borrowerCredentials});
  assert.deepEqual(await get(view,{token:loggedAgain.token}),afterRestart);
  console.log(`PASS Phase 05 · CCCD retry/PASS, consent before sync, expiry/revocation, ownership, concurrent retries, synthetic FHS, API restart · ${dbResult} accounts:consents:snapshots:assessments:snapshotAudit`);
}
