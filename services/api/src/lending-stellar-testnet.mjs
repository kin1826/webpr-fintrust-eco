import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Account, BASE_FEE, Contract, Keypair, Networks, StrKey, TransactionBuilder, rpc, xdr } from '@stellar/stellar-sdk';
import { bytes, decodeReceipt, encodePolicy, encodePolicyRef, encodeRequest, hasDtiRequest, lookupFingerprint,
  opaqueRef, policyProjection, u32, u64 } from './lending-wire.mjs';
import { first } from './phase04-db.mjs';
import { lendingTestnetFixtures } from './lending-testnet-fixtures.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');

export function createLendingStellarTestnet(pool, env) {
  const contractId=env.FINTRUST_LENDING_TESTNET_CONTRACT_ID;
  if (!StrKey.isValidContract(contractId ?? '')) throw Error('Configure the LendingRules Testnet contract address.');
  let signer;
  try { signer=Keypair.fromSecret(env.FINTRUST_LENDING_TESTNET_SIGNER_SECRET ?? ''); }
  catch { throw Error('Configure a dedicated LendingRules Testnet signer.'); }
  const allowedFixtures=lendingTestnetFixtures(env);
  const address=signer.publicKey();
  const deploymentRef='stellar-testnet:'+contractId;
  const endpoint=new URL(env.FINTRUST_STELLAR_RPC_URL ?? 'https://soroban-testnet.stellar.org');
  assert.ok(endpoint.protocol==='https:' && !endpoint.username && !endpoint.password);
  const server=new rpc.Server(endpoint.href,{timeout:5000});
  const contract=new Contract(contractId);
  const network=async()=>assert.equal((await server.getNetwork()).passphrase,Networks.TESTNET);
  const build=(source,method,args,from,to)=>new TransactionBuilder(source,{fee:BASE_FEE,networkPassphrase:Networks.TESTNET})
    .addOperation(contract.call(method,...args)).setTimebounds(from,to).build();
  let checkedNetwork;
  const ensureNetwork=()=>checkedNetwork ??= network().catch(error=>{checkedNetwork=null; throw error;});

  async function read(method,args) {
    await ensureNetwork();
    const now=Math.floor(Date.now()/1000);
    const result=await server.simulateTransaction(build(new Account(address,'0'),method,args,now-10,now+60));
    if (!rpc.Api.isSimulationSuccess(result) || !result.result) throw Error('RPC_READ_UNAVAILABLE');
    return result.result.retval;
  }

  async function submit(method,args,deadline) {
    await ensureNetwork();
    const key=digest(JSON.stringify([deploymentRef,method,args.map(arg=>arg.toXDR('base64'))]));
    const client=await pool.connect();
    try {
      // All writers sharing this signer and database serialize sequence allocation.
      await client.query('SELECT pg_advisory_lock(hashtext($1))',['fintrust:testnet:lending:'+address]);
      let tx=await first(client,'SELECT * FROM fintrust.lending_testnet_transactions WHERE operation_key=$1',[key]);
      if (tx) {
        const confirmed=await server.getTransaction(tx.tx_hash);
        if (confirmed.status==='SUCCESS') return {confirmed,hash:tx.tx_hash};
        if (confirmed.status==='FAILED' || (
          confirmed.status==='NOT_FOUND' && Number(confirmed.latestLedgerCloseTime)>Number(tx.valid_until)
          && Number(confirmed.oldestLedgerCloseTime)<=Number(tx.valid_from))) tx=null;
      }
      if (!tx) {
        const now=Math.floor(Date.now()/1000);
        const until=Math.min(now+75,deadline??Number.MAX_SAFE_INTEGER);
        if (until<=now+3) throw Error('SNAPSHOT_EXPIRED');
        const account=await server.getAccount(address);
        const signed=await server.prepareTransaction(build(account,method,args,now-10,until));
        signed.sign(signer);
        tx=await first(client,`INSERT INTO fintrust.lending_testnet_transactions
          VALUES($1,$2,$3,$4,$5) ON CONFLICT(operation_key) DO UPDATE SET tx_hash=excluded.tx_hash,
            envelope=excluded.envelope,valid_from=excluded.valid_from,valid_until=excluded.valid_until RETURNING *`,
        [key,Buffer.from(signed.hash()).toString('hex'),signed.toXDR(),now-10,until]);
      }
      const result=await server.sendTransaction(TransactionBuilder.fromXDR(tx.envelope,Networks.TESTNET));
      if (result.hash!==tx.tx_hash) throw Error('RPC_HASH_MISMATCH');
      const confirmed=await server.getTransaction(tx.tx_hash);
      if (confirmed.status!=='SUCCESS') throw Error('RPC_CONFIRMATION_PENDING');
      return {confirmed,hash:tx.tx_hash};
    } finally {
      try { await client.query('SELECT pg_advisory_unlock(hashtext($1))',['fintrust:testnet:lending:'+address]); }
      finally { client.release(); }
    }
  }

  return {
    deploymentRef,lookupDeploymentRef:deploymentRef,dtiDeploymentRef:deploymentRef,localOnly:false,
    async confirmPolicy(row) {
      const {ref,rules}=policyProjection(row);
      const encoded=encodePolicy(rules);
      const id=encodePolicyRef(ref);
      const dti=rules.max_projected_dti_bps!=null;
      const get=dti?'get_dti_policy':'get_policy';
      if ((await read(get,[id])).type==='scvVoid') {
        await submit(dti?'register_dti_policy':'register_policy',[id,encoded]);
      }
      assert.equal((await read(get,[id])).toXDR('base64'),encoded.toXDR('base64'));
    },
    async evaluateLookup(request,row) {
      if (row.bank_source!=='FINTRUST_SYNTHETIC_VN' || !allowedFixtures.has(row.borrower_fixture_key)
        || opaqueRef('borrower',row.borrower_id)!==request.borrower_ref) throw Error('TESTNET_SYNTHETIC_FIXTURE_REQUIRED');
      const {ref}=policyProjection(row);
      assert.deepEqual(request.policy_ref,ref);
      const borrower=bytes(request.borrower_ref);
      const revision=u64(request.snapshot.borrower_revision);
      const current=await read('get_borrower_revision',[borrower]);
      if (current.toXDR('base64')!==revision.toXDR('base64')) {
        await submit('sync_borrower_revision',[borrower,revision],Number(request.snapshot.expires_at));
      }
      const {confirmed,hash}=await submit(hasDtiRequest(request)?'evaluate_dti_lookup':'evaluate_lookup',
        [encodeRequest(request)],Number(request.snapshot.expires_at));
      const result=decodeReceipt(confirmed.returnValue.toXDR('base64'),{lookup:true});
      assert.equal(result.fingerprint,lookupFingerprint(request));
      const receipt=await read('get_lookup_decision',[bytes(request.application_ref),u32(request.attempt)]);
      assert.equal(receipt.toXDR('base64'),confirmed.returnValue.toXDR('base64'));
      const event=confirmed.events?.contractEventsXdr?.flat()?.find(event=>{
        const body=event.body.v0;
        return event.contractId && StrKey.encodeContract(event.contractId.toXdrObject())===contractId
          && body.topics[0]?.toXDR('base64')===xdr.ScVal.scvSymbol('lookup_round_recorded').toXDR('base64')
          && body.topics[1]?.toXDR('base64')===bytes(request.application_ref).toXDR('base64')
          && body.topics[2]?.toXDR('base64')===u32(request.attempt).toXDR('base64')
          && body.data.toXDR('base64')===receipt.toXDR('base64');
      });
      if (!event) throw Error('TESTNET_EVENT_NOT_CONFIRMED');
      return {...result,evidence:{network:'testnet',contractId,txHash:hash,ledger:confirmed.ledger,event:'lookup_round_recorded'}};
    }
  };
}
