import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import test from 'node:test';
import { Pool } from 'pg';
import { createApplicationsService } from '../src/applications-v02.mjs';
import { blockchainConfig, createMockProofAdapter } from '../src/blockchain-adapter-v03.mjs';
import { proofDigest, proofOperation } from '../src/blockchain-proof-v03.mjs';
import { processProof } from '../src/blockchain-worker-v03.mjs';
import { first } from '../src/phase04-db.mjs';

const fixture = {
  userId: '3992cd65-f6f0-5782-8f79-9b3f20709580', role: 'BORROWER',
  legacyId: 'fc37641b-9712-50e2-8f4c-e688e95a227a',
  packageVersionId: '8ff64106-220d-5552-a3fe-007319c0edda',
  payoutAccountId: '5b715635-5779-58f6-9ebf-f8d7e439ba7e'
};

test('proof v1 canonicalizes JSON keys and matches the documented SHA-256 vector', () => {
  const snapshot = { termMonths: 12, amountVnd: '12000000', packageVersion: 1, packageVersionId: fixture.packageVersionId };
  const salt = Buffer.from(Array.from({ length: 32 }, (_, i) => i));
  assert.equal(proofDigest(snapshot, salt).toString('hex'), '13c1e06cd7cc561e519ab94ba2654bc9ae2060dcc3f14c818cde9e79b876472a');
});

test('mock writes once for the same transaction, reads bytes and rejects conflicting data', async () => {
  const adapter = createMockProofAdapter();
  const proof = { proof_ref: Buffer.alloc(32, 1), proof_version: 1, digest: Buffer.alloc(32, 2) };
  const signed = await adapter.prepare(proof);
  await adapter.send(signed.envelope, signed.hash);
  await adapter.send(signed.envelope, signed.hash);
  assert.deepEqual(await adapter.getTransaction(signed.hash), { status: 'SUCCESS', ledger: 1 });
  const conflict = await adapter.prepare({ ...proof, digest: Buffer.alloc(32, 3) });
  await adapter.send(conflict.envelope, conflict.hash);
  assert.deepEqual(await adapter.getTransaction(conflict.hash), { status: 'FAILED' });
  assert.deepEqual(await adapter.read(proof), proof.digest);
});

const databaseUrl = process.env.FINTRUST_SMOKE_RUNTIME_URL;
const fixtureInput = () => ({
  packageVersionId: fixture.packageVersionId, payoutAccountId: fixture.payoutAccountId,
  amountVnd: randomInt(10000000, 100000000), termMonths: 12, consentPolicyVersion: 'DEMO-1'
});
test('runtime migration, atomic submission, repeat submit and worker confirmation', { skip: !databaseUrl }, async t => {
  const target = { ...blockchainConfig({ FINTRUST_BLOCKCHAIN_MODE: 'mock' }), contractId: `mock-${randomUUID()}` };
  const pool = new Pool({ connectionString: databaseUrl });
  t.after(() => pool.end());
  const role = await first(pool, 'SELECT current_user AS name');
  assert.equal(role.name, 'fintrust_runtime');
  const enabled = createApplicationsService(pool, target);
  assert.equal((await enabled.borrowerDetail(fixture, fixture.legacyId)).application.blockchainProof, null);
  const input = fixtureInput();
  const badTarget = createApplicationsService(pool, { network: 'invalid', contractId: target.contractId });
  const requestId = randomUUID();
  await assert.rejects(badTarget.submit(fixture, input, requestId), { code: '23514' });
  assert.equal(await first(pool, 'SELECT id FROM fintrust.applications WHERE borrower_id=$1 AND amount_vnd=$2',
    [fixture.userId, input.amountVnd]), undefined);
  const [submitted, repeat] = await Promise.all([enabled.submit(fixture, input, requestId), enabled.submit(fixture, input, requestId)]);
  assert.deepEqual(repeat, submitted);
  assert.equal(submitted.status, 'WAITING_FINTRUST_ADMIN');
  const proof = await first(pool, `SELECT p.*, j.attempts FROM fintrust.blockchain_proofs p JOIN fintrust.outbox_jobs j
    ON j.id=p.job_id WHERE p.application_id=$1 AND j.operation=$2`, [submitted.id, proofOperation]);
  assert.equal(proof.attempts, 0);
  assert.equal((await first(pool, 'SELECT count(*)::integer AS total FROM fintrust.outbox_jobs WHERE application_id=$1',
    [submitted.id])).total, 1);
  assert.deepEqual(proofDigest(proof.snapshot, proof.salt), proof.digest);
  assert.equal((await enabled.borrowerDetail(fixture, submitted.id)).application.blockchainProof.status, 'PENDING');
  const adapter = createMockProofAdapter();
  assert.equal(await processProof(pool, target, adapter), true);
  await pool.query('UPDATE fintrust.outbox_jobs SET available_at=now() WHERE id=$1', [proof.job_id]);
  assert.equal(await processProof(pool, target, adapter), true);
  const detail = (await enabled.borrowerDetail(fixture, submitted.id)).application;
  assert.equal(detail.blockchainProof.status, 'CONFIRMED');
  assert.match(detail.blockchainProof.txHash, /^[0-9a-f]{64}$/);
  assert.equal(detail.status, submitted.status);
  const disabled = createApplicationsService(pool);
  assert.equal((await disabled.borrowerDetail(fixture, submitted.id)).application.blockchainProof, undefined);
});

test('outbox recovers under lease contention, RPC ambiguity and history loss', { skip: !databaseUrl }, async t => {
  const pool = new Pool({ connectionString: databaseUrl });
  t.after(() => pool.end());
  async function enqueue() {
    const target = { network: 'mock', contractId: `mock-${randomUUID()}` };
    const app = await createApplicationsService(pool, target).submit(fixture, fixtureInput(), randomUUID());
    const state = () => first(pool, `SELECT p.status,p.tx_hash,p.tx_envelope,p.last_error,p.tx_valid_from,
      p.tx_valid_until,j.attempts,j.lease_until,j.status AS queue_state,j.available_at,j.id
      FROM fintrust.blockchain_proofs p JOIN fintrust.outbox_jobs j ON j.id=p.job_id WHERE p.application_id=$1`, [app.id]);
    const { id } = await state();
    const allowRetry = () => pool.query('UPDATE fintrust.outbox_jobs SET available_at=now() WHERE id=$1', [id]);
    return { target, state, id, allowRetry };
  }

  await t.test('a second worker waits for the lease and the stale worker cannot checkpoint or send', async () => {
    const { target, state, id } = await enqueue();
    const mock = createMockProofAdapter();
    let unblock;
    let signalEntered;
    const entered = new Promise(resolve => { signalEntered = resolve; });
    const release = new Promise(resolve => { unblock = resolve; });
    let staleBroadcasts = 0;
    const stale = processProof(pool, target, {
      ...mock,
      async prepare(proof) { signalEntered(); await release; return mock.prepare(proof); },
      async send() { staleBroadcasts++; }
    });
    try {
      await Promise.race([entered, stale.then(() => assert.fail('Worker did not reach prepare.'))]);
      assert.equal(await processProof(pool, target, mock), false);
      assert.equal((await state()).attempts, 1);
      await pool.query("UPDATE fintrust.outbox_jobs SET lease_until=now()-interval '1 second' WHERE id=$1", [id]);
      assert.equal(await processProof(pool, target, mock), true);
    } finally {
      unblock();
      await stale;
    }
    assert.equal(staleBroadcasts, 0);
    assert.equal((await state()).attempts, 2);
    assert.match((await state()).tx_hash, /^[0-9a-f]{64}$/);
  });

  await t.test('an ambiguous send checkpoints once, retries exact bytes only after lookup, and verifies readback', async () => {
    const { target, state, allowRetry } = await enqueue();
    const mock = createMockProofAdapter();
    let statusAvailable = false;
    let rpcAvailable = true;
    const operations = [];
    const adapter = {
      async prepare(proof) { operations.push('sign'); return mock.prepare(proof); },
      async send(envelope, hash) {
        operations.push(['send', hash, envelope]);
        await mock.send(envelope, hash);
        if (!statusAvailable) throw new Error('test RPC send response lost');
      },
      async getTransaction(hash) {
        operations.push(['lookup', hash]);
        if (!rpcAvailable) throw new Error('test RPC lookup unavailable');
        return statusAvailable ? mock.getTransaction(hash) : { status: 'NOT_FOUND', latestCloseTime: Math.floor(Date.now() / 1000) };
      },
      async read(proof) { operations.push('read'); return mock.read(proof); }
    };
    await processProof(pool, target, adapter);
    const firstAttempt = await state();
    assert.equal(firstAttempt.last_error, 'BROADCAST_UNAVAILABLE');
    assert.equal(firstAttempt.queue_state, 'RETRY');
    assert.ok(firstAttempt.available_at > new Date());
    assert.equal(await processProof(pool, target, adapter), false);
    const expectedSend = ['send', firstAttempt.tx_hash, firstAttempt.tx_envelope];
    const expectedLookup = ['lookup', firstAttempt.tx_hash];
    rpcAvailable = false;
    await allowRetry();
    await processProof(pool, target, adapter);
    assert.equal((await state()).last_error, 'RECONCILE_UNAVAILABLE');
    assert.deepEqual(operations, ['sign', expectedSend, expectedLookup]);
    rpcAvailable = true;
    await allowRetry();
    await processProof(pool, target, adapter);
    assert.deepEqual(operations, ['sign', expectedSend, expectedLookup, expectedLookup, expectedSend]);
    statusAvailable = true;
    await allowRetry();
    await processProof(pool, target, adapter);
    assert.deepEqual(operations.slice(-2), [expectedLookup, 'read']);
    assert.equal((await state()).status, 'CONFIRMED');
    assert.equal((await state()).tx_hash, firstAttempt.tx_hash);
  });

  for (const completeHistory of [true, false]) {
    await t.test(completeHistory ? 'replace only an expired envelope proven absent' : 'keep the hash if RPC history was pruned', async () => {
      const { target, state, allowRetry } = await enqueue();
      const mock = createMockProofAdapter();
      const operations = [];
      let sendAttempts = 0;
      const adapter = {
        async prepare(proof) { operations.push('sign'); return mock.prepare(proof); },
        async send() { operations.push('send'); sendAttempts++; },
        async getTransaction() {
          operations.push('lookup');
          const current = await state();
          return { status: 'NOT_FOUND', latestCloseTime: Number(current.tx_valid_until) + 1,
            oldestCloseTime: Number(current.tx_valid_from) + (completeHistory ? 0 : 1) };
        },
        async read() { operations.push('read'); return null; }
      };
      await processProof(pool, target, adapter);
      const saved = await state();
      await allowRetry();
      await processProof(pool, target, adapter);
      assert.deepEqual(operations, ['sign', 'send', 'lookup', 'read']);
      const reconciled = await state();
      assert.equal(reconciled.tx_hash, saved.tx_hash);
      assert.equal(reconciled.tx_envelope, completeHistory ? null : saved.tx_envelope);
      assert.equal(reconciled.status, completeHistory ? 'PENDING' : 'FAILED');
      await allowRetry();
      assert.equal(await processProof(pool, target, adapter), completeHistory);
      assert.equal(sendAttempts, completeHistory ? 2 : 1);
    });
  }

  await t.test('retry budget is terminal and a crashed final attempt never signs again', async () => {
    const { target, state, id } = await enqueue();
    await pool.query(`UPDATE fintrust.outbox_jobs SET attempts=24, status='RUNNING',
      lease_until=now()-interval '1 second' WHERE id=$1`, [id]);
    let signed = 0;
    await processProof(pool, target, { async prepare() { signed++; } });
    assert.equal(signed, 0);
    const exhausted = await state();
    assert.equal(exhausted.status, 'FAILED');
    assert.equal(exhausted.queue_state, 'DEAD');
    assert.equal(exhausted.last_error, 'RETRY_LIMIT');
  });
});

test('proof DTO follows borrower, tenant, staff assignment and admin scope', { skip: !databaseUrl }, async t => {
  const pool = new Pool({ connectionString: databaseUrl });
  t.after(() => pool.end());
  const target = { network: 'mock', contractId: `mock-${randomUUID()}` };
  const apps = createApplicationsService(pool, target);
  const owner = { role: 'LENDER_OWNER', userId: '78286032-a7a6-50a7-89e7-641596aa095d',
    organizationId: '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6' };
  const staff = { ...owner, role: 'LENDER_STAFF', userId: 'ea8afba7-d672-58ff-b84a-f29cb96f3c51' };
  const manager = { ...owner, role: 'LENDER_MANAGER', userId: '5d4d9410-305e-5dcb-90ca-277e7f6f5a7b' };
  const admin = { role: 'PLATFORM_ADMIN', userId: '55aeadd0-3095-5b80-8744-9ba9c07c9370' };
  const { id } = await apps.submit(fixture, fixtureInput(), randomUUID());
  const denied = { status: 404, code: 'NOT_FOUND' };
  await assert.rejects(apps.borrowerDetail({ ...fixture, userId: '07c8c57e-b44a-530e-b4ea-ba1607f59330' }, id), denied);
  await assert.rejects(apps.lenderDetail({ role: 'LENDER_OWNER', userId: '58fffec9-f288-590d-ac06-512b4ae8caba',
    organizationId: '9c0c6aeb-23ce-5189-8530-f87d1ea6485f' }, id), denied);
  await assert.rejects(apps.lenderDetail(staff, id), denied);
  const unscopeDetail = await apps.adminDetail({ ...admin, userId: randomUUID() }, id);
  assert.deepEqual(Object.keys(unscopeDetail).sort(), ['audit', 'id', 'status', 'submittedAt']);
  assert.equal((await apps.borrowerDetail(fixture, fixture.legacyId)).application.blockchainProof, null);
  assert.equal((await apps.lenderDetail(owner, fixture.legacyId)).blockchainProof, null);
  assert.equal((await apps.adminDetail(admin, fixture.legacyId)).blockchainProof, null);

  await apps.assign(owner, id, { memberId: '30207c86-9e6c-53b4-a8e5-134209517589' });
  async function proofForAll(applicationId) {
    const expected = (await apps.borrowerDetail(fixture, applicationId)).application.blockchainProof;
    for (const lender of [owner, manager, staff]) {
      assert.deepEqual((await apps.lenderDetail(lender, applicationId)).blockchainProof, expected);
    }
    assert.deepEqual((await apps.adminDetail(admin, applicationId)).blockchainProof, expected);
    assert.deepEqual(Object.keys(expected).sort(), ['confirmedAt', 'contractId', 'network', 'status', 'txHash']);
    return expected;
  }
  assert.deepEqual(await proofForAll(id), { status: 'PENDING', ...target, txHash: null, confirmedAt: null });
  const mock = createMockProofAdapter();
  await processProof(pool, target, mock);
  await pool.query('UPDATE fintrust.outbox_jobs SET available_at=now() WHERE application_id=$1 AND operation=$2', [id, proofOperation]);
  await processProof(pool, target, mock);
  const confirmed = await proofForAll(id);
  assert.equal(confirmed.status, 'CONFIRMED');
  assert.match(confirmed.txHash, /^[0-9a-f]{64}$/);
  assert.equal(new Date(confirmed.confirmedAt).toISOString(), confirmed.confirmedAt);

  const failure = await apps.submit(fixture, fixtureInput(), randomUUID());
  await apps.assign(owner, failure.id, { memberId: '30207c86-9e6c-53b4-a8e5-134209517589' });
  await processProof(pool, target, mock);
  await pool.query('UPDATE fintrust.outbox_jobs SET available_at=now() WHERE application_id=$1 AND operation=$2',
    [failure.id, proofOperation]);
  await processProof(pool, target, { ...mock, async getTransaction() { return { status: 'FAILED' }; } });
  const failed = await proofForAll(failure.id);
  assert.equal(failed.status, 'FAILED');
  assert.match(failed.txHash, /^[0-9a-f]{64}$/);
  assert.equal(failed.confirmedAt, null);
  await assert.rejects(pool.query('UPDATE fintrust.blockchain_proofs SET digest=digest WHERE application_id=$1', [id]),
    { code: '42501' });
});
