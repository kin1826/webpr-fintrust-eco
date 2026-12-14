import { createHash, randomBytes } from 'node:crypto';
import { proofOperation, proofVersion } from './blockchain-proof-v03.mjs';
import { first, transaction } from './phase04-db.mjs';

export function lookupRoundDigest({ round, decision_fingerprint: fingerprint, outcome, reason_codes: reasons }, salt) {
  if (![1, 2].includes(round) || !/^[0-9a-f]{64}$/.test(fingerprint) || salt.length !== 32
    || !['CONTRACT_PASS','CONTRACT_FAIL','DATA_REQUIRED'].includes(outcome) || !Array.isArray(reasons)) {
    throw new Error('Invalid lookup round proof input');
  }
  return createHash('sha256')
    .update('fintrust/lookup-round-proof/v2\0')
    .update(salt)
    .update(Buffer.from([round]))
    .update(Buffer.from(fingerprint, 'hex'))
    .update(JSON.stringify([outcome,reasons]), 'utf8')
    .digest();
}

export async function enqueueLookupRoundProofs(pool, target, limit = 20) {
  return transaction(pool, async db => {
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended('fintrust.lookup-round-proof.v1',0))");
    const { rows } = await db.query(`SELECT r.application_id,r.round,r.decision_fingerprint,r.outcome,r.reason_codes
      FROM fintrust.lending_lookup_rounds r
      WHERE NOT EXISTS (
        SELECT 1 FROM fintrust.blockchain_proofs p
        WHERE (p.application_id,p.lookup_round)=(r.application_id,r.round)
      )
      ORDER BY r.created_at,r.application_id,r.round LIMIT $1`, [limit]);
    for (const round of rows) {
      const salt = randomBytes(32);
      const digest = lookupRoundDigest(round, salt);
      const job = await first(db, `INSERT INTO fintrust.outbox_jobs(application_id,event_key,operation)
        VALUES($1,$2,$3) RETURNING id`, [round.application_id, `lookup-round:${round.application_id}:${round.round}`, proofOperation]);
      await db.query(`INSERT INTO fintrust.blockchain_proofs
        (application_id,proof_version,proof_ref,snapshot,salt,digest,network,contract_id,job_id,lookup_round)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [round.application_id, proofVersion, randomBytes(32), {kind:'LOOKUP_ROUND',round:round.round,digestVersion:2},
        salt, digest, target.network, target.contractId, job.id, round.round]);
    }
    return rows.length;
  });
}

// Only generic (random reference, version, salted digest) arguments reach the
// existing proof adapter. Its worker handles broadcast and confirmed readback.
export function startLookupProofOutbox(pool, target) {
  let active = Promise.resolve();
  let stopping = false;
  let timer;

  function tick() {
    active = enqueueLookupRoundProofs(pool, target)
      .catch(error => console.error('FinTrust lookup proof outbox:', error.code ?? error.name))
      .finally(() => { if (!stopping) timer = setTimeout(tick, 1000); });
  }

  tick();
  return async () => {
    stopping = true;
    clearTimeout(timer);
    await active;
  };
}
