import { usePageSnapshot } from '../../../hooks/usePageSnapshot';
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, Building2, Copy, FileText, UserRound } from 'lucide-react';
import { Button } from '../../../components/Button';
import { LoanApplicationPdfAction } from '../../../components/LoanApplicationPdfAction';
import { buildStellarExplorerUrl } from '../../../components/StellarProofSection';
import { Badge } from '../../../components/StatusBadge';
import { v2Phase06Client } from '../../../services/v2Phase06Client';
import type { AssessmentDetail, AssessmentEvent, AssessmentProof } from '../../../types/assessmentRemake';
import type { ProjectedDtiEvidence, V2Application, V2PayoutReceipt, V2Report, V2ReviewScope } from '../../../types/v2Phase06';
import { formatDateTime, formatVnd } from '../../../utils/format';
import { formatDomainReasonCode } from '../../../utils/lendingDemoMeta';
import { applicationContractStatus, assessmentStatus, bankApplicationStatus, contractStatus, phaseLabels, preparationStatus } from './assessmentPresentation';
import { ApplicationLookupRecords } from '../../admin/lookup/ApplicationLookupRecords';
import { WorkflowVisualizer } from '../../admin/workflow/WorkflowVisualizer';
import './assessment.css';

const tabs = [
  ['summary', 'Tổng quan'],
  ['assessment', 'Thẩm định'],
  ['blockchain', 'Blockchain'],
  ['documents', 'Tài liệu'],
  ['timeline', 'Lịch sử'],
  ['loan', 'Khoản vay'],
] as const;

const milestones = [
  ['Tiếp nhận', ['SUBMITTED']],
  ['Thẩm định', ['CONTRACT', 'REPORT']],
  ['FinTrust', ['FINTRUST']],
  ['Ngân hàng', ['HANDOFF', 'LENDER']],
  ['Giải ngân', ['TERMS', 'PAYOUT']],
  ['Theo dõi', ['SETTLEMENT']],
] as const;

const money = (value?: number | null) => value == null ? 'Chưa phát sinh' : formatVnd(value);
const display = (value?: string | number | null) => value ?? 'Chưa có';
const dateTime = (value?: string | null) => value ? formatDateTime(value) : 'Chưa có';

function Metadata({ values }: { values: [string, ReactNode][] }) {
  return <dl className="ft-remake-metrics">
    {values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

function ProjectedDtiSummary({ evidence }: { evidence: ProjectedDtiEvidence }) {
  const result = contractStatus(evidence.status);
  return <>
    <p>{evidence.formula}</p>
    <Metadata values={[
      ['DTI dự kiến', evidence.roundedToLimit ? `${evidence.actual} (vượt ngưỡng trước khi làm tròn)` : display(evidence.actual)],
      ['Ngưỡng DTI', `≤ ${evidence.limit}`],
      ['Kết quả DTI', <Badge tone={result.tone}>{result.label}</Badge>],
    ]} />
  </>;
}

type DetailProps = {
  scope?: V2ReviewScope;
  lender?: { isStaff: boolean; timeline: AssessmentEvent[]; receipt: V2PayoutReceipt | null };
  app: V2Application;
  detail?: AssessmentDetail | null;
  report: V2Report | null;
  reviewAction: ReactNode;
  nextActions: ReactNode;
  onOpenReport: () => void;
};

export function AssessmentDetailTabs({ scope = 'admin', lender, app, detail, report, reviewAction, nextActions, onOpenReport }: DetailProps) {
  const [activeTab, setActiveTab] = usePageSnapshot<(typeof tabs)[number][0]>(scope+'-detail-tab:'+app.id, 'summary');
  const [workflowOpen, setWorkflowOpen] = useState(false);
  const id = useId();
  const business = (scope === 'lender' ? bankApplicationStatus : assessmentStatus)(app.status);
  const summary = detail?.summary;
  const assessment = detail?.assessment;
  const isLender = scope === 'lender';
  const componentScores = isLender ? lender?.isStaff ? null : report?.components : assessment?.components;
  const scoreModel = assessment?.modelVersion ?? report?.modelVersion;
  const modernScore = scoreModel === 'FTS-DEMO-0.2';
  const contract = contractStatus(assessment?.contractStatus ?? summary?.contract?.status ?? app.lenderContractStatus ?? applicationContractStatus(app));
  const payoutAmount = lender?.receipt?.amountVnd ?? app.payout?.disbursedAmountVnd ?? app.payout?.amountVnd;
  const timeline = lender?.timeline ?? detail?.timeline ?? [];
  const checks = lender?.isStaff ? [] : assessment?.checks ?? app.lenderChecks ?? [];
  const reportButton = lender?.isStaff ? 'Xem báo cáo rút gọn (PDF)' : 'Xem báo cáo PDF';
  const reportStatus = assessment?.reportStatus ?? (report ? 'READY' :
    app.status === 'ANALYZING' || app.status === 'SUBMITTED' ? 'PENDING' : null);
  const reportMeta = preparationStatus(reportStatus, 'report');
  const ai = preparationStatus(assessment?.aiStatus, 'ai');
  const mayReadReport = detail?.availableActions?.canViewAssessmentReport ?? Boolean(report);
  const fts = assessment?.fts?.score ?? assessment?.fts?.total ?? app.ftsFloorAssessment?.score;
  const ftsFloor = assessment?.fts?.minimum ?? app.ftsFloorAssessment?.minFts;
  const policy = assessment?.policyVersion ?? app.adjudication?.policyVersion;
  const intake = detail?.blockchain ?? app.blockchainProof;
  const proofRows: AssessmentProof[] = [
    ...(intake && (intake.status || intake.txHash) ? [{ ...intake, kind: 'INTAKE' }] : []),
    ...(detail?.blockchain?.proofs ?? []),
  ];

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
      offsets[event.key] ? (index + offsets[event.key] + tabs.length) % tabs.length : null;
    if (next === null) return;
    event.preventDefault();
    setActiveTab(tabs[next][0]);
    document.getElementById(`${id}-tab-${tabs[next][0]}`)?.focus();
  }

  const aiPanel = (
    <section className="ft-card ft-card-pad ft-stack-sm">
      <h3>Diễn giải FinTrustAI</h3>
      <div className="ft-row ft-remake-wrap"><Badge tone={ai.tone}>{ai.label}</Badge>{assessment?.reportSource && <small>Nguồn {assessment.reportSource}</small>}</div>
      {assessment?.explanation && <p>{assessment.explanation}</p>}
      {assessment?.projectedDti && <ProjectedDtiSummary evidence={assessment.projectedDti} />}
    </section>
  );

  return (
    <div className="ft-remake ft-stack-md">
      <section className="ft-card ft-card-pad ft-stack-md" aria-label="Thông tin chi tiết hồ sơ vay">
        <div className="ft-row-between ft-remake-wrap">
          <div className="ft-stack-xs"><h2>Hồ sơ <span className="ft-remake-code">{app.id}</span></h2><small>Nộp {dateTime(app.submittedAt)}{app.updatedAt && ` · Cập nhật ${dateTime(app.updatedAt)}`}</small></div>
          <Badge tone={business.tone}>{business.label}</Badge>
        </div>
        <div className="ft-remake-parties">
          <span><UserRound size={18} aria-hidden="true" />{lender?.isStaff ? 'Người vay' : summary?.borrower?.displayName ?? app.borrowerName ?? 'Người vay'}</span>
          <ArrowLeftRight size={17} aria-hidden="true" />
          <span><Building2 size={18} aria-hidden="true" />{summary?.lender?.name ?? app.organizationName ?? 'Tổ chức cho vay'}</span>
        </div>
        <Metadata values={[
          ['Gói vay', summary?.package?.name ?? app.packageName ?? 'Chưa có'],
          ['Phiên bản chính sách', display(policy)],
          ['Tiền đề nghị', money(app.amountVnd)],
          ['Đã giải ngân', money(payoutAmount ?? detail?.loan?.amountVnd)],
          ['Kỳ hạn', `${app.termMonths} tháng`],
          ['Lãi suất năm', (summary?.annualInterestPct ?? app.annualInterestPct) != null ? `${summary?.annualInterestPct ?? app.annualInterestPct}%` : 'Chưa có'],
          isLender ? ['Chế độ giải ngân', app.adjudication?.outcome === 'CONTRACT_FAIL' ? 'Ngân hàng xác nhận thủ công' : app.disbursementMode === 'AUTO' ? 'Tự động' : app.disbursementMode === 'MANUAL' ? 'Thủ công' : 'Chưa có']
            : ['Hoa hồng', money(detail?.commission?.amountVnd)],
        ]} />
        <Progress events={lender?.timeline ?? detail?.progress ?? []} submittedAt={app.submittedAt} businessStatus={app.status} />
      </section>

      <div className="ft-remake-tabs" role="tablist" aria-label={isLender ? 'Thông tin hồ sơ vay của ngân hàng' : 'Thông tin thẩm định hồ sơ'}>
        {tabs.map(([key, label], index) => <button key={key} id={`${id}-tab-${key}`} type="button" role="tab" aria-selected={key === activeTab} aria-controls={`${id}-panel-${key}`} tabIndex={key === activeTab ? 0 : -1} onClick={() => setActiveTab(key)} onKeyDown={(event) => onTabKeyDown(event, index)}>{label}</button>)}
      </div>

      <div className="ft-stack-md" role="tabpanel" key={activeTab} id={`${id}-panel-${activeTab}`} aria-labelledby={`${id}-tab-${activeTab}`} tabIndex={0}>
        {activeTab === 'summary' && <>
          <section className="ft-card ft-card-pad ft-stack-md">
            <h3>Kết quả và bước tiếp theo</h3>
            <Metadata values={[
              lender?.isStaff ? ['Thẩm định', 'Báo cáo rút gọn'] : ['Smart Contract', <Badge tone={contract.tone}>{contract.label}</Badge>],
              ['Báo cáo PDF', <Badge tone={reportMeta.tone}>{reportMeta.label}</Badge>],
              isLender ? ['Phân công', app.disbursementMode === 'AUTO' && app.adjudication?.outcome !== 'CONTRACT_FAIL' ? 'Xử lý tự động' :
                lender?.isStaff ? 'Phân công cho bạn' : app.assignedMemberName ?? (app.assignedMemberId ? 'Đã phân công' : 'Chưa phân công')]
                : ['Bên đang xử lý', detail?.summary?.currentOwner ?? 'Chưa xác nhận'],
              ['Bước tiếp theo', isLender ? lenderNextStep(app) : detail?.summary?.nextStep ?? business.label],
            ]} />
            {app.publicReason && <p>{app.publicReason}</p>}
            {isLender && mayReadReport && <div><Button variant="outline" onClick={onOpenReport}>{reportButton}</Button></div>}
            {!isLender && nextActions}
          </section>
          {isLender ? nextActions : aiPanel}
        </>}

        {activeTab === 'assessment' && <>
          {!isLender && <ApplicationLookupRecords
            applicationId={app.id}
            pending={app.status === 'SUBMITTED' || app.status === 'ANALYZING'}
          />}
          <section className="ft-card ft-card-pad ft-stack-md">
            <div className="ft-row-between ft-remake-wrap">
              <h3>{lender?.isStaff ? 'Thẩm định FinTrust' : 'Kết quả Smart Contract'}</h3>
              {lender?.isStaff ? <Badge tone="neutral">Báo cáo rút gọn</Badge> : <Badge tone={contract.tone}>{contract.label}</Badge>}
            </div>
            {!lender?.isStaff && <Metadata values={[
              ['FTS lúc nộp', display(fts ?? (isLender ? report?.score : null))],
              ['Điểm sàn', display(ftsFloor)],
              ['Policy', display(policy)],
              ['Phiên bản dữ liệu', display(assessment?.snapshotRevision ?? app.adjudication?.borrowerRevision)],
            ]} />}
            {assessment?.execution && <Metadata values={[
              ['Môi trường thực thi', assessment.execution.network.toUpperCase()],
              ['Mã giao dịch xét duyệt', assessment.execution.txHash],
              ['Địa chỉ contract xét duyệt', assessment.execution.contractId],
              ['Ledger xét duyệt', assessment.execution.ledger],
            ]} />}
            {assessment?.exception && <Metadata values={[
              ['Quyết định ngoại lệ', assessment.exception.reason],
              ['Các điều kiện đã trượt', assessment.exception.failedRules.join(', ')],
              ['Thời điểm quyết định', dateTime(assessment.exception.decidedAt)],
            ]} />}
            {componentScores && <Metadata values={modernScore ? [
              ['Mô hình FTS', scoreModel],
              ['FTS xét duyệt', display(assessment?.assessedTotal ?? report?.score)],
              ['Khả năng trả nợ · 30%', display(componentScores.repaymentCapacity)],
              ['Khả năng tích lũy · 25%', display(componentScores.savings)],
              ['Quỹ dự phòng · 25%', display(componentScores.reserve)],
              ['Ổn định thu nhập · 20%', display(componentScores.incomeStability)],
            ] : [
              ['Mô hình FTS', display(scoreModel)],
              ['Dòng tiền', display(componentScores.cashFlow)],
              ['Khả năng trả nợ', display(componentScores.repaymentCapacity)],
              ['Tiết kiệm', display(componentScores.savings)],
              ['Dự phòng', display(componentScores.reserve)],
              ['Ổn định thu nhập', display(componentScores.incomeStability)],
            ]} />}
            {isLender && !lender?.isStaff && Boolean(app.adjudication?.reasonCodes?.length) &&
              <ul>{app.adjudication?.reasonCodes?.map(code => <li key={code}>{formatDomainReasonCode(code)}</li>)}</ul>}
            {checks.length ? <div className="ft-table-wrap" tabIndex={0} aria-label="Bảng kiểm tra từng điều kiện">
              <table className="ft-table"><thead><tr><th scope="col">Điều kiện</th><th scope="col">Thực tế</th><th scope="col">Yêu cầu</th><th scope="col">Thực thi</th><th scope="col">Kết quả</th></tr></thead><tbody>
                {checks.map((check) => {
                  const checkMeta = contractStatus(check.status);
                  return <tr key={check.code}><th scope="row"><div>{check.label} <code>{check.code}</code></div>{check.description && <small>{check.description}</small>}</th><td>{display(check.actual)}</td><td>{display(check.requirement)}</td><td>{display(check.executor)}</td><td><Badge tone={checkMeta.tone}>{checkMeta.label}</Badge>{check.reasonCode && <div><small>{check.reasonCode} · {formatDomainReasonCode(check.reasonCode)}</small></div>}</td></tr>;
                })}
              </tbody></table>
            </div> : <p role="status">{lender?.isStaff ? 'Xem kết quả được chia sẻ trong báo cáo rút gọn.' : contract.label === 'Đang kiểm tra'
              ? 'Đang chờ kết quả từng điều kiện.' : 'Chưa có dữ liệu từng điều kiện.'}</p>}
          </section>
          <section className="ft-card ft-card-pad ft-stack-sm">
            <div className="ft-row-between ft-remake-wrap"><h3>Báo cáo thẩm định</h3><Badge tone={reportMeta.tone}>{reportMeta.label}</Badge></div>
            {isLender && report?.summary && <p>{report.summary}</p>}
            {isLender && !lender?.isStaff && report?.projectedDti && <ProjectedDtiSummary evidence={report.projectedDti} />}
            {isLender && report && <small>{report.viewedAt ? 'Bạn đã đánh dấu đã xem' : 'Bạn chưa đánh dấu đã xem'} · Phiên bản {report.pdfVersion}</small>}
            {mayReadReport && <div><Button variant="outline" onClick={onOpenReport}>{isLender ? reportButton : 'Xem báo cáo'}</Button></div>}
          </section>
          {!isLender && aiPanel}
          {reviewAction}
        </>}

        {activeTab === 'blockchain' && <>
          <ProofInspector proofs={proofRows} evaluationMode={detail?.blockchain?.evaluationMode} />
          {!isLender && <ApplicationLookupRecords applicationId={app.id} pending view="proof" />}
        </>}
        {activeTab === 'documents' && <Documents scope={scope} app={app} detail={detail} report={report} mayReadReport={mayReadReport} reportStatus={reportStatus} onOpenReport={onOpenReport} />}
        {activeTab === 'timeline' && <>
          {!isLender && detail?.summary && <div>
            <Button variant="outline" onClick={()=>setWorkflowOpen(true)}>Mở Workflow Visualizer</Button>
            {workflowOpen && createPortal(<div className="ft-demo-preview-live ft-wf-overlay">
              <WorkflowVisualizer key={app.id} applicationId={app.id} liveEvents={[]}
                packageName={detail.summary.package?.name ?? undefined} onClose={()=>setWorkflowOpen(false)}/>
            </div>,document.body)}
          </div>}
          <Timeline events={timeline} onOpenReport={onOpenReport} mayReadReport={mayReadReport} currentReportPath={detail?.documents?.assessmentReport?.path ?? report?.pdfPath} />
          {!isLender && <ApplicationLookupRecords applicationId={app.id} pending={app.status === 'ANALYZING'} view="history" />}
        </>}
        {activeTab === 'loan' && <LoanSummary scope={scope} app={app} loan={detail?.loan} commission={detail?.commission} receipt={lender?.receipt} />}
      </div>
    </div>
  );
}

function lenderNextStep(app: V2Application) {
  switch (app.status) {
    case 'PENDING_BANK_CONFIRMATION': return 'Xem báo cáo và quyết định giải ngân.';
    case 'AWAITING_TERMS_ACCEPTANCE': return 'Chờ người vay xác nhận điều khoản.';
    case 'PAYOUT_PENDING': return 'Theo dõi kết quả giải ngân.';
    case 'PAYOUT_UNKNOWN': return 'Chờ kết quả đối soát giải ngân.';
    case 'DISBURSED': return 'Theo dõi khoản vay và biên nhận giải ngân.';
    default: return bankApplicationStatus(app.status).label;
  }
}

function Progress({ events, submittedAt, businessStatus }: { events: AssessmentEvent[]; submittedAt: string | null; businessStatus: string }) {
  const current = ['SUBMITTED', 'ANALYZING'].includes(businessStatus) ? 1 :
    ['WAITING_FINTRUST_ADMIN', 'FINTRUST_DECLINED'].includes(businessStatus) ? 2 :
    ['PENDING_BANK_CONFIRMATION', 'BANK_DECLINED'].includes(businessStatus) ? 3 :
    ['DISBURSED', 'SETTLED'].includes(businessStatus) ? 5 : 4;
  return <ol className="ft-remake-steps" aria-label="Tiến trình xử lý hồ sơ">
    {milestones.map(([label, phases], index) => {
      const event = [...events].reverse().find((record) => (phases as readonly string[]).includes(record.phase ?? ''));
      const occurredAt = event?.occurredAt ?? (index === 0 ? submittedAt : null);
      const stopped = /DECLINED|EXPIRED|FAILED|CANCELLED/.test(businessStatus);
      const text = event?.status === 'PENDING' || event?.status === 'IN_PROGRESS' ? 'Đang xử lý' :
        index === current && stopped ? 'Đã dừng' :
          index === current && index !== 5 ? 'Đang xử lý' :
            event || occurredAt ? 'Đã ghi nhận' : 'Chưa có';
      return <li key={label} aria-current={index === current ? 'step' : undefined}><strong>{label}</strong><small>{text}</small>{occurredAt && <small>{dateTime(occurredAt)}</small>}</li>;
    })}
  </ol>;
}

const proofKinds: Record<string, string> = {
  INTAKE: 'Tiếp nhận hồ sơ',
  DISBURSEMENT: 'Giải ngân',
  OVERDUE: 'Quá hạn',
  EXCEPTION: 'Quyết định ngoại lệ',
};
function ProofInspector({ proofs, evaluationMode }: { proofs: AssessmentProof[]; evaluationMode?: string | null }) {
  const [selected, setSelected] = useState(0);
  const [copyStatus, setCopyStatus] = useState('');
  const proof = proofs[selected] ?? proofs[0];
  const evaluation = evaluationMode === 'SOROBAN_LOCAL' ? 'Smart Contract chạy trên Soroban cục bộ.' :
    evaluationMode === 'SOROBAN_TESTNET' ? 'Smart Contract đã thực thi trên Stellar Testnet.' :
    evaluationMode === 'FIXTURE' ? 'Nguồn kết quả đánh giá là dữ liệu demo mô phỏng.' : null;
  if (!proof) return <section className="ft-card ft-card-pad ft-stack-sm"><h3>Bằng chứng Blockchain</h3>{evaluation && <p>{evaluation}</p>}<p>Chưa có bằng chứng để đối chiếu.</p></section>;
  const url = proof.status === 'CONFIRMED' && proof.network ? buildStellarExplorerUrl({
    status: 'CONFIRMED', network: proof.network, txHash: proof.txHash,
  }) : null;
  const values: [string, ReactNode][] = [
    ['Mạng', proof.network], ['Contract', proof.contractId], ['Phương thức', proof.method], ['Tham chiếu', proof.ref],
    ['Kết quả giao dịch', proof.status], ['Mã giao dịch', proof.txHash], ['Ledger', proof.ledger],
    ['Phiên bản policy', proof.policyVersion], ['Phiên bản dữ liệu', proof.snapshotRevision],
    ['Sự kiện', proof.event], ['Kết quả nghiệp vụ', proof.outcome],
    ['Xác nhận', proof.confirmedAt || proof.occurredAt ? dateTime(proof.confirmedAt ?? proof.occurredAt) : null],
  ];
  async function copyHash(hash: string) {
    try { await navigator.clipboard.writeText(hash); setCopyStatus('Đã sao chép mã giao dịch.'); }
    catch { setCopyStatus('Không thể sao chép tự động. Bạn có thể chọn mã và sao chép.'); }
  }
  return <div className="ft-remake-panels">
    <section className="ft-card ft-card-pad ft-stack-sm"><h3>Bằng chứng Blockchain</h3>
      {evaluation && <p>{evaluation}</p>}
      {proofs.map((item, index) => <Button key={item.id ?? item.ref ?? `${item.txHash ?? 'proof'}-${index}`} variant={proof === item ? 'secondary' : 'ghost'} onClick={() => { setSelected(index); setCopyStatus(''); }}>{item.event ?? item.method ?? proofKinds[item.kind ?? ''] ?? item.kind ?? 'Bằng chứng hồ sơ'}</Button>)}
    </section>
    <section className="ft-card ft-card-pad ft-stack-md"><h3>Thông tin bằng chứng</h3><Metadata values={values.filter(([, value]) => value != null && value !== '')} />
      <div className="ft-row ft-remake-wrap">
        {proof.txHash && <Button variant="outline" onClick={() => void copyHash(proof.txHash!)}><Copy size={15} aria-hidden="true" />Sao chép mã</Button>}
        {url && <a className="ft-btn ft-btn-outline" href={url} target="_blank" rel="noreferrer">Mở Stellar Testnet Explorer</a>}
      </div>
      {copyStatus && <p role="status">{copyStatus}</p>}
    </section>
  </div>;
}

function Documents({ scope, app, detail, report, mayReadReport, reportStatus, onOpenReport }: {
  scope: V2ReviewScope; app: V2Application; detail?: AssessmentDetail | null; report: V2Report | null;
  mayReadReport: boolean; reportStatus?: string | null; onOpenReport: () => void;
}) {
  const [preview, setPreview] = useState(false);
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const doc = detail?.documents?.loanApplication;
  const canReadProposal = detail?.availableActions?.canViewLoanApplication ?? !doc;
  const reportMeta = preparationStatus(reportStatus, 'report');
  useEffect(() => {
    if (!preview || !canReadProposal) return;
    let alive = true;
    let objectUrl: string | undefined;
    void v2Phase06Client.loanApplications.fetchPdf(scope, app.id).then((result) => {
      if (!alive) return;
      if (result.ok) {
        objectUrl = URL.createObjectURL(result.data.blob);
        setUrl(objectUrl);
      } else {
        setError(result.error.message);
      }
    });
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [app.id, canReadProposal, preview, retry, scope]);

  return <div className="ft-remake-panels">
    <section className="ft-card ft-card-pad ft-stack-md">
      <h3>Tài liệu hồ sơ</h3>
      <div className="ft-stack-sm"><strong>Hồ sơ đề nghị vay</strong>
        {canReadProposal ? <>
          <div><Button variant="outline" onClick={() => setPreview(true)}>Xem PDF đề nghị vay</Button></div>
          <LoanApplicationPdfAction scope={scope} applicationId={app.id} />
        </> : <p>Chưa có bản PDF khả dụng.</p>}
      </div>
      <div className="ft-stack-sm"><strong>Báo cáo thẩm định</strong><Badge tone={reportMeta.tone}>{reportMeta.label}</Badge>
        {report && <small>Phiên bản {report.pdfVersion} · {dateTime(report.generatedAt)}</small>}
        {mayReadReport && <div><Button variant="outline" onClick={onOpenReport}>Xem báo cáo PDF</Button></div>}
      </div>
    </section>
    <section className="ft-card ft-card-pad ft-stack-sm" aria-label="Xem trước hồ sơ đề nghị vay">
      {error ? <><p role="alert">{error}</p><Button variant="outline" onClick={() => { setError(''); setRetry((value) => value + 1); }}>Thử lại</Button></> :
        url ? <iframe className="ft-remake-pdf" src={url} title="Hồ sơ đề nghị vay" /> :
          preview ? <p role="status">Đang tải PDF đề nghị vay…</p> : <p>Chọn tài liệu để xem.</p>}
    </section>
  </div>;
}

const timelineActors: Record<string, string> = {
  BORROWER: 'Người vay', FINTRUST: 'FinTrust', LENDER: 'Ngân hàng',
  CONTRACT: 'Smart Contract', CONTRACT_AUTOMATION: 'FinTrust tự động',
  PLATFORM_ADMIN: 'Admin FinTrust', BANK_MEMBER: 'Ngân hàng', BANK_DELEGATION: 'Ngân hàng ủy quyền tự động',
};
const timelineActor = (actor?: string | null) => actor ? timelineActors[actor] ?? actor : '—';

function Timeline({ events, mayReadReport, onOpenReport, currentReportPath }: {
  events: AssessmentEvent[];
  mayReadReport: boolean;
  onOpenReport: () => void;
  currentReportPath?: string | null;
}) {
  const [filter, setFilter] = useState('');
  const phases = Array.from(new Set(events.map(({ phase }) => phase).filter(Boolean)));
  const selected = filter ? events.filter(({ phase }) => filter === phase) : events;
  return <section className="ft-card ft-card-pad ft-stack-md">
    <div className="ft-row-between ft-remake-wrap"><h3>Lịch sử xử lý và bàn giao</h3>
      {phases.length > 1 && <label>Loại sự kiện <select className="ft-select" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="">Tất cả</option>{phases.map((phase) => <option key={phase} value={phase}>{phaseLabels[phase ?? ''] ?? phase}</option>)}</select></label>}
    </div>
    {selected.length === 0 && <p>Chưa có lịch sử xử lý được ghi nhận.</p>}
    {selected.map((event) => <details key={event.id} className="ft-remake-detail-row">
      <summary><strong>{event.message ?? phaseLabels[event.phase ?? ''] ?? 'Cập nhật hồ sơ'}</strong>{event.occurredAt && <> · <small>{dateTime(event.occurredAt)}</small></>}</summary>
      <Metadata values={[
        ['Người thực hiện', timelineActor(event.actor)], ['Bên gửi', timelineActor(event.from)],
        ['Bên nhận', timelineActor(event.to)], ['Trạng thái', event.status],
      ]} />
      {event.proofRef && <small>Bằng chứng {event.proofRef}</small>}
      {mayReadReport && currentReportPath && event.documentPath === currentReportPath && <div><Button variant="ghost" onClick={onOpenReport}><FileText size={15} aria-hidden="true" />Mở báo cáo hiện hành</Button></div>}
    </details>)}
  </section>;
}

function LoanSummary({ scope, app, loan, commission, receipt }: {
  scope: V2ReviewScope; app: V2Application; loan?: AssessmentDetail['loan'];
  commission?: AssessmentDetail['commission']; receipt?: V2PayoutReceipt | null;
}) {
  const disbursed = app.status === 'DISBURSED' || app.status === 'SETTLED';
  return <section className="ft-card ft-card-pad ft-stack-md">
    <h3>Khoản vay</h3>
    {!disbursed ? <p>Thông tin khoản vay sẽ xuất hiện khi giải ngân được xác nhận.</p> : <>
      <Metadata values={[
        ['Mã khoản vay', display(loan?.id ?? app.loan?.id ?? app.loanId)],
        ['Số tiền đã giải ngân', money(receipt?.amountVnd ?? loan?.amountVnd ?? app.payout?.disbursedAmountVnd ?? app.payout?.amountVnd)],
        ['Xác nhận giải ngân', dateTime(receipt?.confirmedAt ?? loan?.disbursedAt ?? app.payout?.confirmedAt ?? app.loan?.disbursedAt)],
        ['Biên nhận', display(receipt?.reference ?? loan?.receipt?.reference ?? app.payout?.reference ?? app.payout?.providerReference)],
        ...(scope === 'lender' ? [
          ['Tài khoản nhận tiền', display(receipt?.accountMask ?? app.payout?.accountMask)],
          ['Trạng thái khoản vay', assessmentStatus(app.status).label],
        ] : [
        ['Dư gốc', money(loan?.outstandingPrincipalVnd)],
        ['Đã trả', money(loan?.paidAmountVnd)],
        ['Kỳ tới', dateTime(loan?.nextDueAt)],
        ['Quá hạn', loan?.overdueDays == null ? 'Chưa có' : `${loan.overdueDays} ngày`],
        ['AutoPay', typeof loan?.autoPay === 'boolean' ? loan.autoPay ? 'Đã bật' : 'Đã tắt' : display(loan?.autoPay)],
        ['Hoa hồng', money(commission?.amountVnd)],
        ['Trạng thái hoa hồng', display(commission?.status)],
        ]) as [string, ReactNode][],
      ]} />
      {loan?.installments?.length ? <div className="ft-table-wrap"><table className="ft-table"><thead><tr><th scope="col">Ngày đến hạn</th><th scope="col">Số tiền</th><th scope="col">Trạng thái</th></tr></thead><tbody>
        {loan.installments.map((term) => <tr key={term.id}><td>{dateTime(term.dueAt)}</td><td>{money(term.amountVnd)}</td><td>{term.status}</td></tr>)}
      </tbody></table></div> : scope === 'admin' && <p>Chưa có lịch từng kỳ trong dữ liệu hiện tại.</p>}
    </>}
  </section>;
}
