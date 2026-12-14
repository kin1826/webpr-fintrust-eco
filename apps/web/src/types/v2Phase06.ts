import type { AssessmentCheck } from './assessmentRemake';

export const V2_PHASE06_CONTRACT_VERSION = 'fintrust-v0.2-phase06.1' as const;

export type V2ApplicationStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'ANALYZING'
  | 'WAITING_FINTRUST_ADMIN'
  | 'FINTRUST_DECLINED'
  | 'PENDING_BANK_CONFIRMATION'
  | 'BANK_DECLINED'
  | 'AWAITING_TERMS_ACCEPTANCE'
  | 'TERMS_EXPIRED'
  | 'PAYOUT_PENDING'
  | 'PAYOUT_UNKNOWN'
  | 'PAYOUT_FAILED'
  | 'DISBURSED'
  | 'SETTLED';

export type V2AdjudicationProcessingStatus =
  | 'QUEUED'
  | 'EVALUATING'
  | 'DATA_REQUIRED'
  | 'RPC_RETRY'
  | 'REPORT_PENDING'
  | 'COMPLETE';

export type V2AdjudicationOutcome =
  | 'CONTRACT_PASS'
  | 'CONTRACT_FAIL'
  | 'FLOOR_NOT_MET'
  | 'DATA_REQUIRED';

export type V2AdjudicationSource = 'CONTRACT' | 'BACKEND_FLOOR' | 'ADMIN';

export type V2DomainReasonCode =
  | 'FTS_FLOOR'
  | 'CASH_FLOW'
  | 'REPAYMENT_CAPACITY'
  | 'SAVINGS'
  | 'RESERVE'
  | 'INCOME_STABILITY'
  | 'PROJECTED_OBLIGATION'
  | 'PROJECTED_DTI'
  | 'ACTIVE_OVERDUE'
  | 'LATE_HISTORY'
  | 'AMOUNT'
  | 'TERM';

export type V2DecisionSource =
  | 'CONTRACT_AUTOMATION'
  | 'FINTRUST_ADMIN'
  | 'BANK_MEMBER'
  | 'BANK_DELEGATION';

export type V2ReportSource = 'GEMINI' | 'AI_PROVIDER' | 'TEMPLATE_FALLBACK';
export type V2ReportAudience = 'ADMIN' | 'LENDER' | 'LENDER_STAFF';

export interface V2Adjudication {
  processingStatus: V2AdjudicationProcessingStatus;
  outcome: V2AdjudicationOutcome | null;
  source: V2AdjudicationSource | null;
  reasonCodes: string[] | null;
  policyId?: string | null;
  policyVersion?: number | null;
  borrowerRevision?: number | null;
  assessedAt?: string | null;
}

export interface V2DecisionRecord {
  stage: 'FINTRUST' | 'BANK';
  decision: 'APPROVE' | 'DECLINE' | 'AGREE';
  source: V2DecisionSource;
  actorId: string | null;
  reason: string | null;
  decidedAt: string;
}

export interface V2ApplicationDecisions {
  fintrust: V2DecisionRecord | null;
  bank: V2DecisionRecord | null;
}

export interface V2PayoutDetail {
  status: 'PAYOUT_PENDING' | 'PAYOUT_UNKNOWN' | 'PAYOUT_FAILED' | 'DISBURSED' | 'SETTLED';
  disbursedAmountVnd?: number | null;
  amountVnd?: number | null;
  providerReference?: string | null;
  reference?: string | null;
  accountMask?: string | null;
  confirmedAt?: string | null;
  failureReason?: string | null;
}

export interface V2LenderAnalysisNotice {
  id: string;
  status: 'ANALYZING';
  message: string;
}

export function isLenderAnalysisNotice(
  value: V2Application | V2LenderAnalysisNotice | null | undefined,
): value is V2LenderAnalysisNotice {
  return Boolean(
    value &&
      value.status === 'ANALYZING' &&
      !('organizationId' in value) &&
      'message' in value,
  );
}

export type V2ReviewScope = 'admin' | 'lender';

export type V2AdminDecisionAction = 'APPROVE' | 'DECLINE';

export type V2BlockchainProofStatus = 'PENDING' | 'CONFIRMED' | 'FAILED';

export type V2FtsFloorOutcome = 'NO_FLOOR' | 'MEETS_FLOOR' | 'BELOW_FLOOR';

export interface V2FtsFloorAssessment {
  score: number;
  minFts: number | null;
  outcome: V2FtsFloorOutcome;
}

export interface V2BlockchainProof {
  status: V2BlockchainProofStatus;
  network: string;
  contractId?: string | null;
  txHash?: string | null;
  confirmedAt?: string | null;
}

export interface V2PayoutReceipt {
  reference: string;
  amountVnd: number;
  accountMask: string;
  confirmedAt?: string;
}

export interface V2BorrowerApplicationDetail {
  application: V2Application;
  receipt: V2PayoutReceipt | null;
}

export interface V2Application {
  id: string;
  organizationId: string;
  packageId: string;
  packageVersionId: string;
  amountVnd: number;
  termMonths: number;
  status: V2ApplicationStatus;
  submittedAt: string | null;
  publicReason: string | null;
  assignedMemberId?: string | null;
  /** Optional display metadata when returned by fixture or enriched view */
  borrowerName?: string;
  packageName?: string;
  packageVersionNumber?: number;
  annualInterestPct?: number;
  lenderContractStatus?: string;
  lenderChecks?: AssessmentCheck[];
  organizationName?: string;
  assignedMemberName?: string | null;
  /** v0.4 FLOOR-MANUAL-REVIEW: FTS score vs package version floor at submission (null when hidden by role or unset) */
  ftsFloorAssessment?: V2FtsFloorAssessment | null;
  /** lending-demo-api-v1 adjudication, decisions, disbursement & handoff metadata */
  adjudication?: V2Adjudication | null;
  decisions?: V2ApplicationDecisions | null;
  disbursementMode?: 'MANUAL' | 'AUTO';
  lenderHandedOffAt?: string | null;
  payout?: V2PayoutDetail | null;
  loanId?: string | null;
  loan?: { id?: string; status?: string; disbursedAt?: string | null } | null;
  updatedAt?: string | null;
  /** BE-05 Stellar blockchain proof (null for legacy, omitted when integration disabled) */
  blockchainProof?: V2BlockchainProof | null;
  /** Present when Admin without review scope reads /admin/applications/:id */
  auditEvents?: Array<{
    action: string;
    createdAt: string;
    actorRole?: string;
  }>;
}

export interface V2ReportComponents {
  D?: number | null;
  A?: number | null;
  R?: number | null;
  I?: number | null;
  cashFlow?: number | null;
  repaymentCapacity?: number | null;
  savings?: number | null;
  reserve?: number | null;
  incomeStability?: number | null;
}

export interface ProjectedDtiEvidence {
  formula: string;
  actual: string | null;
  limit: string;
  status: string;
  roundedToLimit?: boolean;
}

export interface V2Report {
  id: string;
  applicationId: string;
  version: string;
  modelVersion: string;
  score: number | null;
  components: V2ReportComponents | null;
  projectedDti?: ProjectedDtiEvidence;
  summary: string;
  generatedAt: string;
  /** fintrust-v0.2-phase06.1 PDF & per-user acknowledgement fields */
  pdfVersionId: string;
  pdfVersion: number;
  pdfPath: string;
  viewedAt: string | null;
  /** lending-demo-api-v1 scoped report metadata */
  audience?: V2ReportAudience;
  source?: V2ReportSource;
  templateVersion?: string | null;
  narrativeModel?: string | null;
}

export interface V2ReportViewConfirmation {
  applicationId: string;
  reportVersionId: string;
  viewedAt: string;
}

export interface V2ReportPdfPayload {
  blob: Blob;
  filename: string;
  pdfVersionId: string;
  pdfVersion: number;
  contentType: string;
}

export interface V2LoanApplicationPdfPayload {
  blob: Blob;
  filename: string;
  contentType: string;
}

export interface V2InboxItem {
  id: string;
  applicationId: string;
  event: string;
  reportId: string | null;
  createdAt: string;
  readAt: string | null;
  title?: string;
  summary?: string;
}
