import type {
  DemoAccount,
  Estimate,
  LoanApplication,
  Organization,
  OrganizationAction,
  PackageAction,
  PackageInput,
  PackageView,
  PublicOrganization,
  PublicPackage,
  PublicQuery,
  Result,
  Session,
} from '../types/contracts';
import { previewStore } from './previewStore';

/**
 * Facade HTTP/Preview dùng chung cho toàn bộ Web UI.
 * Trong Mục 1–4 (khi chưa có checkpoint API P0 từ Codex), client chạy trên
 * previewStore cục bộ. Ở Mục 5 sẽ nối các method sang /api/v1/*.
 */
export const DATA_SOURCE_MODE = 'PREVIEW_FIXTURE' as const;

export const apiClient = {
  auth: {
    listAccounts: (): Promise<Result<DemoAccount[]>> =>
      previewStore.listAccounts(),
    getSession: (): Promise<Result<Session | null>> =>
      previewStore.getSession(),
    selectAccount: (
      userId: string,
      orgId?: string | null,
    ): Promise<Result<Session>> => previewStore.selectAccount(userId, orgId),
    signOut: (): Promise<Result<null>> => previewStore.signOut(),
  },
  demo: {
    reset: (): Promise<Result<null>> => previewStore.resetDemo(),
  },
  public: {
    listPackages: (query?: PublicQuery): Promise<Result<PublicPackage[]>> =>
      previewStore.listPublicPackages(query),
    getPackage: (id: string): Promise<Result<PublicPackage>> =>
      previewStore.getPublicPackage(id),
    listOrganizations: (): Promise<Result<PublicOrganization[]>> =>
      previewStore.listPublicOrganizations(),
    estimatePayment: (params: {
      packageId: string;
      amountVnd: number;
      termMonths: number;
    }): Promise<Result<Estimate>> => previewStore.estimatePayment(params),
  },
  lender: {
    getOrganization: (): Promise<Result<Organization>> =>
      previewStore.lenderGetOrganization(),
    submitOrganization: (input: { summary: string }): Promise<Result<Organization>> =>
      previewStore.lenderSubmitOrganization(input),
    listPackages: (): Promise<Result<PackageView[]>> =>
      previewStore.lenderListPackages(),
    getPackage: (id: string): Promise<Result<PackageView>> =>
      previewStore.lenderGetPackage(id),
    createPackage: (input: PackageInput): Promise<Result<PackageView>> =>
      previewStore.lenderCreatePackage(input),
    updatePackage: (
      id: string,
      input: PackageInput,
    ): Promise<Result<PackageView>> =>
      previewStore.lenderUpdatePackage(id, input),
    changePackageStatus: (
      id: string,
      action: PackageAction,
    ): Promise<Result<PackageView>> =>
      previewStore.lenderChangePackageStatus(id, action),
    listApplications: (query?: {
      q?: string;
      status?: string;
    }): Promise<Result<LoanApplication[]>> =>
      previewStore.lenderListApplications(query),
    getOrgMemberNames: (): Promise<Result<Record<string, string>>> =>
      previewStore.lenderGetOrgMemberNames(),
  },
  admin: {
    listOrganizations: (): Promise<Result<Organization[]>> =>
      previewStore.adminListOrganizations(),
    getOrganization: (id: string): Promise<Result<Organization>> =>
      previewStore.adminGetOrganization(id),
    changeOrganizationStatus: (
      id: string,
      action: OrganizationAction,
    ): Promise<Result<Organization>> =>
      previewStore.adminChangeOrganizationStatus(id, action),
    listPackagesSummary: (): Promise<Result<PackageView[]>> =>
      previewStore.adminListPackagesSummary(),
  },
};
