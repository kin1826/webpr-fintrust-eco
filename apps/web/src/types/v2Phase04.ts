import type {
  V2Organization,
  V2Role,
} from './v2Auth';

export type V2RepaymentMethod = 'AMORTIZED_FIXED' | 'EQUAL_PRINCIPAL';
export type V2MembershipStatus = 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
export type V2PackageVersionStatus =
  | 'DRAFT'
  | 'PENDING_POLICY_SYNC'
  | 'PUBLISHED'
  | 'HIDDEN'
  | 'SUPERSEDED'
  | 'WITHDRAWN';
export type V2DisbursementMode = 'MANUAL' | 'AUTO';
export type V2PolicySyncStatus = 'PENDING' | 'SYNCED' | 'RETRY';
export type V2OrganizationLendingStatus = 'ACTIVE' | 'PAUSED' | 'STOPPED';
export type V2OrganizationReviewAction =
  | 'APPROVE'
  | 'DECLINE'
  | 'SUSPEND'
  | 'REACTIVATE';

export interface V2OrganizationDetail extends V2Organization {
  submissionSummary?: string;
  lendingStatus?: V2OrganizationLendingStatus;
}

export interface V2Membership {
  id: string;
  organizationId: string;
  userId: string;
  role: V2Role;
  status: V2MembershipStatus;
  displayName?: string;
  email?: string;
}

export interface V2InviteMemberInput {
  email: string;
  role: 'LENDER_MANAGER' | 'LENDER_STAFF';
}

export interface V2InvitationCreated {
  id: string;
  expiresAt: string;
  invitationToken?: string;
}

export interface V2AcceptInvitationInput {
  invitationToken: string;
  credentials: {
    email: string;
    password: string;
  };
  displayName: string;
}

export type V2MemberPatchInput =
  | { role: 'LENDER_MANAGER' | 'LENDER_STAFF' }
  | { status: 'REVOKED' };

export type V2FhsFloorSource = 'AI_PROVIDER' | 'DEMO_FALLBACK';

export interface V2PackagePolicyRules {
  minCashFlow?: number | null;
  minRepaymentCapacity?: number | null;
  minSavings?: number | null;
  minReserve?: number | null;
  minIncomeStability?: number | null;
  maxMonthlyObligationVnd?: number | null;
  maxActiveOverdueDays?: number | null;
  maxLateInstallments?: number | null;
}

export interface V2PackagePolicy {
  id: string;
  packageVersionId: string;
  version: number;
  policyVersion: string;
  minFhs: number | null;
  rules: V2PackagePolicyRules;
  disbursementMode: V2DisbursementMode;
  syncStatus: V2PolicySyncStatus;
  confirmedBy?: string | null;
  confirmedAt?: string | null;
  automaticDelegationAccepted: boolean;
}

export interface V2PublishPackageInput {
  policyVersion: string;
  policyAccepted: boolean;
  automaticDelegationAccepted?: boolean;
}

export interface V2FhsFloorSuggestionInput {
  name: string;
  productType?: string | null;
  minAmountVnd: number;
  maxAmountVnd: number;
  minTermMonths: number;
  maxTermMonths: number;
  annualInterestPct: number;
  repaymentMethod: V2RepaymentMethod;
  conditions?: string | null;
  expectations?: string | null;
}

export interface V2FhsFloorSuggestion {
  suggestedMinFhs: number;
  reason: string;
  source: V2FhsFloorSource;
  suggestionFingerprint: string;
}

export interface V2PackageVersionInput {
  packageId: string | null;
  name: string;
  productType?: string | null;
  minAmountVnd: number;
  maxAmountVnd: number;
  minTermMonths: number;
  maxTermMonths: number;
  annualInterestPct: number;
  repaymentMethod: V2RepaymentMethod;
  conditions?: string | null;
  expectations?: string | null;
  minFhs?: number | null;
  floorConfirmed?: boolean;
  suggestionFingerprint?: string | null;
  disbursementMode?: V2DisbursementMode;
  rules?: V2PackagePolicyRules;
}

export interface V2ManagedPackageVersion {
  id: string;
  organizationId: string;
  organizationName: string;
  packageVersionId: string;
  name: string;
  productType?: string | null;
  minAmountVnd: number;
  maxAmountVnd: number;
  minTermMonths: number;
  maxTermMonths: number;
  annualInterestPct: number;
  repaymentMethod: V2RepaymentMethod;
  conditions?: string | null;
  expectations?: string | null;
  minFhs?: number | null;
  disbursementMode?: V2DisbursementMode;
  rules?: V2PackagePolicyRules;
  policySyncStatus?: V2PolicySyncStatus | null;
  policy?: V2PackagePolicy | null;
  versionNumber: number;
  status: V2PackageVersionStatus;
}

export interface V2PackageVersionDraft extends Partial<V2ManagedPackageVersion> {
  packageVersionId: string;
  status: 'DRAFT';
  packageId?: string | null;
}

export interface V2PublicPackage {
  id: string;
  organizationId: string;
  packageVersionId: string;
  name: string;
  productType?: string | null;
  minAmountVnd: number;
  maxAmountVnd: number;
  minTermMonths: number;
  maxTermMonths: number;
  annualInterestPct: number;
  repaymentMethod: V2RepaymentMethod;
  conditions?: string | null;
  minFhs?: number | null;
  organizationName?: string;
}

export type V2PackageComparisonSource = 'AI_PROVIDER' | 'RULE_BASED';

export interface V2PackageComparisonItem {
  id: string;
  name: string;
  annualInterestPct: number;
  minAmountVnd: number;
  maxAmountVnd: number;
  minTermMonths: number;
  maxTermMonths: number;
}

export interface V2PackageComparison {
  packages: V2PackageComparisonItem[];
  explanation: string;
  source: V2PackageComparisonSource;
}

export interface V2PublicCatalogQuery {
  q?: string;
  amountVnd?: number;
  termMonths?: number;
  maxAnnualInterestPct?: number;
  repaymentMethod?: V2RepaymentMethod | '';
  organizationId?: string;
  sort?: 'RATE_ASC' | 'AMOUNT_DESC' | 'NAME_ASC';
}
