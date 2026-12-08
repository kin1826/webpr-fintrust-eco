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
test('runtime migration, atomic submission, repeat submit and worker confirmation', { skip: !databaseUrl }, async t => {
  const target = { ...blockchainConfig({ FINTRUST_BLOCKCHAIN_MODE: 'mock' }), contractId: `mock-${randomUUID()}` };
  const pool = new Pool({ connectionString: databaseUrl });
  t.after(() => pool.end());
  const role = await first(pool, 'SELECT current_user AS name');
  assert.equal(role.name, 'fintrust_runtime');
  const enabled = createApplicationsService(pool, target);
  assert.equal((await enabled.borrowerDetail(fixture, fixture.legacyId)).application.blockchainProof, null);
  const input = {
    packageVersionId: fixture.packageVersionId, payoutAccountId: fixture.payoutAccountId,
    amountVnd: randomInt(10000000, 100000000), termMonths: 12
  };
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
