import { createHash, randomBytes } from 'node:crypto';
import { first, transaction } from './phase04-db.mjs';

export const proofOperation = 'blockchain.record_proof.v1';
export const proofVersion = 1;
const domain = Buffer.from('fintrust:loan-proof:v1\0', 'utf8');

export function proofDigest(snapshot, salt) {
  const { packageVersionId, packageVersion, amountVnd, termMonths } = snapshot;
  const canonical = JSON.stringify({ packageVersionId, packageVersion, amountVnd, termMonths });
  return createHash('sha256').update(domain).update(salt).update(canonical, 'utf8').digest();
}

export async function enqueueProof(db, config, applicationId, offer, amountVnd, termMonths) {
  const snapshot = {
    packageVersionId: offer.id,
    packageVersion: offer.version_no,
    amountVnd: String(amountVnd),
    termMonths
  };
  const salt = randomBytes(32);
  const digest = proofDigest(snapshot, salt);
  const job = await first(db, `INSERT INTO fintrust.outbox_jobs (application_id, event_key, operation)
    VALUES ($1, $2, $3) RETURNING id`, [applicationId, `${proofOperation}:${applicationId}`, proofOperation]);
  await db.query(`INSERT INTO fintrust.blockchain_proofs
    (application_id, proof_version, proof_ref, snapshot, salt, digest, network, contract_id, job_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
  [applicationId, proofVersion, randomBytes(32), snapshot, salt, digest, config.network, config.contractId, job.id]);
}

export async function enqueueExceptionProof(db, config, applicationId) {
  const record=await first(db,`SELECT e.policy_id,e.borrower_revision,e.failed_rules,d.decided_at,d.reason,d.actor_id
    FROM fintrust.lending_exception_decisions e JOIN fintrust.admin_decisions d USING(application_id)
    WHERE e.application_id=$1`,[applicationId]);
  if (!record) return;
  const salt=randomBytes(32);
  const digest=createHash('sha256').update('fintrust:lending-exception:v1\0').update(salt)
    .update(JSON.stringify([applicationId,record.policy_id,record.borrower_revision,record.failed_rules,
      record.decided_at.toISOString(),record.reason,record.actor_id])).digest();
  const job=await first(db,`INSERT INTO fintrust.outbox_jobs(application_id,event_key,operation)
    VALUES($1,$2,$3) RETURNING id`,[applicationId,`lending-exception:${applicationId}`,proofOperation]);
  await db.query(`INSERT INTO fintrust.blockchain_proofs
    (application_id,proof_version,proof_ref,snapshot,salt,digest,network,contract_id,job_id)
    VALUES($1,2,$2,'{"kind":"EXCEPTION"}',$3,$4,$5,$6,$7)`,
  [applicationId,randomBytes(32),salt,digest,config.network,config.contractId,job.id]);
}

export async function blockchainProofDto(db, applicationId) {
  const proof = await first(db, `SELECT status, network, contract_id, tx_hash, confirmed_at
    FROM fintrust.blockchain_proofs WHERE application_id=$1 AND NOT (snapshot ? 'kind') ORDER BY proof_version DESC LIMIT 1`, [applicationId]);
  return proof ? {
    status: proof.status,
    network: proof.network,
    contractId: proof.contract_id,
    txHash: proof.tx_hash,
    confirmedAt: proof.confirmed_at?.toISOString() ?? null
  } : null;
}

// The generic proof worker handles signing, retries and readback for these
// prehashed lifecycle records too. Contract proof version remains v1.
export async function enqueueLifecycleProofs(pool, config, limit = 20) {
  return transaction(pool,async db=>{
    const {rows} = await db.query(`SELECT * FROM fintrust.lending_lifecycle_proofs
      WHERE outbox_job_id IS NULL ORDER BY created_at,proof_key LIMIT $1 FOR UPDATE SKIP LOCKED`,[limit]);
    for (const proof of rows) {
      const job = await first(db,`INSERT INTO fintrust.outbox_jobs(application_id,event_key,operation)
        VALUES($1,$2,$3) RETURNING id`,[proof.application_id,`lending-lifecycle:${proof.proof_key}`,proofOperation]);
      await db.query(`INSERT INTO fintrust.blockchain_proofs(application_id,proof_version,proof_ref,snapshot,salt,
        digest,network,contract_id,job_id,lifecycle_key)
        VALUES($1,1,decode($2,'hex'),$3,decode(repeat('00',32),'hex'),decode($4,'hex'),$5,$6,$7,$8)`,
      [proof.application_id,proof.proof_ref,{kind:proof.kind},proof.digest,config.network,config.contractId,job.id,proof.proof_key]);
      await db.query('UPDATE fintrust.lending_lifecycle_proofs SET outbox_job_id=$2 WHERE proof_key=$1',
        [proof.proof_key,job.id]);
    }
    return rows.length;
  });
}
