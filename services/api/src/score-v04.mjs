import { borrowerId, lockBorrower, requireVerified } from './borrower-v02.mjs';
import { bankPolicy } from './bank-link-v04.mjs';
import { audit, fail, first, invalid, transaction } from './phase04-db.mjs';
import { latestFinancialState } from './lending-financial-demo.mjs';
import { scoreModel } from './score-engine-v04.mjs';

export function activeScoreSnapshot(db, userId) {
  return first(db, `SELECT s.id,s.synthetic_inputs,s.captured_at,l.account_id,c.expires_at
    FROM fintrust.demo_bank_links l
    JOIN fintrust.financial_snapshots s ON s.id=l.snapshot_id AND s.borrower_id=l.borrower_id
    JOIN fintrust.consents c ON c.id=l.consent_id AND c.borrower_id=l.borrower_id
    JOIN fintrust.bank_accounts a ON a.id=l.account_id AND a.borrower_id=l.borrower_id
    WHERE l.borrower_id=$1 AND a.linked AND c.policy_version=$2 AND c.revoked_at IS NULL
      AND c.granted_at<=statement_timestamp() AND c.expires_at>statement_timestamp()
      AND s.source_version='demo-bank-v1:' || c.id::text
      AND s.synthetic_inputs->>'source'='FINTRUST_SYNTHETIC_VN'
    ORDER BY l.linked_at DESC,l.id DESC LIMIT 1`, [userId, bankPolicy]);
}

export function storedScore(db, userId, snapshotId) {
  return first(db, `SELECT id,score,readiness,assessed_at,engine_source,cash_flow_score,repayment_capacity_score
    FROM fintrust.fhs_assessments WHERE borrower_id=$1 AND snapshot_id=$2 AND model_version=$3`,
  [userId, snapshotId, scoreModel]);
}

function scoreDto(snapshot, result) {
  const score = result?.score == null ? null : Number(result.score);
  let band = null;
  if (score !== null) band = score >= 85 ? 'GOOD' : score >= 70 ? 'FAIR' : score >= 50 ? 'AVERAGE' : 'POOR';
  return {
    readiness: result?.readiness ?? (snapshot ? 'PENDING' : 'NOT_LINKED'),
    score, band, snapshotId: snapshot?.id ?? null, modelVersion: snapshot ? scoreModel : null,
    assessmentId: result?.id ?? null, assessedAt: result?.assessed_at.toISOString() ?? null,
    engineSource: result?.engine_source ?? null
  };
}

async function scoreWithRevision(db,userId,snapshot,assessment) {
  if (assessment?.readiness !== 'READY') return scoreDto(snapshot,assessment);
  const current = await latestFinancialState(db,userId,snapshot.id);
  if (!current || current.assessment_id !== assessment.id) return scoreDto(snapshot,assessment);
  return {
    ...scoreDto(snapshot,{ ...assessment,score:current.fhs_total,assessed_at:current.recorded_at }),
    borrowerRevision:Number(current.revision)
  };
}

export function createScoreService(pool, engine, legacy) {
  return {
    get(session) {
      const userId = borrowerId(session);
      return transaction(pool, async db => {
        const borrower = await lockBorrower(db, userId, 'FOR SHARE');
        const snapshot = await activeScoreSnapshot(db, userId);
        if (snapshot) return scoreWithRevision(db,userId,snapshot,await storedScore(db,userId,snapshot.id));
        if (borrower.legacy_identity_allowed && !(await first(db,
          'SELECT 1 FROM fintrust.demo_bank_links WHERE borrower_id=$1 LIMIT 1', [userId]))) {
          return { ...scoreDto(), ...await legacy.score(session, db) };
        }
        return scoreDto();
      });
    },

    calculate(session, input) {
      const userId = borrowerId(session);
      if (Object.keys(input).length) invalid('Nội dung yêu cầu tính điểm phải rỗng.');
      return transaction(pool, async db => {
        requireVerified(await lockBorrower(db, userId));
        const snapshot = await activeScoreSnapshot(db, userId);
        if (!snapshot) fail(422, 'PRECONDITION_FAILED', 'Cần liên kết ngân hàng mẫu với consent còn hiệu lực.');
        const cached = await storedScore(db, userId, snapshot.id);
        if (cached) return scoreWithRevision(db,userId,snapshot,cached);
        let result;
        try {
          result = await engine.calculate(snapshot.synthetic_inputs);
        } catch {
          fail(503, 'SCORE_ENGINE_UNAVAILABLE', 'Dịch vụ tính điểm tạm thời chưa sẵn sàng. Hãy thử lại.');
        }
        if (!['READY', 'INSUFFICIENT_DATA'].includes(result.status)) {
          fail(422, 'SCORE_INPUT_INVALID', 'Dữ liệu nợ của kịch bản mẫu không nhất quán.');
        }
        const current = await activeScoreSnapshot(db, userId);
        if (current?.id !== snapshot.id) fail(422, 'PRECONDITION_FAILED', 'Consent của nguồn dữ liệu đã hết hiệu lực.');
        const saved = await first(db, `INSERT INTO fintrust.fhs_assessments
          (borrower_id,snapshot_id,model_version,readiness,score,assessed_at,engine_source,cash_flow_score,repayment_capacity_score)
          VALUES($1,$2,$3,$4,$5,statement_timestamp(),$6,$7,$8) RETURNING id,score,readiness,assessed_at,engine_source`,
        [userId, snapshot.id, scoreModel, result.status, result.score, engine.engineSource,
          result.components?.cashFlow ?? null, result.components?.repaymentCapacity ?? null]);
        await audit(db, userId, null, 'DEMO_FHS_ASSESSED', saved.id);
        return scoreDto(snapshot, saved);
      });
    }
  };
}
