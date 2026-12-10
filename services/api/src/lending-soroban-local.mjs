import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { xdr } from '@stellar/stellar-sdk';
import { bytes,decodeReceipt,encodePolicy,encodePolicyRef,encodeRequest,lendingErrorCodes,policyProjection,u32,u64 } from './lending-wire.mjs';

const call = (fn,args,auth,ledgerTime) => ({
  function:fn,args:args.map(arg=>arg.toXDR('base64')),auth,ledger_time:ledgerTime
});

function runSequence(runner,wasm,calls) {
  return new Promise((resolve,reject)=>{
    const signal=AbortSignal.timeout(7000);
    const child=spawn(runner,[wasm],{stdio:['pipe','pipe','ignore'],env:{},signal});
    const chunks=[];
    let total=0;
    child.stdout.on('data',bytes=>{
      total+=bytes.length;
      if (total>1024*1024) child.kill('SIGKILL');
      else chunks.push(bytes);
    });
    child.once('error',reject);
    child.stdin.on('error',reject);
    child.once('close',code=>{
      if (code!==0) return reject(Error('SOROBAN_LOCAL_UNAVAILABLE'));
      try {
        const results=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        assert.equal(results.length,calls.length);
        for (const result of results) {
          const val=xdr.ScVal.fromXDR(result.result_xdr,'base64');
          if (val.type==='scvError') throw Error(lendingErrorCodes[val.error.contractCode] ?? 'SOROBAN_HOST_ERROR');
        }
        resolve(results);
      } catch(error) { reject(error); }
    });
    child.stdin.end(JSON.stringify(calls));
  });
}

// Each process uses a clean Soroban host. Policy, revision, evaluation, replay
// and lookup run in one instance. The worker pins the received decision in SQL.
export function createLendingSorobanLocal(env) {
  const runner=env.FINTRUST_LENDING_RUNNER ?? '';
  const wasm=env.FINTRUST_LENDING_WASM ?? '';
  if (!isAbsolute(runner) || !isAbsolute(wasm)) throw Error('Set absolute LendingRules runner and WASM paths.');
  const digest=createHash('sha256').update(readFileSync(wasm)).digest('hex');
  const policies=new Map();
  const decisions=new Map();
  const policyCalls = ({ref,rules}) => [call('register_policy',[encodePolicyRef(ref),encodePolicy(rules)],'policy_writer'),
    call('get_policy',[encodePolicyRef(ref)])];

  return {
    deploymentRef:'soroban-local:'+digest,
    localOnly:true,
    async confirmPolicy(row) {
      const policy=policyProjection(row);
      const [,readback]=await runSequence(runner,wasm,policyCalls(policy));
      assert.equal(readback.result_xdr,encodePolicy(policy.rules).toXDR('base64'));
      policies.set(JSON.stringify(policy.ref),policy);
    },
    async syncRevision() {
      // The runner starts a fresh host. The authenticated sync and lookup
      // occur in the evaluation sequence below before evaluate.
    },
    async readDecision(req) {
      const key=req.application_ref+':'+req.attempt;
      const decision=decisions.get(key) ?? null;
      decisions.delete(key);
      return decision;
    },
    async evaluate(req,row) {
      const policy=policies.get(JSON.stringify(req.policy_ref)) ?? policyProjection(row);
      assert.deepEqual(policy.ref,req.policy_ref);
      const time=req.snapshot.issued_at;
      const revision=u64(req.snapshot.borrower_revision);
      const ref=bytes(req.borrower_ref);
      const decisionArgs=[bytes(req.application_ref),u32(req.attempt)];
      const request=encodeRequest(req);
      const result=await runSequence(runner,wasm,[
        ...policyCalls(policy),
        call('sync_borrower_revision',[ref,revision],'revision_writer',time),
        call('get_borrower_revision',[ref]),
        call('get_decision',decisionArgs),
        call('evaluate',[request],'evaluator'),
        call('evaluate',[request],'evaluator'),
        call('get_decision',decisionArgs)
      ]);
      assert.equal(result[1].result_xdr,encodePolicy(policy.rules).toXDR('base64'));
      assert.equal(result[3].result_xdr,revision.toXDR('base64'));
      assert.deepEqual(decodeReceipt(result[4].result_xdr),{missing:true});
      const decision=decodeReceipt(result[7].result_xdr);
      assert.equal(result[5].result_xdr,result[7].result_xdr);
      assert.equal(result[6].result_xdr,result[7].result_xdr);
      assert.deepEqual(result[4].events_xdr,[]);
      assert.equal(result[5].events_xdr.length,1);
      assert.deepEqual(result[6].events_xdr,[]);
      assert.deepEqual(result[7].events_xdr,[]);
      const event = xdr.ContractEvent.fromXDR(result[5].events_xdr[0],'base64').toJSON();
      assert.equal(event.type,'contract');
      assert.deepEqual(event.body.v0.topics,
        [xdr.ScVal.scvSymbol('decision_recorded'),...decisionArgs].map(topic=>topic.toJSON()));
      assert.deepEqual(event.body.v0.data,xdr.ScVal.fromXDR(result[5].result_xdr,'base64').toJSON());
      decisions.set(req.application_ref+':'+req.attempt,decision);
      return decision;
    }
  };
}
