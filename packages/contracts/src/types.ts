export type UserKind = 'LENDER' | 'PLATFORM_ADMIN' | 'BORROWER';
export type OrganizationKind = 'BANK' | 'FINANCE_COMPANY';
export type OrganizationStatus = 'DRAFT' | 'PENDING_VERIFICATION' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED';
export type LenderRole = 'LENDER_OWNER' | 'LENDER_MANAGER' | 'LENDER_STAFF';
export type MemberStatus = 'ACTIVE' | 'REVOKED';
export type InvitationRole = 'LENDER_MANAGER' | 'LENDER_STAFF';
export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED';
export type PackageStatus = 'DRAFT' | 'OPEN' | 'PAUSED' | 'CLOSED';
export type EffectivePackageStatus = PackageStatus | 'EXPIRED';
export type ApplicationStatus = 'SUBMITTED' | 'ASSESSING' | 'DECISION_PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type WorkProgress = 'NEW' | 'IN_PROGRESS' | 'NEEDS_MANAGER';
export type ErrorCode = 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'VALIDATION' | 'CONFLICT' | 'STORAGE_ERROR' | 'NOT_IMPLEMENTED';
export type Result<T> = { ok: true; data: T } | { ok: false; error: { code: ErrorCode; message: string; fieldErrors?: Record<string, string> } };
export interface User { id: string; displayName: string; email: string; kind: UserKind }
export interface Organization { id: string; name: string; kind: OrganizationKind; summary: string; verificationRef: string; status: OrganizationStatus }
export interface OrganizationMember { orgId: string; userId: string; role: LenderRole; status: MemberStatus }
export interface OrganizationInvitation { id: string; orgId: string; email: string; role: InvitationRole; status: InvitationStatus; createdAt: string }
export interface StaffMemberView extends OrganizationMember { displayName: string; email: string }
export interface LenderStaffList { members: StaffMemberView[]; invitations: OrganizationInvitation[] }
export interface PackageTerms { minAmountVnd: number; maxAmountVnd: number; annualRateBps: number; minTermMonths: number; maxTermMonths: number; minFhs: number | null; repaymentMethod: 'AMORTIZED_FIXED'; conditions: string[] }
export interface LoanPackage { id: string; orgId: string; name: string; description: string; terms: PackageTerms; status: PackageStatus; publishedAt: string | null; expiresAt: string | null; createdBy: string; createdAt: string; updatedAt: string }
export interface PublicOrganization { id: string; name: string; kind: OrganizationKind; summary: string }
export interface PublicPackage { id: string; name: string; description: string; terms: PackageTerms; publishedAt: string; expiresAt: string | null; organization: PublicOrganization }
export interface PackageView extends LoanPackage { effectiveStatus: EffectivePackageStatus }
export interface PackageInput { name: string; description: string; terms: PackageTerms; expiresAt: string | null }
export interface LoanApplication { id: string; orgId: string; packageId: string; packageName?: string; borrowerUserId: string; borrowerLabel: string; requestedAmountVnd: number; termMonths: number; termsSnapshot: PackageTerms; assigneeUserId: string | null; status: ApplicationStatus; workProgress: WorkProgress; submittedAt: string }
export interface FinancialAssessment { id: string; applicationId: string; fhs: number | null; checks: { label: string; outcome: 'PASS' | 'FAIL' | 'UNKNOWN'; detail: string }[]; mockInsight: string; recordedAt: string }
export type LoanStatus = 'PENDING_DISBURSEMENT' | 'ACTIVE' | 'REPAYING' | 'OVERDUE' | 'SETTLED';
export type RepaymentStatus = 'DUE' | 'PAID' | 'OVERDUE';
export interface Loan { id: string; applicationId: string; orgId: string; principalVnd: number; status: LoanStatus }
export interface Repayment { id: string; loanId: string; dueAt: string; amountVnd: number; status: RepaymentStatus }
export interface RepaymentView { loan: Loan; repayments: Repayment[] }
export interface MockTransaction { id: string; orgId: string; applicationId: string; reference: string; status: 'PENDING' | 'CONFIRMED' | 'FAILED'; createdAt: string }
export interface Notification { id: string; userId: string; orgId: string | null; message: string; createdAt: string }
export interface AuditLog { id: string; orgId: string; actorId: string; action: string; targetId: string; createdAt: string }
export interface Session { userId: string; displayName: string; role: LenderRole | 'PLATFORM_ADMIN' | 'BORROWER'; orgId: string | null }
export interface DemoAccount extends Session { email: string; selectable: boolean; orgName?: string | null; orgStatus?: OrganizationStatus | null }
export interface Estimate { monthlyVnd: number; totalInterestVnd: number; totalPaidVnd: number }
export interface ApplicationDetail { application: LoanApplication; assessment: FinancialAssessment | null; transaction: MockTransaction | null }
export interface BorrowerApplication { id: string; orgId: string; organizationName?: string; packageId: string; packageName: string; borrowerUserId: string; borrowerLabel: string; requestedAmountVnd: number; termMonths: number; termsSnapshot: PackageTerms; status: ApplicationStatus; submittedAt: string }
export interface BorrowerAssessment { fhs: number | null; mockInsight: string; recordedAt: string }
