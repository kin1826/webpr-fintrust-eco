import type { AuthV2TransportMode, V2Result } from '../types/v2Auth';
import type {
  V2AcceptInvitationInput,
  V2FtsFloorSuggestion,
  V2FtsFloorSuggestionInput,
  V2InvitationCreated,
  V2InviteMemberInput,
  V2ManagedPackageVersion,
  V2MemberPatchInput,
  V2Membership,
  V2OrganizationDetail,
  V2OrganizationBrandProfile,
  V2OrganizationBrandUpdate,
  V2PublicOrganizationBrand,
  V2OrganizationLendingStatus,
  V2OrganizationReviewAction,
  V2PackagePolicy,
  V2PackageComparison,
  V2PackageVersionInput,
  V2PublicCatalogQuery,
  V2PublicPackage,
  V2PublishPackageInput,
} from '../types/v2Phase04';
import { getAuthV2Mode, httpRequestV2 } from './v2AuthClient';
import {
  filterAndSortPublicPackages,
  v2Phase04Fixture,
} from './v2Phase04Fixture';
import { normalizeGmail } from './v2AuthValidation';
import { readStoredAuthToken } from './v2SessionCache';

function tokenOrEmpty(): string | undefined {
  return readStoredAuthToken()?.token;
}

function makeIdempotencyKey(prefix: string): string {
  const rand =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${rand}`;
}

export const v2HttpPhase04Client = {
  lender: {
    async getOrganization(): Promise<V2Result<V2OrganizationDetail>> {
      const { result } = await httpRequestV2<V2OrganizationDetail>(
        '/lender/organization',
        { method: 'GET', token: tokenOrEmpty() },
      );
      return result;
    },
    async getBrandProfile() {
      const { result } = await httpRequestV2<V2OrganizationBrandProfile>(
        '/lender/organization/profile', { token: tokenOrEmpty() },
      );
      return result;
    },
    async updateBrandProfile(body: V2OrganizationBrandUpdate) {
      const { result } = await httpRequestV2<V2OrganizationBrandProfile>(
        '/lender/organization/profile', { method: 'PATCH', token: tokenOrEmpty(), body },
      );
      return result;
    },
    async submitOrganization(
      summary: string,
    ): Promise<V2Result<V2OrganizationDetail>> {
      const { result } = await httpRequestV2<V2OrganizationDetail>(
        '/lender/organization/submit',
        {
          method: 'POST',
          token: tokenOrEmpty(),
          body: { summary: summary.trim() },
        },
      );
      return result;
    },
    async listMembers(): Promise<V2Result<V2Membership[]>> {
      const { result } = await httpRequestV2<V2Membership[]>(
        '/lender/members',
        { method: 'GET', token: tokenOrEmpty() },
      );
      return result;
    },
    async inviteMember(
      input: V2InviteMemberInput,
      idempotencyKey = makeIdempotencyKey('invite'),
    ): Promise<V2Result<V2InvitationCreated>> {
      const { result } = await httpRequestV2<V2InvitationCreated>(
        '/lender/invitations',
        {
          method: 'POST',
          token: tokenOrEmpty(),
          idempotencyKey,
          body: {
            email: normalizeGmail(input.email),
            role: input.role,
          },
        },
      );
      return result;
    },
    async updateMember(
      memberId: string,
      patch: V2MemberPatchInput,
      idempotencyKey = makeIdempotencyKey('member'),
    ): Promise<V2Result<V2Membership>> {
      const { result } = await httpRequestV2<V2Membership>(
        `/lender/members/${encodeURIComponent(memberId)}`,
        {
          method: 'PATCH',
          token: tokenOrEmpty(),
          idempotencyKey,
          body: patch,
        },
      );
      return result;
    },
    async suggestFtsFloor(
      input: V2FtsFloorSuggestionInput,
    ): Promise<V2Result<V2FtsFloorSuggestion>> {
      const body: Record<string, unknown> = {
        name: input.name.trim(),
        productType: input.productType?.trim()
          ? input.productType.trim()
          : null,
        minAmountVnd: Math.round(input.minAmountVnd),
        maxAmountVnd: Math.round(input.maxAmountVnd),
        minTermMonths: Math.round(input.minTermMonths),
        maxTermMonths: Math.round(input.maxTermMonths),
        annualInterestPct: Number(input.annualInterestPct),
        repaymentMethod: input.repaymentMethod,
        conditions: input.conditions?.trim()
          ? input.conditions.trim()
          : null,
      };
      if (input.expectations !== undefined) {
        body.expectations = input.expectations?.trim()
          ? input.expectations.trim()
          : null;
      }
      const { result } = await httpRequestV2<V2FtsFloorSuggestion>(
        '/lender/fts-floor/suggestions',
        {
          method: 'POST',
          token: tokenOrEmpty(),
          body,
        },
      );
      return result;
    },
    async listPackageVersions(): Promise<V2Result<V2ManagedPackageVersion[]>> {
      const { result } = await httpRequestV2<V2ManagedPackageVersion[]>(
        '/lender/package-versions',
        { method: 'GET', token: tokenOrEmpty() },
      );
      return result;
    },
    async createPackageVersion(
      input: V2PackageVersionInput,
      idempotencyKey = makeIdempotencyKey('pkgver'),
    ): Promise<V2Result<V2ManagedPackageVersion>> {
      const body: Record<string, unknown> = {
        packageId: input.packageId,
        name: input.name.trim(),
        minAmountVnd: Math.round(input.minAmountVnd),
        maxAmountVnd: Math.round(input.maxAmountVnd),
        minTermMonths: Math.round(input.minTermMonths),
        maxTermMonths: Math.round(input.maxTermMonths),
        annualInterestPct: Number(input.annualInterestPct),
        repaymentMethod: input.repaymentMethod,
      };
      if (input.productType !== undefined) {
        body.productType = input.productType?.trim()
          ? input.productType.trim()
          : null;
      }
      if (input.conditions !== undefined) {
        body.conditions = input.conditions?.trim()
          ? input.conditions.trim()
          : null;
      }
      if (input.expectations !== undefined) {
        body.expectations = input.expectations?.trim()
          ? input.expectations.trim()
          : null;
      }
      if (input.disbursementMode !== undefined) {
        body.disbursementMode = input.disbursementMode;
      }
      if (input.rules !== undefined) {
        body.rules = input.rules;
      }
      if (input.minFts !== undefined) {
        if (input.minFts === null) {
          body.minFts = null;
        } else {
          body.minFts = Math.round(input.minFts);
          body.floorConfirmed = Boolean(input.floorConfirmed);
          if (input.suggestionFingerprint?.trim()) {
            body.suggestionFingerprint = input.suggestionFingerprint.trim();
          }
        }
      }

      const { result } = await httpRequestV2<V2ManagedPackageVersion>(
        '/lender/package-versions',
        {
          method: 'POST',
          token: tokenOrEmpty(),
          idempotencyKey,
          body,
        },
      );
      return result;
    },
    async updatePackageVersion(
      packageVersionId: string,
      input: V2PackageVersionInput,
      idempotencyKey = makeIdempotencyKey('pkgpatch'),
    ): Promise<V2Result<V2ManagedPackageVersion>> {
      const body: Record<string, unknown> = {
        packageId: input.packageId,
        name: input.name.trim(),
        minAmountVnd: Math.round(input.minAmountVnd),
        maxAmountVnd: Math.round(input.maxAmountVnd),
        minTermMonths: Math.round(input.minTermMonths),
        maxTermMonths: Math.round(input.maxTermMonths),
        annualInterestPct: Number(input.annualInterestPct),
        repaymentMethod: input.repaymentMethod,
      };
      if (input.productType !== undefined) {
        body.productType = input.productType?.trim()
          ? input.productType.trim()
          : null;
      }
      if (input.conditions !== undefined) {
        body.conditions = input.conditions?.trim()
          ? input.conditions.trim()
          : null;
      }
      if (input.expectations !== undefined) {
        body.expectations = input.expectations?.trim()
          ? input.expectations.trim()
          : null;
      }
      if (input.disbursementMode !== undefined) {
        body.disbursementMode = input.disbursementMode;
      }
      if (input.rules !== undefined) {
        body.rules = input.rules;
      }
      if (input.minFts !== undefined) {
        if (input.minFts === null) {
          body.minFts = null;
        } else {
          body.minFts = Math.round(input.minFts);
          body.floorConfirmed = Boolean(input.floorConfirmed);
          if (input.suggestionFingerprint?.trim()) {
            body.suggestionFingerprint = input.suggestionFingerprint.trim();
          }
        }
      }

      const { result } = await httpRequestV2<V2ManagedPackageVersion>(
        `/lender/package-versions/${encodeURIComponent(packageVersionId)}`,
        {
          method: 'PATCH',
          token: tokenOrEmpty(),
          idempotencyKey,
          body,
        },
      );
      return result;
    },
    async getPackageVersionPolicy(
      packageVersionId: string,
    ): Promise<V2Result<V2PackagePolicy>> {
      const { result } = await httpRequestV2<V2PackagePolicy>(
        `/lender/package-versions/${encodeURIComponent(packageVersionId)}/policy`,
        { method: 'GET', token: tokenOrEmpty() },
      );
      return result;
    },
    async publishPackageVersion(
      packageVersionId: string,
      idempotencyKeyOrInput?: string | V2PublishPackageInput,
      maybeIdempotencyKey?: string,
    ): Promise<V2Result<V2PublicPackage>> {
      const publishInput =
        typeof idempotencyKeyOrInput === 'object'
          ? idempotencyKeyOrInput
          : undefined;
      const idempotencyKey =
        typeof idempotencyKeyOrInput === 'string'
          ? idempotencyKeyOrInput
          : (maybeIdempotencyKey ?? makeIdempotencyKey('publish'));

      const { result } = await httpRequestV2<V2PublicPackage>(
        `/lender/package-versions/${encodeURIComponent(packageVersionId)}/publish`,
        {
          method: 'POST',
          token: tokenOrEmpty(),
          idempotencyKey,
          body: publishInput,
        },
      );
      return result;
    },
    async hidePackageVersion(
      packageVersionId: string,
      idempotencyKey = makeIdempotencyKey('hide'),
    ): Promise<V2Result<V2ManagedPackageVersion>> {
      const { result } = await httpRequestV2<V2ManagedPackageVersion>(
        `/lender/package-versions/${encodeURIComponent(packageVersionId)}/hide`,
        {
          method: 'POST',
          token: tokenOrEmpty(),
          idempotencyKey,
        },
      );
      return result;
    },
  },
  admin: {
    async listOrganizations(): Promise<V2Result<V2OrganizationDetail[]>> {
      const { result } = await httpRequestV2<V2OrganizationDetail[]>(
        '/admin/organizations',
        { method: 'GET', token: tokenOrEmpty() },
      );
      return result;
    },
    async decideOrganization(
      organizationId: string,
      action: V2OrganizationReviewAction,
      reason: string,
      idempotencyKey = makeIdempotencyKey('orgdec'),
    ): Promise<V2Result<V2OrganizationDetail>> {
      const { result } = await httpRequestV2<V2OrganizationDetail>(
        `/admin/organizations/${encodeURIComponent(organizationId)}/decision`,
        {
          method: 'POST',
          token: tokenOrEmpty(),
          idempotencyKey,
          body: { action, reason: reason.trim() },
        },
      );
      return result;
    },
    async updateOrganizationLendingStatus(
      organizationId: string,
      lendingStatus: V2OrganizationLendingStatus,
      reason: string,
      idempotencyKey = makeIdempotencyKey('orglend'),
    ): Promise<V2Result<V2OrganizationDetail>> {
      const { result } = await httpRequestV2<V2OrganizationDetail>(
        `/admin/organizations/${encodeURIComponent(organizationId)}/lending-status`,
        {
          method: 'POST',
          token: tokenOrEmpty(),
          idempotencyKey,
          body: { lendingStatus, reason: reason.trim() },
        },
      );
      return result;
    },
  },
  invitations: {
    async accept(
      input: V2AcceptInvitationInput,
      idempotencyKey = makeIdempotencyKey('accept'),
    ): Promise<V2Result<V2Membership>> {
      const { result } = await httpRequestV2<V2Membership>(
        '/lender/invitations/accept',
        {
          method: 'POST',
          idempotencyKey,
          body: {
            invitationToken: input.invitationToken.trim(),
            credentials: {
              email: normalizeGmail(input.credentials.email),
              password: input.credentials.password,
            },
            displayName: input.displayName.trim(),
          },
        },
      );
      return result;
    },
  },
  public: {
    async listOrganizationBrands() {
      const { result } = await httpRequestV2<V2PublicOrganizationBrand[]>('/public/organizations/brands');
      if (!result.ok) return result;
      return { ok: true as const, data: result.data.map(withBrandMediaUrls) };
    },
    async getOrganizationBrand(id: string) {
      const { result } = await httpRequestV2<V2PublicOrganizationBrand>(
        `/public/organizations/${encodeURIComponent(id)}/brand`,
      );
      if (!result.ok) return result;
      return { ok: true as const, data: withBrandMediaUrls(result.data) };
    },
    async listPackages(
      query?: V2PublicCatalogQuery,
    ): Promise<V2Result<V2PublicPackage[]>> {
      const params = new URLSearchParams();
      if (query?.q?.trim()) params.set('q', query.q.trim());
      if (query?.amountVnd) params.set('amountVnd', String(query.amountVnd));
      if (query?.termMonths) params.set('termMonths', String(query.termMonths));
      if (query?.maxAnnualInterestPct !== undefined) {
        params.set('maxAnnualInterestPct', String(query.maxAnnualInterestPct));
      }
      if (query?.repaymentMethod) {
        params.set('repaymentMethod', query.repaymentMethod);
      }
      if (query?.organizationId) {
        params.set('organizationId', query.organizationId);
      }
      const suffix = params.size ? `?${params.toString()}` : '';
      const { result } = await httpRequestV2<V2PublicPackage[]>(
        `/public/packages${suffix}`,
        { method: 'GET' },
      );
      if (!result.ok) return result;
      return {
        ok: true,
        data: filterAndSortPublicPackages(result.data, query),
      };
    },
    async getPackage(packageId: string): Promise<V2Result<V2PublicPackage>> {
      const { result } = await httpRequestV2<V2PublicPackage>(
        `/public/packages/${encodeURIComponent(packageId)}`,
        { method: 'GET' },
      );
      return result;
    },
    async comparePackages(
      packageIds: string[],
    ): Promise<V2Result<V2PackageComparison>> {
      const { result } = await httpRequestV2<V2PackageComparison>(
        '/public/packages/compare',
        { method: 'POST', body: { packageIds } },
      );
      return result;
    },
  },
};

function withBrandMediaUrls(brand: V2PublicOrganizationBrand): V2PublicOrganizationBrand {
  return {
    ...brand,
    avatarUrl: brand.avatarUrl && `/api/v2${brand.avatarUrl}`,
    coverUrl: brand.coverUrl && `/api/v2${brand.coverUrl}`,
  };
}

export function createV2Phase04Client(
  mode: AuthV2TransportMode = getAuthV2Mode(),
) {
  if (mode === 'api') {
    return {
      mode,
      ...v2HttpPhase04Client,
    };
  }
  return {
    mode,
    lender: {
      getOrganization: () => v2Phase04Fixture.getLenderOrganization(),
      getBrandProfile: () => v2Phase04Fixture.getBrandProfile(),
      updateBrandProfile: (body: V2OrganizationBrandUpdate) => v2Phase04Fixture.updateBrandProfile(body),
      submitOrganization: (summary: string) =>
        v2Phase04Fixture.submitLenderOrganization(summary),
      listMembers: () => v2Phase04Fixture.listMembers(),
      inviteMember: (
        input: V2InviteMemberInput,
        idempotencyKey = makeIdempotencyKey('invite'),
      ) => v2Phase04Fixture.inviteMember(input, idempotencyKey),
      updateMember: (
        memberId: string,
        patch: V2MemberPatchInput,
        idempotencyKey = makeIdempotencyKey('member'),
      ) => v2Phase04Fixture.updateMember(memberId, patch, idempotencyKey),
      suggestFtsFloor: (input: V2FtsFloorSuggestionInput) =>
        v2Phase04Fixture.suggestFtsFloor(input),
      listPackageVersions: () => v2Phase04Fixture.listPackageVersions(),
      createPackageVersion: (
        input: V2PackageVersionInput,
        idempotencyKey = makeIdempotencyKey('pkgver'),
      ) => v2Phase04Fixture.createPackageVersion(input, idempotencyKey),
      updatePackageVersion: (
        packageVersionId: string,
        input: V2PackageVersionInput,
        idempotencyKey = makeIdempotencyKey('pkgpatch'),
      ) =>
        v2Phase04Fixture.updatePackageVersion(
          packageVersionId,
          input,
          idempotencyKey,
        ),
      getPackageVersionPolicy: (packageVersionId: string) =>
        v2Phase04Fixture.getPackageVersionPolicy(packageVersionId),
      publishPackageVersion: (
        packageVersionId: string,
        idempotencyKeyOrInput?: string | V2PublishPackageInput,
        maybeIdempotencyKey?: string,
      ) =>
        v2Phase04Fixture.publishPackageVersion(
          packageVersionId,
          typeof idempotencyKeyOrInput === 'string'
            ? idempotencyKeyOrInput
            : (maybeIdempotencyKey ?? makeIdempotencyKey('publish')),
          typeof idempotencyKeyOrInput === 'object'
            ? idempotencyKeyOrInput
            : undefined,
        ),
      hidePackageVersion: (
        packageVersionId: string,
        idempotencyKey = makeIdempotencyKey('hide'),
      ) => v2Phase04Fixture.hidePackageVersion(packageVersionId, idempotencyKey),
    },
    admin: {
      listOrganizations: () => v2Phase04Fixture.listAdminOrganizations(),
      decideOrganization: (
        organizationId: string,
        action: V2OrganizationReviewAction,
        reason: string,
        idempotencyKey = makeIdempotencyKey('orgdec'),
      ) =>
        v2Phase04Fixture.decideOrganization(
          organizationId,
          action,
          reason,
          idempotencyKey,
        ),
      updateOrganizationLendingStatus: (
        organizationId: string,
        lendingStatus: V2OrganizationLendingStatus,
        reason: string,
        idempotencyKey = makeIdempotencyKey('orglend'),
      ) =>
        v2Phase04Fixture.updateOrganizationLendingStatus(
          organizationId,
          lendingStatus,
          reason,
          idempotencyKey,
        ),
    },
    invitations: {
      accept: (
        input: V2AcceptInvitationInput,
        idempotencyKey = makeIdempotencyKey('accept'),
      ) => v2Phase04Fixture.acceptInvitation(input, idempotencyKey),
    },
    public: {
      listOrganizationBrands: () => v2Phase04Fixture.listOrganizationBrands(),
      getOrganizationBrand: (id: string) => v2Phase04Fixture.getOrganizationBrand(id),
      listPackages: (query?: V2PublicCatalogQuery) =>
        v2Phase04Fixture.listPublicPackages(query),
      getPackage: (packageId: string) =>
        v2Phase04Fixture.getPublicPackage(packageId),
      comparePackages: (packageIds: string[]) =>
        v2Phase04Fixture.comparePublicPackages(packageIds),
    },
  };
}

export const v2Phase04Client = createV2Phase04Client();
