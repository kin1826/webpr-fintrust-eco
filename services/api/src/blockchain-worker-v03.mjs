import { first, transaction } from './phase04-db.mjs';
import { proofOperation } from './blockchain-proof-v03.mjs';

const maximumAttempts = 24;
const leaseSeconds = 90;

function claim(pool, { network, contractId }) {
  return transaction(pool, async db => {
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`${proofOperation}:${network}:${contractId}`]);
    // Keep one unresolved write in flight per target to avoid competing for a Stellar sequence.
    const next = await first(db, `SELECT j.id FROM fintrust.outbox_jobs j
      JOIN fintrust.blockchain_proofs p ON p.job_id=j.id
      WHERE j.operation=$1 AND p.network=$2 AND p.contract_id=$3 AND p.status='PENDING'
        AND j.status IN ('PENDING','RUNNING','RETRY')
      ORDER BY (j.status='RUNNING') DESC, (p.tx_envelope IS NOT NULL) DESC, j.available_at, j.id LIMIT 1`,
    [proofOperation, network, contractId]);
    if (!next) return null;
    const job = await first(db, `UPDATE fintrust.outbox_jobs SET status='RUNNING', attempts=attempts+1,
        lease_until=clock_timestamp()+$2*interval '1 second'
      WHERE id=$1 AND available_at<=clock_timestamp()
        AND (status IN ('PENDING','RETRY') OR (status='RUNNING' AND lease_until<=clock_timestamp())) RETURNING attempts`,
    [next.id, leaseSeconds]);
    if (!job) return null;
    const proof = await first(db, 'SELECT * FROM fintrust.blockchain_proofs WHERE job_id=$1', [next.id]);
    return { ...proof, attempts: job.attempts };
  });
}

function withLease(pool, proof, update) {
  return transaction(pool, async db => {
    const held = await first(db, `SELECT id FROM fintrust.outbox_jobs WHERE id=$1 AND attempts=$2
      AND status='RUNNING' AND lease_until>clock_timestamp() FOR UPDATE`, [proof.job_id, proof.attempts]);
    if (!held) return false;
    await update(db);
    return true;
  });
}

function checkpoint(pool, proof, signed) {
  return withLease(pool, proof, async db => {
    await db.query(`UPDATE fintrust.blockchain_proofs SET
      tx_hash=$2, tx_envelope=$3, tx_valid_from=$4, tx_valid_until=$5 WHERE job_id=$1`,
    [proof.job_id, signed.hash, signed.envelope, signed.validFrom, signed.validUntil]);
    await renewLease(db, proof);
  });
}

function renewLease(db, proof) {
  return db.query(`UPDATE fintrust.outbox_jobs SET lease_until=clock_timestamp()+$2*interval '1 second' WHERE id=$1`,
    [proof.job_id, leaseSeconds]);
}

function finish(pool, proof, { ledger, error, retry = false, clearEnvelope = false }) {
  const pending = retry && proof.attempts < maximumAttempts;
  const status = ledger ? 'CONFIRMED' : pending ? 'PENDING' : 'FAILED';
  const jobStatus = ledger ? 'DONE' : pending ? 'RETRY' : 'DEAD';
  const delay = Math.min(30, 2 ** Math.min(proof.attempts, 5));
  return withLease(pool, proof, async db => {
    await db.query(`UPDATE fintrust.blockchain_proofs SET status=$2, ledger=$3,
        confirmed_at=CASE WHEN $2='CONFIRMED' THEN clock_timestamp() END, last_error=$4,
        tx_envelope=CASE WHEN $5 THEN NULL ELSE tx_envelope END,
        tx_valid_from=CASE WHEN $5 THEN NULL ELSE tx_valid_from END,
        tx_valid_until=CASE WHEN $5 THEN NULL ELSE tx_valid_until END WHERE job_id=$1`,
    [proof.job_id, status, ledger ?? null, error ?? null, Boolean(ledger || (pending && clearEnvelope))]);
    await db.query(`UPDATE fintrust.outbox_jobs SET status=$2,
      available_at=clock_timestamp()+$3*interval '1 second', lease_until=NULL WHERE id=$1`,
    [proof.job_id, jobStatus, delay]);
  });
}

async function reconcile(pool, proof, adapter) {
  const tx = await adapter.getTransaction(proof.tx_hash);
  if (tx.status === 'FAILED') return finish(pool, proof, { error: 'TRANSACTION_FAILED' });
  if (tx.status === 'SUCCESS') {
    if (!Number.isSafeInteger(tx.ledger) || tx.ledger <= 0) throw new Error('Successful transaction is missing its ledger');
    const digest = await adapter.read(proof);
    if (!digest) return finish(pool, proof, { error: 'READBACK_MISSING', retry: true });
    if (!proof.digest.equals(digest)) return finish(pool, proof, { error: 'DIGEST_MISMATCH' });
    return finish(pool, proof, { ledger: tx.ledger });
  }
  if (tx.status !== 'NOT_FOUND' || !Number.isSafeInteger(tx.latestCloseTime) || tx.latestCloseTime <= 0) {
    throw new Error('Unexpected transaction status or ledger time');
  }

  if (tx.latestCloseTime > Number(proof.tx_valid_until)) {
    const existing = await adapter.read(proof);
    if (existing) return finish(pool, proof, { error: proof.digest.equals(existing) ? 'TX_HISTORY_UNAVAILABLE' : 'DIGEST_MISMATCH' });
    if (!Number.isSafeInteger(tx.oldestCloseTime) || tx.oldestCloseTime <= 0 || tx.oldestCloseTime > Number(proof.tx_valid_from)) {
      return finish(pool, proof, { error: 'TX_HISTORY_UNAVAILABLE' });
    }
    return finish(pool, proof, { error: 'TRANSACTION_EXPIRED', retry: true, clearEnvelope: true });
  }
  if (proof.attempts > maximumAttempts) return finish(pool, proof, { error: 'RETRY_LIMIT' });
  // Re-submit the exact signed transaction when the RPC has not indexed it yet.
  if (!await withLease(pool, proof, db => renewLease(db, proof))) return;
  await adapter.send(proof.tx_envelope, proof.tx_hash);
  return finish(pool, proof, { error: 'TRANSACTION_PENDING', retry: true });
}

export async function processProof(pool, target, adapter) {
  const proof = await claim(pool, target);
  if (!proof) return false;
  let action = 'RECONCILE';
  try {
    if (proof.tx_envelope) {
      await reconcile(pool, proof, adapter);
    } else if (proof.attempts > maximumAttempts) {
      await finish(pool, proof, { error: 'RETRY_LIMIT' });
    } else {
      action = 'PREPARE';
      const signed = await adapter.prepare(proof);
      action = 'CHECKPOINT';
      if (await checkpoint(pool, proof, signed)) {
        action = 'BROADCAST';
        await adapter.send(signed.envelope, signed.hash);
        await finish(pool, proof, { error: 'TRANSACTION_PENDING', retry: true });
      }
    }
  } catch {
    await finish(pool, proof, { error: `${action}_UNAVAILABLE`, retry: true });
  }
  return true;
}

export function startProofWorker(pool, target, adapter) {
  let active = Promise.resolve();
  let stopping = false;
  let timer;
  function tick() {
    active = processProof(pool, target, adapter)
      .catch(() => console.error('FinTrust blockchain worker could not access its queue.'))
      .finally(() => { if (!stopping) timer = setTimeout(tick, 1000); });
  }
  tick();
  return async () => {
    stopping = true;
    clearTimeout(timer);
    await active;
  };
}
