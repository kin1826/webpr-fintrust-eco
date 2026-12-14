export const V2_AUTH_CONTRACT_VERSION = 'fintrust-v0.2-auth.1' as const;
export const V2_AUTH_FIXTURE_VERSION = 'auth-phase03-fixture.1' as const;

export type V2Role =
  | 'BORROWER'
  | 'PLATFORM_ADMIN'
  | 'LENDER_OWNER'
  | 'LENDER_MANAGER'
  | 'LENDER_STAFF';

export type V2LenderRole = Exclude<V2Role, 'BORROWER' | 'PLATFORM_ADMIN'>;

export type V2OrganizationKind = 'BANK' | 'FINANCE_COMPANY';

export type V2OrganizationStatus =
  | 'DRAFT'
  | 'PENDING_VERIFICATION'
  | 'ACTIVE'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'CLOSED';

export type V2ErrorCode =
  | 'VALIDATION'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INVALID_STATE'
  | 'IDEMPOTENCY_CONFLICT'
  | 'TERMS_STALE'
  | 'PRECONDITION_FAILED'
  | 'REPORT_VIEW_REQUIRED'
  | 'REPORT_VERSION_STALE'
  | 'FTS_SUGGESTION_STALE'
  | 'FTS_SUGGESTION_UNAVAILABLE'
  | 'FTS_BELOW_PACKAGE_FLOOR'
  | 'APPLICATION_IN_PROGRESS'
  | 'POLICY_SYNC_PENDING'
  | 'PACKAGE_VERSION_STALE'
  | 'ORGANIZATION_OBLIGATIONS_OPEN'
  | 'RATE_LIMITED'
  | 'TEMPORARILY_UNAVAILABLE';

export interface V2ApiError {
  code: V2ErrorCode;
  message: string;
  fieldErrors?: Record<string, string>;
}

export type V2Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: V2ApiError };

export interface V2Credentials {
  email: string;
  password: string;
}

export interface V2RegisterLenderInput {
  kind: 'LENDER';
  credentials: V2Credentials;
  displayName: string;
  organizationName: string;
  organizationKind: V2OrganizationKind;
}

export interface V2RegisterBorrowerInput {
  kind: 'BORROWER';
  credentials: V2Credentials;
  displayName: string;
}

export type V2RegisterInput = V2RegisterLenderInput | V2RegisterBorrowerInput;

export interface V2Organization {
  id: string;
  name: string;
  status: V2OrganizationStatus;
}

export interface V2Registration {
  userId: string;
  kind: 'BORROWER' | 'LENDER';
  role: 'BORROWER' | 'LENDER_OWNER';
  organization: V2Organization | null;
}

export interface V2Session {
  userId: string;
  displayName: string;
  role: V2Role;
  organizationId: string | null;
  emailVerified: boolean;
  lenderOnboardingRequired?: boolean;
}

export interface V2LoginResponse {
  token: string;
  expiresAt: string;
  session: V2Session;
}

export interface V2SampleAccount {
  fixtureKey: string;
  displayName: string;
  email: string;
  role: V2Role;
  organizationId: string | null;
  organizationName: string;
  organizationStatus?: V2OrganizationStatus;
}

export type AuthV2TransportMode = 'fixture' | 'api';

export interface V2HealthStatus {
  status: 'ok';
  mode: 'postgres' | 'fixture';
  contractVersion: string;
}
