export const lendingReviewFields = `
  fresh.application_id AS lending_application_id,fresh.status AS lending_status,
  fresh.processing_status,fresh.outcome AS lending_outcome,fresh.reason_codes,
  fresh.assessed_at,fresh.handed_off_at,fresh.policy_id,fresh.borrower_revision,fresh.updated_at AS lending_updated_at,
  policy.version_number AS lending_policy_version,policy.disbursement_mode,pinned_fhs.fhs_total AS lending_fhs_total,
  d.actor_id AS admin_actor_id,d.reason AS admin_reason,d.decided_at AS admin_decided_at,
  d.decision AS admin_decision,k.decision AS lender_decision,k.reason AS lender_reason,
  k.actor_member_id AS lender_actor_id,k.decided_at AS lender_decided_at`;

export const lendingReviewJoins = `
  LEFT JOIN fintrust.lending_application_states fresh ON fresh.application_id=a.id
  LEFT JOIN fintrust.lending_policies policy ON policy.id=fresh.policy_id
  LEFT JOIN fintrust.lending_financial_states pinned_fhs
    ON (pinned_fhs.borrower_id,pinned_fhs.revision)=(fresh.borrower_id,fresh.borrower_revision)`;

export const analysisNotice = id => ({id,status:'ANALYZING',message:'FinTrust đang phân tích hồ sơ.'});

export function lendingReviewDto(row,{restricted=false,borrower=false}={}) {
  if (!row.lending_application_id) return {};
  const outcome=row.lending_outcome;
  const automatic=outcome==='CONTRACT_PASS' && row.handed_off_at;
  const suppress=restricted || borrower;
  return {
    adjudication:restricted?null:{
      processingStatus:row.processing_status,outcome,source:outcome===null?null:
        outcome==='FLOOR_NOT_MET'?'BACKEND_FLOOR':'CONTRACT',
      reasonCodes:suppress?null:row.reason_codes,policyId:row.policy_id,policyVersion:row.lending_policy_version,
      borrowerRevision:Number(row.borrower_revision),assessedAt:row.assessed_at?.toISOString()??null
    },
    decisions:restricted?null:{
      fintrust:row.admin_decision?{
        stage:'FINTRUST',decision:row.admin_decision,source:'FINTRUST_ADMIN',actorId:borrower?null:row.admin_actor_id,
        reason:borrower&&row.admin_decision!=='DECLINE'?null:row.admin_reason,decidedAt:row.admin_decided_at.toISOString()
      }:automatic?{stage:'FINTRUST',decision:'APPROVE',source:'CONTRACT_AUTOMATION',
        actorId:null,reason:null,decidedAt:row.handed_off_at.toISOString()}:null,
      bank:row.lender_decision?{
        stage:'BANK',decision:row.lender_decision,source:'BANK_MEMBER',actorId:borrower?null:row.lender_actor_id,
        reason:borrower&&row.lender_decision!=='DECLINE'?null:row.lender_reason,decidedAt:row.lender_decided_at.toISOString()
      }:null
    },
    lenderHandedOffAt:row.handed_off_at?.toISOString()??null,
    updatedAt:row.lending_updated_at.toISOString(),
    disbursementMode:row.disbursement_mode,
    ...(row.admin_decision==='DECLINE'?{publicReason:row.admin_reason}:
      row.lender_decision==='DECLINE'?{publicReason:row.lender_reason}:{})
  };
}
