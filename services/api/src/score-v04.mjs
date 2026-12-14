import { borrowerId, lockBorrower, requireVerified } from './borrower-v02.mjs';
import { bankPolicy } from './bank-link-v04.mjs';
import { audit, fail, first, invalid, transaction } from './phase04-db.mjs';
import { latestFinancialState, snapshotObligations } from './lending-financial-demo.mjs';
import { normalizeScoreInput, scoreModel } from './score-engine-v04.mjs';
import { currentScoreModel, financialComponents, normalizeFourFactorInput } from './score-engine-fts.mjs';

export function activeScoreSnapshot(db, userId) {
  return first(db, `SELECT s.id,s.synthetic_inputs,s.captured_at,l.account_id,c.expires_at,
      CASE WHEN c.policy_version=$2 THEN $3::text ELSE $4::text END AS model_version
    FROM fintrust.demo_bank_links l
    JOIN fintrust.financial_snapshots s ON s.id=l.snapshot_id AND s.borrower_id=l.borrower_id
    JOIN fintrust.consents c ON c.id=l.consent_id AND c.borrower_id=l.borrower_id
    JOIN fintrust.bank_accounts a ON a.id=l.account_id AND a.borrower_id=l.borrower_id
    WHERE l.borrower_id=$1 AND a.linked AND c.revoked_at IS NULL
      AND c.granted_at<=statement_timestamp() AND c.expires_at>statement_timestamp()
      AND ((c.policy_version=$2 AND s.source_version='demo-bank-v2:' || c.id::text)
        OR (c.policy_version='FINTRUST-BANK-DEMO-1' AND s.source_version='demo-bank-v1:' || c.id::text))
      AND s.synthetic_inputs->>'source'='FINTRUST_SYNTHETIC_VN'
    ORDER BY l.linked_at DESC,l.id DESC LIMIT 1`, [userId, bankPolicy, currentScoreModel, scoreModel]);
}

export function storedScore(db, userId, snapshotId, model = currentScoreModel) {
  return first(db, `SELECT id,score,readiness,assessed_at,engine_source,model_version,cash_flow_score,repayment_capacity_score,
      savings_score,reserve_score,income_stability_score,fts_metrics
    FROM fintrust.fts_assessments WHERE borrower_id=$1 AND snapshot_id=$2 AND model_version=$3`,
  [userId, snapshotId, model]);
}

function scoreDto(snapshot, result) {
  const score = result?.score == null ? null : Number(result.score);
  let band = null;
  if (score !== null) band = score >= 85 ? 'GOOD' : score >= 70 ? 'FAIR' : score >= 50 ? 'AVERAGE' : 'POOR';
  return {
    readiness: result?.readiness ?? (snapshot ? 'PENDING' : 'NOT_LINKED'),
    score, band, snapshotId: snapshot?.id ?? null, modelVersion: result?.model_version ?? snapshot?.model_version ?? null,
    assessmentId: result?.id ?? null, assessedAt: result?.assessed_at.toISOString() ?? null,
    engineSource: result?.engine_source ?? null,
    ...(result?.model_version === currentScoreModel && score !== null
      ? { components:financialComponents(result), metrics:result.fts_metrics } : {}),
    ...(snapshot?.model_version === scoreModel ? { requiresConsentRefresh:true } : {})
  };
}

async function scoreWithRevision(db,userId,snapshot,assessment) {
  if (assessment?.readiness !== 'READY') return scoreDto(snapshot,assessment);
  const current = await latestFinancialState(db,userId,snapshot.id);
  if (!current || current.assessment_id !== assessment.id) return scoreDto(snapshot,assessment);
  return {
    ...scoreDto(snapshot,{ ...assessment,...current,id:assessment.id,score:current.fts_total,assessed_at:current.recorded_at }),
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
        if (snapshot) return scoreWithRevision(db,userId,snapshot,await storedScore(db,userId,snapshot.id,snapshot.model_version));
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
        if (snapshot.model_version !== currentScoreModel) {
          fail(422, 'FTS_CONSENT_REFRESH_REQUIRED', 'Cần cấp lại quyền liên kết ngân hàng để tính FTS từ dữ liệu sáu tháng.');
        }
        const cached = await storedScore(db, userId, snapshot.id);
        if (cached) return scoreWithRevision(db,userId,snapshot,cached);
        const inputs = { ...snapshot.synthetic_inputs };
        if (inputs.monthlyDebtPaymentVnd === '0' && inputs.paymentStatus !== 'NO_DEBT' && inputs.hasDebt !== true) {
          inputs.monthlyDebtPaymentVnd = null;
        }
        if (inputs.monthlyDebtPaymentVnd != null && inputs.paymentStatus !== 'UNKNOWN') {
          const obligation = await snapshotObligations(db,userId,snapshot,normalizeScoreInput(inputs));
          inputs.monthlyDebtPaymentVnd = obligation.monthlyObligationVnd;
        } else {
          inputs.monthlyDebtPaymentVnd = null;
        }
        let result;
        try {
          result = await engine.calculate(inputs, currentScoreModel);
        } catch {
          fail(503, 'SCORE_ENGINE_UNAVAILABLE', 'Dịch vụ tính điểm tạm thời chưa sẵn sàng. Hãy thử lại.');
        }
        if (!['READY', 'INSUFFICIENT_DATA'].includes(result.status)) {
          fail(422, 'SCORE_INPUT_INVALID', 'Dữ liệu nợ của kịch bản mẫu không nhất quán.');
        }
        const current = await activeScoreSnapshot(db, userId);
        if (current?.id !== snapshot.id) fail(422, 'PRECONDITION_FAILED', 'Consent của nguồn dữ liệu đã hết hiệu lực.');
        const saved = await first(db, `INSERT INTO fintrust.fts_assessments
          (borrower_id,snapshot_id,model_version,readiness,score,assessed_at,engine_source,cash_flow_score,repayment_capacity_score,
            savings_score,reserve_score,income_stability_score,fts_metrics,fts_inputs)
          VALUES($1,$2,$3,$4,$5,statement_timestamp(),$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [userId, snapshot.id, currentScoreModel, result.status, result.score, engine.engineSource,
          result.components?.cashFlow ?? null, result.components?.repaymentCapacity ?? null,
          result.components?.savings ?? null, result.components?.reserve ?? null, result.components?.incomeStability ?? null,
          result.metrics ?? null,{...normalizeFourFactorInput(inputs),windowEndMonth:inputs.windowEndMonth}]);
        await audit(db, userId, null, 'DEMO_FTS_ASSESSED', saved.id);
        return scoreDto(snapshot, saved);
      });
    }
  };
}
