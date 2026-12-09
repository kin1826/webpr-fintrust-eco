import type { AuthV2TransportMode, V2Result } from '../types/v2Auth';
import type {
  V2AcceptInvitationInput,
  V2FhsFloorSuggestion,
  V2FhsFloorSuggestionInput,
  V2InvitationCreated,
  V2InviteMemberInput,
  V2ManagedPackageVersion,
  V2MemberPatchInput,
  V2Membership,
  V2OrganizationDetail,
  V2OrganizationReviewAction,
  V2PackageVersionInput,
  V2PublicCatalogQuery,
  V2PublicPackage,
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
    async suggestFhsFloor(
      input: V2FhsFloorSuggestionInput,
    ): Promise<V2Result<V2FhsFloorSuggestion>> {
      const { result } = await httpRequestV2<V2FhsFloorSuggestion>(
        '/lender/fhs-floor/suggestions',
        {
          method: 'POST',
          token: tokenOrEmpty(),
          body: {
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
          },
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
      if (input.minFhs !== undefined) {
        if (input.minFhs === null) {
          body.minFhs = null;
        } else {
          body.minFhs = Math.round(input.minFhs);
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
    async publishPackageVersion(
      packageVersionId: string,
      idempotencyKey = makeIdempotencyKey('publish'),
    ): Promise<V2Result<V2PublicPackage>> {
      const { result } = await httpRequestV2<V2PublicPackage>(
        `/lender/package-versions/${encodeURIComponent(packageVersionId)}/publish`,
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
  },
};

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
      suggestFhsFloor: (input: V2FhsFloorSuggestionInput) =>
        v2Phase04Fixture.suggestFhsFloor(input),
      listPackageVersions: () => v2Phase04Fixture.listPackageVersions(),
      createPackageVersion: (
        input: V2PackageVersionInput,
        idempotencyKey = makeIdempotencyKey('pkgver'),
      ) => v2Phase04Fixture.createPackageVersion(input, idempotencyKey),
      publishPackageVersion: (
        packageVersionId: string,
        idempotencyKey = makeIdempotencyKey('publish'),
      ) =>
        v2Phase04Fixture.publishPackageVersion(packageVersionId, idempotencyKey),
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
    },
    invitations: {
      accept: (
        input: V2AcceptInvitationInput,
        idempotencyKey = makeIdempotencyKey('accept'),
      ) => v2Phase04Fixture.acceptInvitation(input, idempotencyKey),
    },
    public: {
      listPackages: (query?: V2PublicCatalogQuery) =>
        v2Phase04Fixture.listPublicPackages(query),
      getPackage: (packageId: string) =>
        v2Phase04Fixture.getPublicPackage(packageId),
    },
  };
}

export const v2Phase04Client = createV2Phase04Client();
