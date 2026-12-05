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
  | 'DISBURSED';

export type V2ReviewScope = 'admin' | 'lender';

export type V2AdminDecisionAction = 'APPROVE' | 'DECLINE';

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
  organizationName?: string;
  assignedMemberName?: string | null;
  /** Present when Admin without review scope reads /admin/applications/:id */
  auditEvents?: Array<{
    action: string;
    createdAt: string;
    actorRole?: string;
  }>;
}

export interface V2ReportComponents {
  D: number | null;
  A: number | null;
  R: number | null;
  I: number | null;
}

export interface V2Report {
  id: string;
  applicationId: string;
  version: string;
  modelVersion: string;
  score: number | null;
  components: V2ReportComponents | null;
  summary: string;
  generatedAt: string;
  /** fintrust-v0.2-phase06.1 PDF & per-user acknowledgement fields */
  pdfVersionId: string;
  pdfVersion: number;
  pdfPath: string;
  viewedAt: string | null;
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
