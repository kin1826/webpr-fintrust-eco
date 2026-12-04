export type UserKind = 'LENDER' | 'PLATFORM_ADMIN' | 'BORROWER';

export type OrganizationKind = 'BANK' | 'FINANCE_COMPANY';

export type OrganizationStatus =
  | 'DRAFT'
  | 'PENDING_VERIFICATION'
  | 'ACTIVE'
  | 'REJECTED'
  | 'SUSPENDED';

export type LenderRole = 'LENDER_OWNER' | 'LENDER_MANAGER' | 'LENDER_STAFF';

export type SessionRole = LenderRole | 'PLATFORM_ADMIN' | 'BORROWER';

export type MemberStatus = 'ACTIVE' | 'REVOKED';

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED';

export type RepaymentMethod = 'AMORTIZED_FIXED';

export type PackageStatus = 'DRAFT' | 'OPEN' | 'PAUSED' | 'CLOSED';

export type EffectivePackageStatus = PackageStatus | 'EXPIRED';

export type PackageAction = 'PUBLISH' | 'PAUSE' | 'RESUME' | 'CLOSE';

export type OrganizationAction = 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REACTIVATE';

export type ApplicationStatus =
  | 'SUBMITTED'
  | 'ASSESSING'
  | 'DECISION_PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED';

export type WorkProgress = 'NEW' | 'IN_PROGRESS' | 'NEEDS_MANAGER';

export type CheckOutcome = 'PASS' | 'FAIL' | 'UNKNOWN';

export type LoanStatus =
  | 'PENDING_DISBURSEMENT'
  | 'ACTIVE'
  | 'REPAYING'
  | 'OVERDUE'
  | 'SETTLED';

export type RepaymentStatus = 'DUE' | 'PAID' | 'OVERDUE';

export type MockTransactionStatus = 'PENDING' | 'CONFIRMED' | 'FAILED';

export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION'
  | 'CONFLICT'
  | 'STORAGE_ERROR'
  | 'NOT_IMPLEMENTED';

export interface ApiError {
  code: ErrorCode;
  message: string;
  fieldErrors?: Record<string, string>;
}

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiError };

export interface User {
  id: string;
  displayName: string;
  email: string;
  kind: UserKind;
}

export interface Organization {
  id: string;
  name: string;
  kind: OrganizationKind;
  summary: string;
  verificationRef: string;
  status: OrganizationStatus;
}

export interface OrganizationMember {
  orgId: string;
  userId: string;
  role: LenderRole;
  status: MemberStatus;
}

export interface StaffMemberView extends OrganizationMember {
  displayName: string;
  email: string;
}

export interface OrganizationInvitation {
  id: string;
  orgId: string;
  email: string;
  role: 'LENDER_MANAGER' | 'LENDER_STAFF';
  status: InvitationStatus;
  createdAt: string;
}

export interface PackageTerms {
  minAmountVnd: number;
  maxAmountVnd: number;
  annualRateBps: number;
  minTermMonths: number;
  maxTermMonths: number;
  minFhs: number | null;
  repaymentMethod: RepaymentMethod;
  conditions: string[];
}

export interface LoanPackage {
  id: string;
  orgId: string;
  name: string;
  description: string;
  terms: PackageTerms;
  status: PackageStatus;
  publishedAt: string | null;
  expiresAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PackageView extends LoanPackage {
  effectiveStatus: EffectivePackageStatus;
}

export interface AdminPackageView extends PackageView {
  organization?: PublicOrganization;
}

export interface PackageInput {
  name: string;
  description: string;
  terms: PackageTerms;
  expiresAt: string | null;
}

export interface PublicOrganization {
  id: string;
  name: string;
  kind: OrganizationKind;
  summary: string;
}

export interface PublicPackage {
  id: string;
  name: string;
  description: string;
  terms: PackageTerms;
  publishedAt: string | null;
  expiresAt: string | null;
  organization: PublicOrganization;
}

export interface PublicQuery {
  q?: string;
  amountVnd?: number;
  maxAnnualRateBps?: number;
  termMonths?: number;
  orgId?: string;
  sort?: 'NEWEST' | 'RATE_ASC' | 'AMOUNT_DESC';
}

export interface LoanApplication {
  id: string;
  orgId: string;
  packageId: string;
  packageName?: string;
  borrowerUserId: string;
  borrowerLabel: string;
  requestedAmountVnd: number;
  termMonths: number;
  termsSnapshot: PackageTerms;
  assigneeUserId: string | null;
  status: ApplicationStatus;
  workProgress: WorkProgress;
  submittedAt: string;
}

export interface AssessmentCheck {
  label: string;
  outcome: CheckOutcome;
  detail: string;
}

export interface FinancialAssessment {
  id: string;
  applicationId: string;
  fhs: number | null;
  checks: AssessmentCheck[];
  mockInsight: string;
  recordedAt: string;
}

export interface MockTransaction {
  id: string;
  orgId: string;
  applicationId: string;
  reference: string;
  status: MockTransactionStatus;
  createdAt: string;
}

export interface ApplicationDetail {
  application: LoanApplication;
  assessment: FinancialAssessment | null;
  transaction: MockTransaction | null;
}

export interface Loan {
  id: string;
  applicationId: string;
  orgId: string;
  principalVnd: number;
  status: LoanStatus;
}

export interface Repayment {
  id: string;
  loanId: string;
  dueAt: string;
  amountVnd: number;
  status: RepaymentStatus;
}

export interface RepaymentView {
  loan: Loan;
  repayments: Repayment[];
}

export interface Notification {
  id: string;
  userId: string;
  orgId: string;
  message: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  orgId: string;
  actorId: string;
  action: string;
  targetId: string;
  createdAt: string;
}

export interface Session {
  userId: string;
  displayName: string;
  role: SessionRole;
  orgId: string | null;
}

export interface DemoAccount extends Session {
  selectable: boolean;
  email?: string;
  orgName?: string | null;
  orgStatus?: OrganizationStatus | null;
}

export interface Estimate {
  monthlyVnd: number;
  totalInterestVnd: number;
  totalPaidVnd: number;
}
