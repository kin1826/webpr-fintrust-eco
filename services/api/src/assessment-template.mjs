import { currentScoreModel } from './score-engine-fts.mjs';
import { fillPdf } from './form-pdf.mjs';
import { explainLocally } from './ollama.mjs';

export const assessmentTemplateVersion = 'lending-demo-report-v2';
const reasons = {
  DATA_REQUIRED:'Hồ sơ cần thẩm định bổ sung vì còn thiếu dữ liệu xác minh.',
  FTS_FLOOR:'FTS dưới điểm sàn của gói.',
  CASH_FLOW:'Điểm dòng tiền dưới ngưỡng.',
  REPAYMENT_CAPACITY:'Điểm khả năng trả nợ dưới ngưỡng.',
  SAVINGS:'Điểm tiết kiệm dưới ngưỡng.',
  RESERVE:'Điểm dự phòng dưới ngưỡng.',
  INCOME_STABILITY:'Điểm ổn định thu nhập dưới ngưỡng.',
  PROJECTED_DTI:'DTI dự kiến vượt ngưỡng của gói vay.',
  PROJECTED_OBLIGATION:'Nghĩa vụ trả nợ dự kiến vượt giới hạn.',
  ACTIVE_OVERDUE:'Số ngày quá hạn hiện tại vượt giới hạn.',
  LATE_HISTORY:'Số kỳ trả trễ vượt giới hạn.',
  AMOUNT:'Số tiền nằm ngoài điều kiện gói.',
  TERM:'Kỳ hạn nằm ngoài điều kiện gói.'
};

export function assessmentNarrative(facts) {
  const reasonsText = facts.reasonCodes.map(code=>reasons[code] ?? code).join(' ');
  return {source:'TEMPLATE_FALLBACK',narrativeModel:null,summary:reasonsText ||
    'Hồ sơ đáp ứng các điều kiện đã kiểm tra.',fallbackReason:null};
}

export async function enhanceAssessment(facts) {
  const explanation = await explainLocally({
    outcome:facts.outcome,score:facts.score,minFts:facts.minFts,
    modelVersion:facts.modelVersion,metrics:facts.metrics,projectedDti:facts.projectedDti,
    components:facts.components,thresholds:facts.thresholds,reasonCodes:facts.reasonCodes
  });
  return explanation ? {source:'AI_PROVIDER',narrativeModel:'gemma2:9b',summary:explanation} : null;
}

export function assessmentPdf({assessment:facts,narrative,applicationId,versionNumber,generatedAt,audience,decision}) {
  const staff = audience==='STAFF';
  const pass = facts.outcome==='CONTRACT_PASS';
  const modern = facts.modelVersion===currentScoreModel;
  const components = modern ? [
    ['repaymentCapacity','Trả nợ (30%)'],['savings','Tích lũy (25%)'],
    ['reserve','Quỹ dự phòng (25%)'],['incomeStability','Ổn định thu nhập (20%)']
  ] : [['cashFlow','Dòng tiền'],['repaymentCapacity','Khả năng trả nợ']];
  const details = components.map(([key,label])=>{
    const value = facts.components[key];
    const limit = facts.thresholds?.[key];
    return `${label}: ${value ?? '—'} / ngưỡng ${limit ?? '—'}`;
  });
  if (modern) {
    details.unshift(currentScoreModel);
    if (facts.thresholds?.cashFlow != null) {
      details.push(`Dòng tiền (điều kiện riêng): ${facts.components.cashFlow} / ngưỡng ${facts.thresholds.cashFlow}`);
    }
  }
  const dti=facts.projectedDti;
  const dtiStatus={PASS:'Đạt',FAIL:'Không đạt',DATA_REQUIRED:'Thiếu dữ liệu',UNKNOWN:'Chưa có kết quả'};
  const dtiActual=dti?.roundedToLimit ? `${dti.actual} (vượt trước khi làm tròn)` : dti?.actual;
  const dtiDetail=dti && `DTI dự kiến: ${dtiActual ?? '—'} / tối đa ${dti.limit} · ${dtiStatus[dti.status] ?? dti.status}
${dti.formula}`;
  return fillPdf('assessment-report-template.pdf',{
    application_id:applicationId, report_audience:audience, lender_name:facts.lenderName,
    package_name:facts.packageName, amount_vnd:facts.amountVnd, term_months:facts.termMonths,
    package_version:facts.packageVersion, rules_version:facts.execution ? `${facts.rulesVersion} · ${facts.execution.network.toUpperCase()}` : facts.rulesVersion,
    fts_total:staff ? null : facts.score, fts_floor:staff ? null : facts.minFts,
    assessment_source:facts.outcome==='FLOOR_NOT_MET' ? 'BACKEND_FLOOR' : 'CONTRACT',
    assessment_result:staff ? 'Hồ sơ đã được chuyển giao' : facts.outcome,
    assessed_at:facts.assessedAt, reason_codes:staff ? null : facts.reasonCodes.join(', '),
    component_details:staff ? null : details.join('\n'),
    explanation:staff ? 'Xem hồ sơ theo quyền được giao.' : [dtiDetail,narrative.summary].filter(Boolean).join('\n'),
    fintrust_decision:decision ? decision.decision+' · '+(decision.decision==='APPROVE' && facts.outcome==='CONTRACT_FAIL'?'FINTRUST_EXCEPTION':'FINTRUST_ADMIN') : pass ? 'APPROVE · CONTRACT_AUTOMATION' : 'Chờ quyết định của FinTrust tại thời điểm phát hành',
    decision_at:decision ? decision.decided_at.toISOString() : pass ? facts.assessedAt : null,
    decision_reason:decision ? (staff ? null : decision.reason) : pass ? 'Đạt quy tắc đánh giá' : null,
    next_step:decision ? (decision.decision==='APPROVE' ? 'Chuyển hồ sơ cho ngân hàng' : 'Kết thúc hồ sơ') : pass ? 'Chuyển hồ sơ cho ngân hàng' : 'FinTrust xét duyệt ngoại lệ',
    report_version:versionNumber, issued_at:generatedAt.toISOString()
  });
}
