import { createHash, randomBytes } from 'node:crypto';
import { first } from './phase04-db.mjs';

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

export async function blockchainProofDto(db, applicationId) {
  const proof = await first(db, `SELECT status, network, contract_id, tx_hash, confirmed_at
    FROM fintrust.blockchain_proofs WHERE application_id=$1 ORDER BY proof_version DESC LIMIT 1`, [applicationId]);
  return proof ? {
    status: proof.status,
    network: proof.network,
    contractId: proof.contract_id,
    txHash: proof.tx_hash,
    confirmedAt: proof.confirmed_at?.toISOString() ?? null
  } : null;
}
