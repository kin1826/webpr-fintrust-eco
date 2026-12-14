import type { AssessmentCheck, AssessmentDetail, AssessmentEvent, WorkflowEvidence } from '../../../types/assessmentRemake';
import type { LookupRequest } from '../../../services/adminLookupClient';

export type Stage = 'all' | 'intake' | 'lookup' | 'contract' | 'ai' | 'loan';
export type Actor = 'borrower' | 'backend' | 'database' | 'bank' | 'contract' | 'stellar' | 'ai' | 'reviewer';
export type Datum = [string, string | number | null | undefined];
export type WorkflowNode = {
  id: string; title: string; actor: Actor; stage: Exclude<Stage, 'all'>;
  status: string; at: string | null; description: string;
  input?: Datum[]; output?: Datum[]; checks?: AssessmentCheck[]; proof?: WorkflowEvidence['rounds'][number]['proof'];
  parentIds?: string[]; lane?: -1 | 1;
};
export const actors: Record<Actor, string> = {
  borrower: 'Người vay · iOS', backend: 'FinTrust Backend', database: 'PostgreSQL',
  bank: 'Ngân hàng · Sandbox', contract: 'Smart Contract · Soroban', stellar: 'Stellar Network',
  ai: 'FinTrustAI', reviewer: 'Admin / Ngân hàng',
};
export const stages: Record<Stage, string> = {
  all: 'Toàn bộ', intake: 'Tiếp nhận', lookup: 'Tra cứu', contract: 'Smart Contract & Stellar',
  ai: 'Báo cáo & AI', loan: 'Xét duyệt & khoản vay',
};
const labels: Record<string, string> = {
  SUBMITTED:'Đã nộp', ANALYZING:'Đang phân tích', EVALUATING:'Đang thực thi', CONTRACT_PASS:'Đạt',
  CONTRACT_FAIL:'Không đạt', PASS:'Đạt', FAIL:'Không đạt', DATA_REQUIRED:'Thiếu dữ liệu', NOT_RUN:'Chưa chạy',
  AWAITING_CONSENT:'Chờ cấp quyền', QUEUED:'Đang chờ xử lý', COMPLETED:'Hoàn tất', NO_DATA:'Không có dữ liệu mới',
  UNSUPPORTED:'Nguồn không hỗ trợ', NO_ELIGIBLE_BANK:'Không có nguồn phù hợp', DENIED:'Từ chối chia sẻ',
  REVOKED:'Đã thu hồi quyền', EXPIRED:'Hết thời hạn', FAILED:'Thất bại', PENDING:'Đang chờ',
  CONSENT_GRANTED:'Đã cấp quyền', CONSENT_DENIED:'Từ chối chia sẻ', CONSENT_REVOKED:'Đã thu hồi quyền',
  READY:'Đã phát hành', FALLBACK:'Dùng báo cáo mẫu', APPROVE:'Đã duyệt', AGREE:'Đã đồng ý', DECLINE:'Từ chối',
  SENT:'Đã bàn giao', OFFERED:'Đã phát hành', ACCEPTED:'Đã xác nhận', CONFIRMED:'Đã xác nhận',
  REQUESTED:'Đã tạo yêu cầu', SUCCESS:'Thành công', UNKNOWN:'Đang đối soát', SETTLED:'Đã tất toán',
  ACCRUED:'Đã ghi nhận', RECEIVED:'Đã thu', ACTIVE:'Đang hiệu lực', CANCELLED:'Đã hủy',
  RPC_RETRY:'Đang thử lại', WAITING_FINTRUST_ADMIN:'Chờ Admin', PENDING_BANK_CONFIRMATION:'Chờ ngân hàng',
  AWAITING_TERMS_ACCEPTANCE:'Chờ xác nhận điều khoản', DISBURSED:'Đã giải ngân',
  PAYOUT_PENDING:'Chờ giải ngân', PAYOUT_UNKNOWN:'Đang đối soát', PAYOUT_FAILED:'Giải ngân thất bại',
  FINTRUST_DECLINED:'FinTrust từ chối', BANK_DECLINED:'Ngân hàng từ chối', TERMS_EXPIRED:'Điều khoản hết hạn',
};
export const statusLabel = (status: string) => labels[status] ?? status.replaceAll('_', ' ');
export const isWaiting = (status: string) => ['PENDING','EVALUATING','AWAITING_CONSENT','QUEUED','RPC_RETRY','UNKNOWN'].includes(status);
export const isFailed = (status: string) => ['FAIL','CONTRACT_FAIL','DATA_REQUIRED','FAILED','DENIED','REVOKED','EXPIRED','DECLINE','PAYOUT_FAILED','FINTRUST_DECLINED','BANK_DECLINED'].includes(status);
const scoreFormula = (model?: string) => model === 'FTS-DEMO-0.2'
  ? 'FTS = làm tròn (30% trả nợ + 25% tích lũy + 25% dự phòng + 20% ổn định thu nhập)'
  : 'FTS = làm tròn (0,7 × điểm dòng tiền + 0,3 × điểm khả năng trả nợ)';
function componentData(components?: WorkflowEvidence['rounds'][number]['components'] | null, model?: string): Datum[] {
  if (model === 'FTS-DEMO-0.2') return [
    ['Khả năng trả nợ · 30%',components?.repaymentCapacity],['Khả năng tích lũy · 25%',components?.savings],
    ['Quỹ dự phòng · 25%',components?.reserve],['Ổn định thu nhập · 20%',components?.incomeStability],
  ];
  return [['Dòng tiền',components?.cashFlow],['Khả năng trả nợ',components?.repaymentCapacity]];
}

function metricData(metrics?: WorkflowEvidence['rounds'][number]['metrics']): Datum[] {
  if (!metrics) return [];
  const fmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
  return [['DTI',fmt.format(metrics.dtiPct)+'%'],['SR',fmt.format(metrics.srPct)+'%'],
    ['EF',fmt.format(metrics.efMonths)+' tháng'],['CV',fmt.format(metrics.cvPct)+'%']];
}

const scopeLabels: Record<string,string> = { INCOME:'Thu nhập', EXPENSES:'Chi tiêu', SAVINGS:'Tiết kiệm', RESERVE:'Dự phòng', DEBT:'Nghĩa vụ nợ', PAYMENT_HISTORY:'Lịch sử trả nợ', PAYMENTHISTORY:'Lịch sử trả nợ' };
const scopeText = (items: string[]) => items.map(item=>scopeLabels[item.toUpperCase()] ?? item).join(', ');
const at = (time?: string | null) => time ?? null;

export function buildWorkflow(detail: AssessmentDetail | null, lookups: LookupRequest[], live: AssessmentEvent[]) {
  const evidence = detail?.workflow;
  const request = lookups.find(item=>item.mode==='AUTOMATIC');
  const rounds = evidence?.rounds ?? [];
  const first = rounds.find(round=>round.round===1);
  const second = rounds.find(round=>round.round===2);
  const nodes: WorkflowNode[] = [];
  const submitted = detail?.timeline?.find(event=>event.phase==='SUBMITTED')?.occurredAt
    ?? detail?.summary?.submittedAt ?? live.find(event=>event.phase==='SUBMITTED')?.occurredAt;
  if (submitted) {
    nodes.push({id:'submitted',title:'Gửi hồ sơ vay',actor:'borrower',stage:'intake',status:'SUBMITTED',at:submitted,
      description:'Người vay gửi gói đã chọn, số tiền, kỳ hạn và xác nhận chia sẻ cho Backend.',
      input:[['Gói vay',detail?.summary?.package?.name],['Số tiền (₫)',detail?.summary?.amountVnd],['Kỳ hạn (tháng)',detail?.summary?.termMonths]],
      output:[['Mã hồ sơ',detail?.id]]});
    nodes.push({id:'intake',title:'Tiếp nhận và lưu hồ sơ',actor:'backend',stage:'intake',status:'COMPLETED',at:submitted,
      description:'Backend kiểm tra quyền, danh tính, tài khoản nhận tiền và điều kiện gói trước khi ghi hồ sơ.',
      input:[['Phiên bản chính sách',detail?.assessment?.policyVersion]],
      output:[['Đích','Hồ sơ và dữ liệu được khóa theo phiên bản trong PostgreSQL']]});
  }
  const baseline=evidence?.baseline;
  if (first || baseline) {
    const recordedAt=first?.snapshotAt ?? baseline?.occurredAt ?? null;
    nodes.push({id:'linked-bank',title:evidence?.linkedBank ?? 'Nguồn dữ liệu ban đầu',actor:'bank',stage:'lookup',
      status:'COMPLETED',at:submitted ?? recordedAt, lane:-1,parentIds:['intake'],
      description:'Đọc dữ liệu tài chính đã có từ bản chụp liên kết được dùng khi nộp.',
      output:baseline ? [['Thu nhập (₫)',baseline.income],['Chi thiết yếu (₫)',baseline.expenses],
        ['Nghĩa vụ tháng (₫)',baseline.monthlyObligation],['Dư nợ (₫)',baseline.outstandingDebt]] : undefined});
    nodes.push({id:'snapshot-1',title:'Khóa dữ liệu ban đầu',actor:'database',stage:'intake',status:'COMPLETED',
      at:submitted ?? recordedAt, description:scoreFormula(first?.modelVersion ?? baseline?.modelVersion), parentIds:['linked-bank'],
      output:[['Bản chụp',first?.revision ?? baseline?.revision],['Mô hình FTS',first?.modelVersion ?? baseline?.modelVersion],
        ['Tháng cuối kỳ dữ liệu',baseline?.windowEndMonth],...componentData(first?.components ?? baseline,first?.modelVersion ?? baseline?.modelVersion),
        ...metricData(first?.metrics ?? baseline?.metrics),['FTS',first?.fts ?? baseline?.fts]]});
  }
  // The lookup request is created with intake. Its audit is displayed at its recorded time, even when round one is still running.
  if (request) {
    const requestAt=request.createdAt;
    const recordedCurrent=request.history?.some(entry=>entry.status===request.status || entry.status==='CONSENT_'+request.status);
    const currentTime = request.history?.at(-1)?.occurredAt ?? requestAt;
    nodes.push({id:'lookup-created',title:request.bankName ?? 'Yêu cầu tra cứu',actor:'bank',stage:'lookup',
      status:'REQUESTED',at:requestAt,lane:1,parentIds:['intake'],description:request.purpose,
      input:[['Ngân hàng nguồn',request.bankName],['Nhóm dữ liệu',scopeText(request.scopes)]],
      output:[['Mã yêu cầu',request.id]]});
    for (const [index,event] of (request.history ?? []).entries()) {
      if (event.status==='REQUEST_CREATED') continue;
      nodes.push({id:'lookup-'+index,title:event.status.startsWith('CONSENT_')?'Phản hồi quyền chia sẻ':'Phản hồi tra cứu',
        actor:event.status.startsWith('CONSENT_')?'borrower':'bank',stage:'lookup',status:event.status,at:event.occurredAt,
        lane:1,parentIds:[nodes.slice().reverse().find(node=>node.id.startsWith('lookup-'))?.id ?? 'lookup-created'],
        description:event.reason ?? request.purpose});
    }
    const observed=request.data;
    nodes.push({id:'lookup-result',title:request.status==='AWAITING_CONSENT'?'Chờ người vay cấp quyền':'Kết quả tra cứu ngân hàng',
      actor:'bank',stage:'lookup',status:request.status,at:recordedCurrent || isWaiting(request.status) ? currentTime : null,lane:1,
      parentIds:[nodes.slice().reverse().find(node=>node.id.startsWith('lookup-'))?.id ?? 'lookup-created'],
      description:request.reason ?? request.purpose,
      input:[['Quyền chia sẻ',statusLabel(request.consentStatus)],['Hiệu lực đến',request.expiresAt]],
      output:[['Dữ liệu bổ sung',scopeText(request.addedFields)],['Thu nhập (₫)',observed?.income?.monthlyIncomeVnd],
        ['Thu nhập sáu tháng (₫)',observed?.income?.monthlyIncomeHistoryVnd?.join(' · ')],
        ['Chi thiết yếu (₫)',observed?.expenses?.monthlyEssentialExpenseVnd],['Tiết kiệm (₫)',observed?.savings?.availableVnd],
        ['Dự phòng (₫)',observed?.reserve?.reserveBalanceVnd ?? observed?.reserve?.availableVnd],['Dư nợ (₫)',observed?.debt?.outstandingVnd],
        ['Nghĩa vụ tháng (₫)',observed?.debt?.monthlyObligationVnd],['Số ngày quá hạn',observed?.paymentHistory?.activeOverdueDays]]});
  }
  if (second) nodes.push({id:'snapshot-2',title:'Tổng hợp dữ liệu và tính lại FTS',actor:'backend',stage:'lookup',
    status:'COMPLETED',at:second.snapshotAt,parentIds:['snapshot-1','lookup-result','round-1'],
    description:'Đối chiếu nguồn, loại nghĩa vụ trùng và lưu bản chụp mới. '+scoreFormula(second.modelVersion),
    input:[['Bản chụp ban đầu',first?.revision],['FTS ban đầu',first?.fts]],
    output:[['Bản chụp mới',second.revision],['FTS sau tra cứu',second.fts],['Mô hình FTS',second.modelVersion],
      ...componentData(second.components,second.modelVersion),...metricData(second.metrics)]});
  for(const round of rounds) {
    const dti=round.checks.find(check=>check.code==='PROJECTED_DTI');
    nodes.push({id:'round-'+round.round,title:'Smart Contract · Vòng '+round.round,actor:'contract',stage:'contract',
      at:round.occurredAt,status:round.outcome,parentIds:[round.round===1?'snapshot-1':'snapshot-2'],
      description:'Soroban thực thi bộ quy tắc đã khóa theo phiên bản chính sách. '+(round.round===1 && request?'Kết quả vòng 1 là tạm thời.':''),
      input:[['Phiên bản chính sách',detail?.assessment?.policyVersion],['Bản chụp',round.revision],['FTS',round.fts]],
      output:[['Kết quả',statusLabel(round.outcome)],['Môi trường thực thi',round.execution?.network.toUpperCase()],
        ['Mã giao dịch xét duyệt',round.execution?.txHash],['Địa chỉ contract xét duyệt',round.execution?.contractId],
        ['Ledger xét duyệt',round.execution?.ledger],['Sự kiện xét duyệt',round.execution?.event],...(dti ? [
        ['Công thức DTI dự kiến',dti.description], ['DTI dự kiến',dti.actual],
        ['Ngưỡng DTI',dti.requirement], ['Kiểm tra DTI',statusLabel(dti.status)]
      ] satisfies Datum[] : [])],checks:round.checks});
    if (round.proof) nodes.push({id:'proof-'+round.round,title:'Bằng chứng vòng '+round.round,actor:'stellar',stage:'contract',
      at:at(round.proof.confirmedAt),status:round.proof.status ?? 'PENDING',parentIds:['round-'+round.round],
      description:round.proof.network==='testnet'?'FinTrust ghi digest trên Stellar Testnet và đối chiếu lại sau xác nhận.':'Bản ghi bằng chứng từ bộ mô phỏng.',
      proof:round.proof});
  }
  const phaseMeta: Record<string, [Actor, WorkflowNode['stage'], string]> = {
    CONTRACT:['contract','contract','Kết quả thẩm định'], REPORT:['backend','ai','Báo cáo thẩm định'],
    FINTRUST:['reviewer','loan','Quyết định FinTrust'], HANDOFF:['reviewer','loan','Bàn giao ngân hàng'],
    LENDER:['reviewer','loan','Quyết định ngân hàng'], TERMS:['borrower','loan','Điều khoản vay'],
    PAYOUT:['bank','loan','Giải ngân'], SETTLEMENT:['database','loan','Tất toán'], PAYMENT:['database','loan','Thanh toán'],
  };
  const timeline = [...(detail?.timeline ?? []), ...(evidence?.events ?? [])];
  for (const event of timeline) {
    const meta=phaseMeta[event.phase ?? ''];
    if (!meta || (event.phase==='CONTRACT' && rounds.length && event.status!=='NOT_RUN')) continue;
    const title=event.phase==='CONTRACT' && event.status==='CANCELLED'?'Smart Contract · Đã dừng thẩm định':meta[2];
    nodes.push({id:'timeline-'+event.id,title:event.label ?? title,actor:meta[0],stage:meta[1],
      status:event.status,at:at(event.occurredAt),description:event.message ?? statusLabel(event.status),
      input:[['Nguồn',event.from],['Thành phần',event.actor]],output:[['Đích',event.to]]});
  }
  for (const proof of detail?.blockchain?.proofs ?? []) {
    if (!proof.confirmedAt) continue;
    nodes.push({id:'lifecycle-proof-'+proof.ref,title:proof.kind==='OVERDUE_DAY'?'Bằng chứng quá hạn':'Bằng chứng giải ngân',
      actor:'stellar',stage:'loan',status:'CONFIRMED',at:proof.confirmedAt,description:'Bằng chứng của vòng đời khoản vay.',proof});
  }
  if (evidence?.ai) {
    const ai=evidence.ai;
    nodes.push({id:'ai',title:'Diễn giải báo cáo',actor:'ai',stage:'ai',status:ai.status,at:ai.completedAt ?? ai.startedAt,
      description:'AI diễn giải kết quả thẩm định từ dữ kiện do hệ thống cung cấp.',
      input:[['Dữ liệu','Điều kiện, điểm số và kết quả quy tắc'],['Mô hình',ai.model]],output:[['Kết quả',detail?.assessment?.explanation]]});
  }
  if (detail?.loan?.disbursedAt) nodes.push({id:'loan',title:'Ghi nhận khoản vay và lịch kỳ trả',actor:'database',stage:'loan',
    status:'COMPLETED',at:detail.loan.disbursedAt,description:'Hệ thống tạo khoản vay và lịch thanh toán sau khi xác nhận giải ngân.',
    output:[['Mã khoản vay',detail.loan.id],['Kỳ hạn (tháng)',detail.loan.termMonths]]});
  const lastLive=live.at(-1);
  const cancelledEvaluation = lastLive?.phase==='EVALUATING' && lastLive.status==='CANCELLED';
  for (const event of detail?.progress ?? []) {
    if (cancelledEvaluation || event.occurredAt || event.status!=='PENDING') continue;
    if (event.phase==='REPORT' && timeline.some(item=>item.phase==='CONTRACT')) {
      nodes.push({id:'report-pending',title:'Chuẩn bị báo cáo thẩm định',actor:'backend',stage:'ai',
        status:'PENDING',at:null,description:event.message ?? 'Báo cáo đang được chuẩn bị.'});
    }
    if (event.phase==='LENDER' || event.phase==='FINTRUST') {
      nodes.push({id:'review-pending',title:event.phase==='LENDER'?'Chờ ngân hàng xác nhận':'Chờ Admin xem xét',
        actor:'reviewer',stage:'loan',status:'PENDING',at:null,description:event.message ?? 'Đang chờ quyết định.'});
    }
  }
  if (lastLive?.phase==='EVALUATING' && !timeline.some(event=>event.phase==='CONTRACT') && !second
    && (!first || (request?.status==='COMPLETED' && (lastLive.occurredAt ?? '') > first.occurredAt))) {
    nodes.push({id:'live-evaluation',title:cancelledEvaluation?'Smart Contract · Đã dừng thẩm định':first?'Smart Contract · Đang xét lại':'Smart Contract · Đang kiểm tra',
      actor:'contract',stage:'contract',status:lastLive.status,at:at(lastLive.occurredAt),
      description:cancelledEvaluation?'Hồ sơ đã đóng khi Smart Contract chưa trả kết quả.':'Trạng thái trực tiếp từ bộ xử lý thẩm định.'});
  }
  if (!detail?.timeline?.length) {
    for(const event of live) {
      if(event.phase==='SUBMITTED' || event.phase==='EVALUATING') continue;
      nodes.push({id:'live-'+event.id,title:event.label ?? phaseMeta[event.phase ?? '']?.[2] ?? 'Xử lý hồ sơ',
        actor:phaseMeta[event.phase ?? '']?.[0] ?? 'contract',stage:phaseMeta[event.phase ?? '']?.[1] ?? 'contract',
        status:event.status,at:at(event.occurredAt),description:event.message ?? statusLabel(event.status)});
    }
  }
  const sorted = nodes.sort((left,right)=>(left.at ?? '9999').localeCompare(right.at ?? '9999'));
  const byId = new Map(sorted.map(node=>[node.id,node]));
  const placed = new Set<string>();
  const ordered: WorkflowNode[] = [];
  function place(node: WorkflowNode) {
    if (placed.has(node.id)) return;
    placed.add(node.id);
    for (const id of node.parentIds ?? []) {
      const parent=byId.get(id);
      if (parent) place(parent);
    }
    ordered.push(node);
  }
  sorted.forEach(place);
  return ordered;
}
