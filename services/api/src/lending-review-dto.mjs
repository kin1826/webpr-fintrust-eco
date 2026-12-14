export const lendingReviewFields = `
  fresh.application_id AS lending_application_id,fresh.status AS lending_status,
  fresh.processing_status,fresh.outcome AS lending_outcome,fresh.reason_codes,
  fresh.assessed_at,fresh.handed_off_at,fresh.policy_id,fresh.borrower_revision,fresh.updated_at AS lending_updated_at,
  policy.version_number AS lending_policy_version,policy.disbursement_mode,pinned_fts.fts_total AS lending_fts_total,
  d.actor_id AS admin_actor_id,d.reason AS admin_reason,d.decided_at AS admin_decided_at,
  d.decision AS admin_decision,k.decision AS lender_decision,k.reason AS lender_reason,
  k.actor_member_id AS lender_actor_id,k.decided_at AS lender_decided_at,
  ba.decision AS lending_bank_decision,ba.source AS lending_bank_source,ba.reason AS lending_bank_reason,
  ba.actor_member_id AS lending_bank_actor_member_id,ba.decided_at AS lending_bank_decided_at,
  lp.status AS lending_payout_status,lp.provider_reference AS lending_payout_reference,
  lp.amount_vnd AS lending_payout_amount_vnd,lp.confirmed_at AS lending_payout_confirmed_at,
  ll.id AS lending_loan_id,ll.status AS lending_loan_status,ll.disbursed_at AS lending_disbursed_at`;

export const lendingReviewJoins = `
  LEFT JOIN fintrust.lending_application_states fresh ON fresh.application_id=a.id
  LEFT JOIN fintrust.lending_policies policy ON policy.id=fresh.policy_id
  LEFT JOIN fintrust.lending_financial_states pinned_fts
    ON (pinned_fts.borrower_id,pinned_fts.revision)=(fresh.borrower_id,fresh.borrower_revision)
  LEFT JOIN fintrust.lending_bank_authorizations ba ON ba.application_id=a.id
  LEFT JOIN fintrust.lending_payouts lp ON lp.application_id=a.id
  LEFT JOIN fintrust.lending_loans ll ON ll.application_id=a.id`;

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
      bank:row.lending_bank_decision?{
        stage:'BANK',decision:row.lending_bank_decision,source:row.lending_bank_source,
        actorId:borrower?null:row.lending_bank_actor_member_id,
        reason:borrower&&row.lending_bank_decision!=='DECLINE'?null:row.lending_bank_reason,
        decidedAt:row.lending_bank_decided_at.toISOString()
      }:row.lender_decision?{
        stage:'BANK',decision:row.lender_decision,source:'BANK_MEMBER',actorId:borrower?null:row.lender_actor_id,
        reason:borrower&&row.lender_decision!=='DECLINE'?null:row.lender_reason,decidedAt:row.lender_decided_at.toISOString()
      }:null
    },
    payout:restricted?null:row.lending_payout_status?{
      status:row.lending_payout_status,amountVnd:Number(row.lending_payout_amount_vnd),
      providerReference:borrower?null:row.lending_payout_reference,
      confirmedAt:row.lending_payout_confirmed_at?.toISOString()??null
    }:null,
    loan:restricted?null:row.lending_loan_id?{
      id:row.lending_loan_id,status:row.lending_loan_status,
      disbursedAt:row.lending_disbursed_at?.toISOString()??null
    }:null,
    lenderHandedOffAt:row.handed_off_at?.toISOString()??null,
    updatedAt:row.lending_updated_at.toISOString(),
    disbursementMode:row.disbursement_mode,
    ...(row.admin_decision==='DECLINE'?{publicReason:row.admin_reason}:
      row.lender_decision==='DECLINE'?{publicReason:row.lender_reason}:{})
  };
}
