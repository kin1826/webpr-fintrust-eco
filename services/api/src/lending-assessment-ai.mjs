import { enhanceAssessment } from './assessment-template.mjs';
import { first, transaction } from './phase04-db.mjs';

export async function processAssessmentAI(pool,{ enabled = process.env.FINTRUST_OLLAMA_ENABLED==='1',
  enhance = enhanceAssessment } = {}) {
  if (!enabled) return false;
  const batch = await transaction(pool,db=>first(db,`
    WITH pending AS (
      SELECT application_id FROM fintrust.lending_assessment_ai_jobs
      WHERE status='PENDING' AND (lease_expires_at IS NULL OR lease_expires_at<=clock_timestamp())
      ORDER BY created_at,application_id FOR UPDATE SKIP LOCKED LIMIT 1
    )
    UPDATE fintrust.lending_assessment_ai_jobs j SET lease_token=gen_random_uuid(),
      lease_expires_at=clock_timestamp()+interval '1 minute'
    FROM pending p,fintrust.lending_report_inputs i
    WHERE j.application_id=p.application_id AND i.application_id=p.application_id
    RETURNING j.application_id,j.lease_token,i.facts`));
  if (!batch) return false;

  // Rendering/publishing the first PDF has already committed independently.
  // No network request holds a database transaction or a decision/PDF lock.
  const narrative = await enhance(batch.facts).catch(()=>null);
  await pool.query(`UPDATE fintrust.lending_assessment_ai_jobs SET
    status=$3,narrative=$4,completed_at=clock_timestamp(),lease_token=NULL,lease_expires_at=NULL
    WHERE application_id=$1 AND lease_token=$2 AND lease_expires_at>clock_timestamp() AND status='PENDING'`,
  [batch.application_id,batch.lease_token,narrative ? 'READY' : 'FALLBACK',narrative]);
  return true;
}
