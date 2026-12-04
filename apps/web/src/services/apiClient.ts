import type {
  AdminAssessmentReportView,
  AdminPackageView,
  AdminReviewQueueItem,
  ApplicationDetail,
  AuditLog,
  AuthLoginInput,
  AuthRegistrationInput,
  AuthSessionResponse,
  BorrowerScore,
  DemoAccount,
  DemoDisbursement,
  DemoDisbursementResult,
  Estimate,
  FinTrustAdminDecision,
  FinTrustDecisionType,
  LenderAssessmentReportView,
  LenderStaffList,
  LoanApplication,
  MockTransaction,
  Notification,
  Organization,
  OrganizationAction,
  OrganizationInvitation,
  OrganizationMember,
  PackageAction,
  PackageInput,
  PackageView,
  PublicOrganization,
  PublicPackage,
  PublicQuery,
  RepaymentView,
  Result,
  Session,
  StaffMemberView,
  WorkProgress,
} from '../types/contracts';

const sessionKey = 'fintrust.demo.api.session';

async function request<T>(
  path: string,
  { method = 'GET', body }: { method?: string; body?: object } = {},
): Promise<Result<T>> {
  const token = sessionStorage.getItem(sessionKey);
  const headers = new Headers({ Accept: 'application/json' });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (body) headers.set('Content-Type', 'application/json');

  try {
    const response = await fetch(`/api/v1${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const result: Result<T> = await response.json();
    if (response.status === 401 && sessionStorage.getItem(sessionKey) === token) {
      sessionStorage.removeItem(sessionKey);
    }
    return result;
  } catch {
    return {
      ok: false,
      error: { code: 'STORAGE_ERROR', message: 'Không kết nối được API FinTrust. Hãy kiểm tra máy chủ demo và thử lại.' },
    };
  }
}

function operation<T>(area: 'lender' | 'admin', name: string, body = {}) {
  return request<T>(`/${area}/${name}`, { method: 'POST', body });
}

function packageQuery(query?: PublicQuery) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return params.size ? `?${params}` : '';
}

export const apiClient = {
  auth: {
    listAccounts: () => request<DemoAccount[]>('/demo/accounts?client=web'),
    async getSession(): Promise<Result<Session | null>> {
      if (!sessionStorage.getItem(sessionKey)) return { ok: true, data: null };
      const result = await request<Session>('/demo/session');
      if (!result.ok && result.error.code === 'UNAUTHENTICATED') return { ok: true, data: null };
      return result;
    },
    async selectAccount(userId: string, orgId?: string | null): Promise<Result<Session>> {
      const result = await request<{ token: string; session: Session }>('/demo/sessions', {
        method: 'POST',
        body: { client: 'web', userId, orgId },
      });
      if (!result.ok) return result;
      sessionStorage.setItem(sessionKey, result.data.token);
      return { ok: true, data: result.data.session };
    },
    async register(input: AuthRegistrationInput): Promise<Result<AuthSessionResponse>> {
      const result = await request<AuthSessionResponse>('/auth/register', {
        method: 'POST',
        body: input,
      });
      if (result.ok) {
        sessionStorage.setItem(sessionKey, result.data.token);
      }
      return result;
    },
    async login(input: AuthLoginInput): Promise<Result<AuthSessionResponse>> {
      const result = await request<AuthSessionResponse>('/auth/login', {
        method: 'POST',
        body: { client: 'web', ...input },
      });
      if (result.ok) {
        sessionStorage.setItem(sessionKey, result.data.token);
      }
      return result;
    },
    async signOut(): Promise<Result<null>> {
      if (sessionStorage.getItem(sessionKey)) {
        const result = await request<null>('/demo/session', { method: 'DELETE' });
        if (!result.ok && result.error.code !== 'UNAUTHENTICATED') return result;
      }
      sessionStorage.removeItem(sessionKey);
      return { ok: true, data: null };
    },
  },
  demo: {
    async reset() {
      const result = await request<null>('/demo/reset', { method: 'POST' });
      if (result.ok) sessionStorage.removeItem(sessionKey);
      return result;
    },
  },
  public: {
    listPackages: (query?: PublicQuery) => request<PublicPackage[]>(`/public/packages${packageQuery(query)}`),
    getPackage: (id: string) => request<PublicPackage>(`/public/packages/${encodeURIComponent(id)}`),
    listOrganizations: () => request<PublicOrganization[]>('/public/organizations'),
    getOrganization: (id: string) =>
      request<PublicOrganization>(`/public/organizations/${encodeURIComponent(id)}`),
    estimatePayment: ({ packageId, amountVnd, termMonths }: {
      packageId: string;
      amountVnd: number;
      termMonths: number;
    }) => request<Estimate>(`/public/packages/${encodeURIComponent(packageId)}/estimate`, {
      method: 'POST',
      body: { amountVnd, termMonths },
    }),
  },
  lender: {
    getOrganization: () => operation<Organization>('lender', 'getOrganization'),
    submitOrganization: (input: { summary: string }) => operation<Organization>('lender', 'submitOrganization', input),
    listPackages: () => operation<PackageView[]>('lender', 'listPackages'),
    getPackage: (id: string) => operation<PackageView>('lender', 'getPackage', { id }),
    createPackage: (input: PackageInput) => operation<PackageView>('lender', 'createPackage', input),
    updatePackage: (id: string, input: PackageInput) => operation<PackageView>('lender', 'updatePackage', { id, ...input }),
    changePackageStatus: (id: string, action: PackageAction) =>
      operation<PackageView>('lender', 'changePackageStatus', { id, action }),
    listApplications: (query?: { q?: string; status?: string }) =>
      operation<LoanApplication[]>('lender', 'listApplications', {
        q: query?.q,
        status: query?.status === 'ALL' ? undefined : query?.status,
      }),
    getApplication: (id: string) =>
      operation<ApplicationDetail>('lender', 'getApplication', { id }),
    getOrgMemberNames: () => operation<Record<string, string>>('lender', 'getOrgMemberNames'),
    getApplicationAssignees: () =>
      operation<Record<string, string>>('lender', 'getOrgMemberNames', { activeStaffOnly: true }),
    assignApplication: (id: string, userId: string) =>
      operation<LoanApplication>('lender', 'assignApplication', { id, userId }),
    updateProgress: (id: string, progress: WorkProgress) =>
      operation<LoanApplication>('lender', 'updateProgress', { id, progress }),
    listStaff: () => operation<LenderStaffList>('lender', 'listStaff'),
    invite: (email: string, role: 'LENDER_MANAGER' | 'LENDER_STAFF') =>
      operation<OrganizationInvitation>('lender', 'invite', { email, role }),
    acceptDemoInvitation: (invitationId: string) =>
      operation<OrganizationMember>('lender', 'acceptDemoInvitation', { invitationId }),
    setMemberRole: (userId: string, role: 'LENDER_MANAGER' | 'LENDER_STAFF') =>
      operation<OrganizationMember>('lender', 'setMemberRole', { userId, role }),
    revokeMember: (userId: string) =>
      operation<OrganizationMember>('lender', 'revokeMember', { userId }),
    listLoans: () => operation<RepaymentView[]>('lender', 'listLoans'),
    listNotifications: () => operation<Notification[]>('lender', 'listNotifications'),
    getAssessmentReport: (applicationId: string) =>
      operation<LenderAssessmentReportView>('lender', 'getAssessmentReport', { applicationId }),
    confirmDemoDisbursement: (applicationId: string, requestId: string) =>
      operation<DemoDisbursementResult>('lender', 'confirmDemoDisbursement', {
        applicationId,
        requestId,
      }),
    declineDemoDisbursement: (applicationId: string, requestId: string, reason: string) =>
      operation<DemoDisbursementResult>('lender', 'declineDemoDisbursement', {
        applicationId,
        requestId,
        reason,
      }),
  },
  admin: {
    listOrganizations: () => operation<Organization[]>('admin', 'listOrganizations'),
    getOrganization: (id: string) => operation<Organization>('admin', 'getOrganization', { id }),
    changeOrganizationStatus: (id: string, action: OrganizationAction) =>
      operation<Organization>('admin', 'changeOrganizationStatus', { id, action }),
    listPackagesSummary: () => operation<AdminPackageView[]>('admin', 'listPackages'),
    listMembers: () => operation<StaffMemberView[]>('admin', 'listMembers'),
    listTransactions: () => operation<MockTransaction[]>('admin', 'listTransactions'),
    listAuditLogs: (query?: { orgId?: string; action?: string }) =>
      operation<AuditLog[]>('admin', 'listAuditLogs', {
        orgId: query?.orgId || undefined,
        action: query?.action || undefined,
      }),
    listReviewQueue: () => operation<AdminReviewQueueItem[]>('admin', 'listReviewQueue'),
    getAssessmentReport: (applicationId: string) =>
      operation<AdminAssessmentReportView>('admin', 'getAssessmentReport', { applicationId }),
    getFinTrustDecision: (applicationId: string) =>
      operation<{
        applicationId: string;
        decision: FinTrustAdminDecision | null;
        disbursement: DemoDisbursement | null;
      }>('admin', 'getFinTrustDecision', { applicationId }),
    recordFinTrustAdminDecision: (input: {
      applicationId: string;
      decision: FinTrustDecisionType;
      reason: string;
      requestId: string;
    }) =>
      operation<{
        application: LoanApplication;
        decision: FinTrustAdminDecision;
        disbursement: DemoDisbursement | null;
      }>('admin', 'recordFinTrustAdminDecision', input),
    listNotifications: () => operation<Notification[]>('admin', 'listNotifications'),
  },
  notifications: {
    list: () => request<Notification[]>('/notifications'),
  },
  borrower: {
    getScore: () => request<BorrowerScore | null>('/borrower/score'),
  },
};
