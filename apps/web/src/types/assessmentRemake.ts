import type { ProjectedDtiEvidence, V2Application, V2ReportComponents } from './v2Phase06';

export interface AssessmentListItem {
  id: string;
  submittedAt: string;
  updatedAt: string | null;
  status: string;
  borrower: { displayName: string | null };
  lender: { id: string; name: string | null };
  package: { name: string | null; version: string | number | null };
  amountVnd: number;
  termMonths: number;
  ftsAtSubmission: number | null;
  contract: { status: string; policyVersion: number | null; txHashShort: string | null };
}

export interface AssessmentListPage {
  items: AssessmentListItem[];
  nextCursor: string | null;
  summary: { total: number; byStatus: Record<string, number> };
}

export interface AssessmentCheck {
  code: string;
  label: string;
  description?: string | null;
  actual?: string | number | null;
  requirement?: string | number | null;
  executor?: string | null;
  status: string;
  reasonCode?: string | null;
}

export interface AssessmentExecution {
  network: 'local' | 'mock' | 'testnet';
  contractId?: string;
  txHash?: string;
  ledger?: number;
  event?: string;
}

export interface AssessmentState {
  execution?: AssessmentExecution;
  exception?: {actorId: string; reason: string; decidedAt: string; failedRules: string[]};
  contractStatus: string;
  policyVersion?: number | null;
  snapshotRevision?: number | null;
  modelVersion?: string | null;
  assessedTotal?: number | null;
  components?: V2ReportComponents | null;
  fts?: { total?: number | null; score?: number | null; minimum?: number | null; outcome?: string | null } | null;
  checks: AssessmentCheck[];
  reportStatus: string;
  aiStatus: string;
  reportSource?: string | null;
  explanation?: string | null;
  projectedDti?: ProjectedDtiEvidence;
}

export interface AssessmentDocument {
  status: string;
  path?: string | null;
  versionId?: string | null;
  version?: number | null;
  viewedAt?: string | null;
  createdAt?: string | null;
}

export interface AssessmentEvent {
  id: string;
  phase?: string;
  status: string;
  occurredAt?: string | null;
  actor?: string | null;
  from?: string | null;
  to?: string | null;
  message?: string | null;
  documentPath?: string | null;
  proofRef?: string | null;
  label?: string | null;
}

export interface AssessmentProof {
  id?: string;
  ref?: string;
  kind?: string;
  status?: string | null;
  network?: string | null;
  contractId?: string | null;
  method?: string | null;
  txHash?: string | null;
  ledger?: number | null;
  confirmedAt?: string | null;
  occurredAt?: string | null;
  policyVersion?: number | null;
  snapshotRevision?: number | null;
  modelVersion?: string | null;
  assessedTotal?: number | null;
  components?: V2ReportComponents | null;
  event?: string | null;
  outcome?: string | null;
}

export type AssessmentDetail = V2Application & {
  application?: V2Application;
  workflow?: WorkflowEvidence;
  summary?: Partial<AssessmentListItem> & {
    annualInterestPct?: number | null;
    disbursedAmountVnd?: number | null;
    currentOwner?: string | null;
    nextStep?: string | null;
  };
  progress?: AssessmentEvent[];
  assessment?: AssessmentState;
  documents?: { loanApplication?: AssessmentDocument; assessmentReport?: AssessmentDocument };
  blockchain?: (AssessmentProof & { evaluationMode?: string | null; proofs?: AssessmentProof[] }) | null;
  timeline?: AssessmentEvent[];
  loan?: {
    id?: string;
    status?: string;
    termMonths?: number | null;
    disbursedAt?: string | null;
    settledAt?: string | null;
    receipt?: { reference?: string | null; amountVnd?: number | null; confirmedAt?: string | null } | null;
    amountVnd?: number | null;
    outstandingPrincipalVnd?: number | null;
    paidAmountVnd?: number | null;
    nextDueAt?: string | null;
    overdueDays?: number | null;
    autoPay?: string | boolean | null;
    installments?: { id: string; dueAt?: string | null; amountVnd?: number | null; status: string }[];
  } | null;
  commission?: {
    amountVnd?: number | null;
    status?: string | null;
    collectedAt?: string | null;
    updatedAt?: string | null;
  } | null;
  availableActions?: {
    canViewLoanApplication: boolean;
    canViewAssessmentReport: boolean;
    canReissueReport: boolean;
    canDecide: boolean;
    canReconcilePayout: boolean;
  };
};

interface WorkflowScoreComponents {
  cashFlow: number;
  repaymentCapacity: number;
  savings?: number | null;
  reserve?: number | null;
  incomeStability?: number | null;
}

interface WorkflowScoreMetrics {
  dtiPct: number;
  srPct: number;
  efMonths: number;
  cvPct: number;
}

export interface WorkflowEvidence {
  linkedBank: string | null;
  baseline: { income: string | null; expenses: string | null; monthlyObligation: string; outstandingDebt: string; revision: string; fts: number | null; occurredAt: string; modelVersion?: string; windowEndMonth?: string | null; metrics?: WorkflowScoreMetrics | null } & WorkflowScoreComponents | null;
  rounds: {
    round: 1 | 2;
    occurredAt: string;
    snapshotAt: string;
    fts: number | null;
    outcome: string;
    revision: string;
    checks: AssessmentCheck[];
    modelVersion?: string;
    metrics?: WorkflowScoreMetrics | null;
    components: WorkflowScoreComponents;
    execution?: AssessmentExecution;
    proof: (AssessmentProof & { digest?: string | null }) | null;
  }[];
  events: AssessmentEvent[];
  ai: { status: string; startedAt: string; completedAt: string | null; model: string | null } | null;
}
