import { projectedDti, projectedDtiFormula } from './projected-dti.mjs';
import { financialComponents } from './score-engine-fts.mjs';
import { readWorkflowEvidence } from './admin-workflow-preview.mjs';
import { first } from './phase04-db.mjs';
import { lendingReceipt } from './lending-lifecycle.mjs';
import { payoutReceipt } from './disbursements-v02.mjs';
import { adminFeedIdentityFields, adminFeedIdentityJoins, assessmentListItem, receiptMatches } from './admin-assessment-feed.mjs';

const iso = value => value == null ? null : new Date(value).toISOString();
const num = value => value == null ? null : Number(value);
const range = (min,max) => min == null || max == null ? null : `${min} - ${max}`;

export function assessmentChecks(row, detail, contractStatus) {
  const snapshot = detail.request?.snapshot;
  const rules = detail.policy_rules ?? {};
  const obligations = snapshot ? (BigInt(snapshot.current_monthly_obligation_vnd) +
    BigInt(snapshot.proposed_monthly_payment_vnd)).toString() : null;
  const fields = [
    ['FTS_FLOOR','Điểm sàn FTS','Điểm tổng tối thiểu của gói vay.',
      snapshot?.fts_total ?? row.lending_fts_total ?? num(row.fts_score_at_submission),detail.policy_floor ?? row.min_fts_at_submission],
    ['CASH_FLOW','Dòng tiền','Điểm dòng tiền tối thiểu.',
      snapshot?.component_scores?.cash_flow ?? detail.cash_flow_score,rules.minCashFlow,true],
    ['REPAYMENT_CAPACITY','Khả năng trả nợ','Điểm khả năng trả nợ tối thiểu.',
      snapshot?.component_scores?.debt_capacity ?? detail.repayment_capacity_score,rules.minRepaymentCapacity,true],
    ['SAVINGS','Tiết kiệm','Điểm tiết kiệm tối thiểu.',snapshot?.component_scores?.savings ?? detail.savings_score,rules.minSavings,true],
    ['RESERVE','Dự phòng','Điểm dự phòng tối thiểu.',snapshot?.component_scores?.reserve ?? detail.reserve_score,rules.minReserve,true],
    ['INCOME_STABILITY','Ổn định thu nhập','Điểm ổn định thu nhập tối thiểu.',
      snapshot?.component_scores?.income_stability ?? detail.income_stability_score,rules.minIncomeStability,true],
    ['PROJECTED_OBLIGATION','Nghĩa vụ dự kiến','Tổng nghĩa vụ hàng tháng tối đa, tính bằng VND.',
      obligations,rules.maxMonthlyObligationVnd],
    ['ACTIVE_OVERDUE','Quá hạn hiện tại','Số ngày quá hạn hiện tại tối đa.',
      snapshot?.active_overdue_days ?? detail.active_overdue_days,rules.maxActiveOverdueDays,true],
    ['LATE_HISTORY','Lịch sử trễ hạn','Số kỳ trễ hạn tối đa.',
      snapshot?.late_installments ?? detail.late_installments,rules.maxLateInstallments,true],
    ['AMOUNT','Số tiền vay','Khoảng số tiền vay của phiên bản gói, tính bằng VND.',
      detail.request?.amount_vnd ?? row.amount_vnd,range(detail.min_vnd,detail.max_vnd)],
    ['TERM','Kỳ hạn','Khoảng kỳ hạn của phiên bản gói, tính bằng tháng.',
      detail.request?.term_months ?? row.term_months,range(detail.min_months,detail.max_months)]
  ];
  const confirmed = contractStatus==='PASS' || contractStatus==='FAIL';
  const reasons = new Set(confirmed ? row.reason_codes ?? [] : []);
  const checks=fields.map(([code,label,description,actual,requirement,optional])=>({
    code,label,description,actual:actual ?? null,requirement:requirement ?? null,executor:'CONTRACT',
    status:confirmed
      ? reasons.has(code) ? 'FAIL' : optional && requirement == null ? 'SKIPPED' : 'PASS'
      : optional && requirement == null && contractStatus==='PENDING' ? 'SKIPPED' : contractStatus,
    reasonCode:reasons.has(code) ? code : null
  }));
  const dti=projectedDti(detail.request,rules.maxProjectedDtiBps);
  if (dti) {
    const noData=contractStatus==='DATA_REQUIRED' || row.reason_codes?.includes('DATA_REQUIRED');
    const failed=reasons.has('PROJECTED_DTI');
    const status=noData ? (detail.request && dti.comparison==='DATA_REQUIRED'?'DATA_REQUIRED':'UNKNOWN')
      : confirmed ? (failed?'FAIL':'PASS') : contractStatus;
    checks.push({
      code:'PROJECTED_DTI',label:'DTI dự kiến',description:projectedDtiFormula,
      actual:dti.roundedToLimit ? `${dti.actual} (vượt ngưỡng trước khi làm tròn)` : dti.actual,
      requirement:`≤ ${dti.limit}`,executor:'CONTRACT',status,reasonCode:failed?'PROJECTED_DTI':null
    });
  }
  return checks;
}

function timelineFor(row,detail,summary,documents,proof,reviewStatus) {
  const items = [];
  function event(phase,status,occurredAt,message,{actor=null,from=null,to=null,documentPath=null,proofRef=null}={}) {
    if (occurredAt == null) return;
    items.push({id:`${phase}-${status}`,phase,status,occurredAt:iso(occurredAt),actor,from,to,message,documentPath,proofRef});
  }
  event('SUBMITTED','SUBMITTED',row.submitted_at,'Người vay gửi hồ sơ.',{
    actor:'BORROWER',from:'BORROWER',to:'FINTRUST',documentPath:documents.loanApplication.path});
  if (['PASS','FAIL','UNKNOWN'].includes(summary.contract.status)) {
    event('CONTRACT',summary.contract.status,row.assessed_at,'FinTrust nhận kết quả thực thi quy tắc.',{actor:'CONTRACT'});
  } else if (row.lending_outcome==='FLOOR_NOT_MET') {
    event('CONTRACT','NOT_RUN',row.assessed_at,'Hồ sơ lịch sử được kiểm tra điểm sàn ở FinTrust.',{actor:'FINTRUST'});
  } else if (row.status==='CANCELLED' && row.lending_application_id) {
    event('CONTRACT','CANCELLED',row.lending_updated_at,'Hồ sơ đã đóng khi Smart Contract chưa trả kết quả.',{actor:'FINTRUST'});
  }
  if (reviewStatus==='READY') event('REPORT','READY',detail.first_report_generated_at,'Báo cáo thẩm định đã phát hành.',{
    actor:'FINTRUST',documentPath:detail.first_report_path});
  if (row.admin_decision) {
    event('FINTRUST',row.admin_decision,row.admin_decided_at,'FinTrust đã ghi nhận quyết định của Admin.',{actor:'PLATFORM_ADMIN'});
  } else if (row.lending_outcome==='CONTRACT_PASS') {
    event('FINTRUST','APPROVE',row.handed_off_at,'FinTrust duyệt theo quy tắc của gói.',{actor:'CONTRACT_AUTOMATION'});
  }
  const releasedAt = row.handed_off_at ?? (!row.lending_application_id && row.admin_decision==='APPROVE' ? row.admin_decided_at : null);
  const handoffMessage = detail.handoff_report_version == null
    ? 'FinTrust chuyển hồ sơ cho ngân hàng.'
    : `FinTrust chuyển hồ sơ và báo cáo thẩm định phiên bản ${detail.handoff_report_version} cho ngân hàng.`;
  event('HANDOFF','SENT',releasedAt,handoffMessage,{
    actor:'FINTRUST',from:'FINTRUST',to:'LENDER',documentPath:detail.handoff_report_path});
  const bankDecision = row.lending_bank_decision ?? row.lender_decision;
  if (bankDecision) event('LENDER',bankDecision,row.lending_bank_decided_at ?? row.lender_decided_at,
    'Ngân hàng đã ghi nhận quyết định.',{actor:row.lending_bank_source ?? 'BANK_MEMBER',from:'LENDER',to:'FINTRUST'});
  event('TERMS','OFFERED',detail.terms_offered_at,'Điều khoản vay đã được phát hành.',{actor:'LENDER',from:'LENDER',to:'BORROWER'});
  event('TERMS','ACCEPTED',detail.terms_accepted_at,'Người vay đã xác nhận điều khoản.',{actor:'BORROWER',from:'BORROWER',to:'LENDER'});
  event('PAYOUT','REQUESTED',detail.payout_started_at,'Lệnh giải ngân đã được khởi tạo.',{actor:'LENDER',from:'LENDER',to:'BORROWER'});
  event('PAYOUT','CONFIRMED',detail.loan_disbursed_at ?? detail.legacy_confirmed_at,'Giải ngân đã được xác nhận.',{
    actor:'LENDER',from:'LENDER',to:'BORROWER',proofRef:proof?.proofs.find(item=>item.kind==='DISBURSEMENT')?.ref ?? null});
  event('SETTLEMENT','SETTLED',detail.loan_settled_at,'Khoản vay đã tất toán.',{actor:'FINTRUST'});
  return items.sort((a,b)=>a.occurredAt.localeCompare(b.occurredAt));
}

function withCurrentProgress(timeline,summary,reportStatus,aiStatus) {
  const lastByPhase = new Map(timeline.map(event=>[event.phase,event]));
  const missing = (phase,status,message)=>({
    id:`${phase}-${status}`,phase,status,message,occurredAt:null,actor:null,from:null,to:null,documentPath:null,proofRef:null
  });
  if (summary.contract.status==='PENDING' || summary.contract.status==='ERROR') {
    lastByPhase.set('CONTRACT',missing('CONTRACT',summary.contract.status,'FinTrust đang xử lý đánh giá theo chính sách của gói.'));
  }
  if (reportStatus==='PENDING' || reportStatus==='FAILED') {
    lastByPhase.set('REPORT',missing('REPORT',reportStatus,'Báo cáo thẩm định đang được xử lý.'));
  }
  if (aiStatus==='PENDING') lastByPhase.set('AI',missing('AI',aiStatus,'Đang tạo diễn giải AI.'));
  if (summary.status==='WAITING_FINTRUST_ADMIN') {
    lastByPhase.set('FINTRUST',missing('FINTRUST','PENDING','Đang chờ Admin FinTrust xem xét.'));
  } else if (summary.status==='PENDING_BANK_CONFIRMATION') {
    lastByPhase.set('LENDER',missing('LENDER','PENDING','Đang chờ ngân hàng quyết định.'));
  } else if (['PAYOUT_PENDING','PAYOUT_UNKNOWN','PAYOUT_FAILED'].includes(summary.status)) {
    lastByPhase.set('PAYOUT',missing('PAYOUT',summary.status,'Trạng thái xử lý lệnh giải ngân.'));
  }
  return ['SUBMITTED','CONTRACT','REPORT','AI','FINTRUST','HANDOFF','LENDER','TERMS','PAYOUT','SETTLEMENT']
    .map(phase=>lastByPhase.get(phase)).filter(Boolean);
}

export async function buildAdminAssessmentDetail(db, session, row, dto, includeWorkflow = false) {
  const detail = await first(db,`
    SELECT ${adminFeedIdentityFields},v.min_vnd,v.max_vnd,v.min_months,v.max_months,
      policy.rules AS policy_rules,policy.min_fts AS policy_floor,
      pinned.cash_flow_score,pinned.repayment_capacity_score,pinned.savings_score,pinned.reserve_score,
      pinned.income_stability_score,pinned.model_version,pinned.lookup_components,pinned.fts_total,
      pinned.active_overdue_days,pinned.late_installments,
      evidence.request,evidence.deployment_ref,evidence.has_receipt,evidence.execution,
      ex.failed_rules,
      pdf.id AS report_version_id,pdf.version_no AS report_version,first_report.generated_at AS first_report_generated_at,
      first_report.id AS first_report_id,handoff_report.id AS handoff_report_id,handoff_report.version_no AS handoff_report_version,
      pv.viewed_at AS report_viewed_at,coalesce(pdf.narrative_override,report_input.narrative) AS narrative,
      report_input.facts->'projectedDti' AS projected_dti,
      (profile.application_id IS NOT NULL) AS has_loan_profile,
      job.last_error, ai.status AS ai_job_status, ai.narrative AS ai_narrative, terms.offered_at AS terms_offered_at, acceptance.accepted_at AS terms_accepted_at,
      payout.created_at AS payout_started_at,
      loan.id AS loan_id,loan.status AS loan_status,loan.disbursed_at AS loan_disbursed_at,loan.settled_at AS loan_settled_at,
      comm.status AS commission_status,comm.amount_vnd AS commission_amount_vnd,comm.updated_at AS commission_updated_at
    FROM (SELECT id,borrower_id,organization_id,package_version_id,submitted_at,
      $3::timestamptz AS lending_updated_at,$4::timestamptz AS admin_decided_at,$5::timestamptz AS lender_decided_at,
      $6::timestamptz AS lending_bank_decided_at,$7::timestamptz AS lending_payout_confirmed_at
      FROM fintrust.applications WHERE id=$1) core
    ${adminFeedIdentityJoins}
    LEFT JOIN fintrust.loan_application_profiles profile ON profile.application_id=core.id
    LEFT JOIN fintrust.lending_application_states fresh ON fresh.application_id=core.id
    LEFT JOIN fintrust.lending_financial_states pinned ON (pinned.borrower_id,pinned.revision)=(fresh.borrower_id,fresh.borrower_revision)
    LEFT JOIN fintrust.lending_policies policy ON policy.id=fresh.policy_id
    LEFT JOIN fintrust.lending_exception_decisions ex ON ex.application_id=core.id
    LEFT JOIN fintrust.lending_review_jobs job ON job.application_id=core.id
    LEFT JOIN fintrust.lending_report_inputs report_input ON report_input.application_id=core.id
    LEFT JOIN fintrust.lending_assessment_ai_jobs ai ON ai.application_id=core.id
    LEFT JOIN fintrust.lending_terms_versions terms ON terms.application_id=core.id
    LEFT JOIN fintrust.lending_terms_acceptances acceptance ON acceptance.application_id=core.id
    LEFT JOIN fintrust.lending_payouts payout ON payout.application_id=core.id
    LEFT JOIN LATERAL (
      SELECT eva.request,eva.deployment_ref,eva.decision->'evidence' AS execution,coalesce(${receiptMatches('eva')},false) AS has_receipt
      FROM fintrust.lending_evaluation_attempts eva WHERE eva.application_id=core.id
        AND (policy.rules->>'maxProjectedDtiBps' IS NULL
          OR eva.request->'snapshot'->>'borrower_revision'=fresh.borrower_revision::text)
      ORDER BY has_receipt DESC,eva.attempt DESC LIMIT 1
    ) evidence ON true
    LEFT JOIN LATERAL (
      SELECT id,version_no,generated_at,narrative_override FROM fintrust.report_pdf_versions
      WHERE application_id=core.id ORDER BY version_no DESC LIMIT 1
    ) pdf ON true
    LEFT JOIN LATERAL (
      SELECT id,generated_at FROM fintrust.report_pdf_versions WHERE application_id=core.id ORDER BY version_no LIMIT 1
    ) first_report ON true
    LEFT JOIN LATERAL (
      SELECT id,version_no FROM fintrust.report_pdf_versions WHERE application_id=core.id
        AND generated_at<=coalesce(fresh.handed_off_at,CASE WHEN fresh.application_id IS NULL THEN core.admin_decided_at END)
      ORDER BY version_no DESC LIMIT 1
    ) handoff_report ON true
    LEFT JOIN fintrust.report_pdf_views pv ON pv.pdf_version_id=pdf.id AND pv.actor_id=$2
      AND pv.actor_role='PLATFORM_ADMIN' AND pv.organization_id IS NULL`,[
    row.id,session.userId,row.lending_updated_at ?? null,row.admin_decided_at ?? null,row.lender_decided_at ?? null,
    row.lending_bank_decided_at ?? null,row.lending_payout_confirmed_at ?? null
  ]);
  const summary = assessmentListItem({...row,...detail});
  const reportStatus = detail.report_version_id ? 'READY' : detail.last_error === 'REPORT_PENDING' ? 'FAILED'
    : row.status==='ANALYZING' ? 'PENDING' : 'UNAVAILABLE';
  const reportSource = detail.narrative?.source ?? (reportStatus==='READY' ? 'TEMPLATE_FALLBACK' : null);
  const aiEnabled = process.env.FINTRUST_OLLAMA_ENABLED==='1';
  const aiStatus = reportSource==='AI_PROVIDER' || reportSource==='GEMINI' || detail.ai_job_status==='READY' ? 'READY'
    : aiEnabled && (detail.ai_job_status==='PENDING' || ['PENDING','FAILED'].includes(reportStatus)) ? 'PENDING'
    : reportSource ? 'FALLBACK' : 'UNAVAILABLE';
  const base = `/api/v2/admin/applications/${row.id}`;
  const pdfPath = versionId=>versionId ? `${base}/report/versions/${versionId}/pdf` : null;
  detail.first_report_path = pdfPath(detail.first_report_id);
  detail.handoff_report_path = pdfPath(detail.handoff_report_id);
  const documents = {
    loanApplication:{status:detail.has_loan_profile ? 'READY' : 'UNAVAILABLE',
      path:detail.has_loan_profile ? `${base}/loan-application/pdf` : null},
    assessmentReport:{status:reportStatus, path:pdfPath(detail.report_version_id),
      versionId:detail.report_version_id ?? null,version:detail.report_version ?? null,viewedAt:iso(detail.report_viewed_at)}
  };

  const evaluation = detail.execution?.network==='testnet' ? 'SOROBAN_TESTNET' : detail.deployment_ref?.startsWith('soroban-local:') ? 'SOROBAN_LOCAL'
    : detail.deployment_ref?.startsWith('lending-fixture-') ? 'FIXTURE' : detail.deployment_ref ? 'UNKNOWN' : null;
  const {rows: proofs} = await db.query(`
    SELECT l.proof_ref AS ref,l.kind,b.status,b.network,b.contract_id,b.tx_hash,b.confirmed_at,l.created_at
    FROM fintrust.lending_lifecycle_proofs l
    LEFT JOIN fintrust.blockchain_proofs b ON b.lifecycle_key=l.proof_key WHERE l.application_id=$1
    UNION ALL
    SELECT encode(b.proof_ref,'hex'),b.snapshot->>'kind',b.status,b.network,b.contract_id,b.tx_hash,b.confirmed_at,d.decided_at
    FROM fintrust.blockchain_proofs b JOIN fintrust.admin_decisions d USING(application_id)
    WHERE b.application_id=$1 AND b.snapshot->>'kind'='EXCEPTION'
    ORDER BY created_at DESC,ref LIMIT 100`,[row.id]);
  const blockchain = dto.blockchainProof || proofs.length || evaluation ? {
    status:dto.blockchainProof?.status ?? null,network:dto.blockchainProof?.network ?? null,
    contractId:dto.blockchainProof?.contractId ?? null,txHash:dto.blockchainProof?.txHash ?? null,
    confirmedAt:dto.blockchainProof?.confirmedAt ?? null,evaluationMode:evaluation,
    proofs:proofs.map(p=>({ref:p.ref,kind:p.kind,status:p.status ?? 'PENDING',network:p.network ?? null,
      contractId:p.contract_id ?? null,txHash:p.tx_hash ?? null,confirmedAt:iso(p.confirmed_at)}))
  } : null;
  const receipt = detail.loan_id ? await lendingReceipt(db,row.id)
    : !row.lending_application_id && row.status==='DISBURSED' ? await payoutReceipt(db,row.id) : null;
  detail.legacy_confirmed_at = !row.lending_application_id ? receipt?.confirmedAt : null;
  const timeline = timelineFor(row,detail,summary,documents,blockchain,reportStatus);
  const readyForDecision = row.status==='WAITING_FINTRUST_ADMIN' && reportStatus==='READY';
  return {
    ...(includeWorkflow ? { workflow:await readWorkflowEvidence(db,row.id,assessmentChecks) } : {}),
    ...dto,application:dto,summary,progress:withCurrentProgress(timeline,summary,reportStatus,aiStatus),
    assessment:{
      contractStatus:summary.contract.status,policyVersion:summary.contract.policyVersion,
      snapshotRevision:num(row.borrower_revision),fts:dto.ftsFloorAssessment ? {
        score:dto.ftsFloorAssessment.score,minimum:dto.ftsFloorAssessment.minFts,outcome:dto.ftsFloorAssessment.outcome
      } : null,
      ...(detail.execution ? { execution:detail.execution } : {}),
      ...(detail.failed_rules ? {exception:{actorId:row.admin_actor_id,reason:row.admin_reason,
        decidedAt:iso(row.admin_decided_at),failedRules:detail.failed_rules}} : {}),
      modelVersion:detail.model_version, assessedTotal:row.lending_outcome ? detail.fts_total : null,
      components:detail.model_version ? financialComponents(detail) : null,
      checks:assessmentChecks(row,detail,summary.contract.status),reportStatus,aiStatus,reportSource,
      explanation:detail.ai_narrative?.summary ?? detail.narrative?.summary ?? null,
      ...(detail.projected_dti ? { projectedDti:detail.projected_dti } : {})
    },documents,blockchain,timeline,
    loan:detail.loan_id ? {id:detail.loan_id,status:detail.loan_status,amountVnd:Number(row.amount_vnd),
      termMonths:row.term_months,disbursedAt:iso(detail.loan_disbursed_at),settledAt:iso(detail.loan_settled_at),receipt} : null,
    commission:detail.commission_status ? {status:detail.commission_status,amountVnd:Number(detail.commission_amount_vnd),
      updatedAt:iso(detail.commission_updated_at)} : null,
    availableActions:{
      canViewLoanApplication:detail.has_loan_profile,canViewAssessmentReport:reportStatus==='READY',
      canReissueReport:readyForDecision,canDecide:readyForDecision && detail.report_viewed_at != null,
      canReconcilePayout:Boolean(row.lending_application_id && row.status==='PAYOUT_UNKNOWN')
    }
  };
}
