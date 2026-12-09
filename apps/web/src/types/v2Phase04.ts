import type {
  V2Organization,
  V2Role,
} from './v2Auth';

export type V2RepaymentMethod = 'AMORTIZED_FIXED' | 'EQUAL_PRINCIPAL';
export type V2MembershipStatus = 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
export type V2PackageVersionStatus =
  | 'DRAFT'
  | 'PUBLISHED'
  | 'SUPERSEDED'
  | 'WITHDRAWN';
export type V2OrganizationReviewAction =
  | 'APPROVE'
  | 'DECLINE'
  | 'SUSPEND'
  | 'REACTIVATE';

export interface V2OrganizationDetail extends V2Organization {
  submissionSummary?: string;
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
  minFhs?: number | null;
  floorConfirmed?: boolean;
  suggestionFingerprint?: string | null;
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
  minFhs?: number | null;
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

export interface V2PublicCatalogQuery {
  q?: string;
  amountVnd?: number;
  termMonths?: number;
  maxAnnualInterestPct?: number;
  repaymentMethod?: V2RepaymentMethod | '';
  organizationId?: string;
  sort?: 'RATE_ASC' | 'AMOUNT_DESC' | 'NAME_ASC';
}
