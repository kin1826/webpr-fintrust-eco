import type { V2PublicPackage, V2RepaymentMethod } from '../../../types/v2Phase04';
import {
  REPAYMENT_SHORT_LABEL,
  formatCleanOrgName,
  formatCleanPackageName,
} from '../../../utils/displayText';
import { formatCompactVnd, normalizeVietnamese } from '../../../utils/format';

export interface PublicLenderProfileMeta {
  coverUrl?: string | null;
  avatarUrl?: string | null;
  shortDescription?: string | null;
  detailedDescription?: string | null;
  website?: string | null;
  publicContact?: string | null;
}

export interface PublicLenderSummary {
  id: string;
  displayName: string;
  initials: string;
  packageCount: number;
  lowestRatePct: number;
  minAmountVnd: number;
  maxAmountVnd: number;
  minTermMonths: number;
  maxTermMonths: number;
  repaymentMethods: V2RepaymentMethod[];
  repaymentLabels: string[];
  packageNames: string[];
  /** Neutral summary derived strictly from real published packages (no fabricated ad copy) */
  summaryDescription: string;
  profile: PublicLenderProfileMeta;
}

export type LenderSortOption =
  | 'RATE_ASC'
  | 'PACKAGES_DESC'
  | 'LIMIT_DESC'
  | 'NAME_ASC';

export interface LenderFilterState {
  query: string;
  maxRatePct: string;
  minAmountM: string;
  repaymentMethod: V2RepaymentMethod | '';
  sort: LenderSortOption;
}

export const INITIAL_LENDER_FILTERS: LenderFilterState = {
  query: '',
  maxRatePct: '',
  minAmountM: '',
  repaymentMethod: '',
  sort: 'RATE_ASC',
};

export function getOrgInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'FT';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

/** Deterministic FinTrust brand cover palette variant based on orgId */
export function getOrgCoverVariant(orgId: string): 0 | 1 | 2 {
  let hash = 0;
  for (let i = 0; i < orgId.length; i += 1) {
    hash = (hash * 31 + orgId.charCodeAt(i)) % 3;
  }
  return (Math.abs(hash) % 3) as 0 | 1 | 2;
}

export function buildPublicLenderSummaries(
  packages: V2PublicPackage[],
): PublicLenderSummary[] {
  const grouped = new Map<string, V2PublicPackage[]>();
  for (const pkg of packages) {
    const bucket = grouped.get(pkg.organizationId) ?? [];
    bucket.push(pkg);
    grouped.set(pkg.organizationId, bucket);
  }

  return Array.from(grouped.entries()).map(([orgId, orgPackages]) => {
    const displayName =
      formatCleanOrgName(orgPackages[0]?.organizationName) ??
      'Tổ chức cho vay';
    const lowestRatePct = Math.min(
      ...orgPackages.map((p) => p.annualInterestPct),
    );
    const minAmountVnd = Math.min(...orgPackages.map((p) => p.minAmountVnd));
    const maxAmountVnd = Math.max(...orgPackages.map((p) => p.maxAmountVnd));
    const minTermMonths = Math.min(...orgPackages.map((p) => p.minTermMonths));
    const maxTermMonths = Math.max(...orgPackages.map((p) => p.maxTermMonths));
    const repaymentMethods = Array.from(
      new Set(orgPackages.map((p) => p.repaymentMethod)),
    );
    const repaymentLabels = repaymentMethods.map(
      (method) => REPAYMENT_SHORT_LABEL[method],
    );
    const packageNames = orgPackages.map((p) =>
      formatCleanPackageName(p.name, displayName),
    );

    const summaryDescription = `Công bố ${orgPackages.length} gói vay với hạn mức từ ${formatCompactVnd(minAmountVnd)} đến ${formatCompactVnd(maxAmountVnd)}, phương thức ${repaymentLabels.join(', ').toLowerCase()}.`;

    return {
      id: orgId,
      displayName,
      initials: getOrgInitials(displayName),
      packageCount: orgPackages.length,
      lowestRatePct,
      minAmountVnd,
      maxAmountVnd,
      minTermMonths,
      maxTermMonths,
      repaymentMethods,
      repaymentLabels,
      packageNames,
      summaryDescription,
      profile: {
        coverUrl: null,
        avatarUrl: null,
        shortDescription: null,
        detailedDescription: null,
        website: null,
        publicContact: null,
      },
    };
  });
}

export function filterAndSortLenders(
  lenders: PublicLenderSummary[],
  filters: LenderFilterState,
): PublicLenderSummary[] {
  const needle = normalizeVietnamese(filters.query);
  const maxRate = filters.maxRatePct ? Number(filters.maxRatePct) : null;
  const minAmountVnd = filters.minAmountM
    ? Number(filters.minAmountM) * 1_000_000
    : null;

  const filtered = lenders.filter((org) => {
    if (needle) {
      const haystack = normalizeVietnamese(
        `${org.displayName} ${org.packageNames.join(' ')} ${org.repaymentLabels.join(' ')} ${org.summaryDescription}`,
      );
      if (!haystack.includes(needle)) return false;
    }
    if (maxRate !== null && !Number.isNaN(maxRate) && org.lowestRatePct > maxRate) {
      return false;
    }
    if (
      minAmountVnd !== null &&
      !Number.isNaN(minAmountVnd) &&
      org.maxAmountVnd < minAmountVnd
    ) {
      return false;
    }
    if (
      filters.repaymentMethod &&
      !org.repaymentMethods.includes(filters.repaymentMethod)
    ) {
      return false;
    }
    return true;
  });

  const sorted = [...filtered];
  switch (filters.sort) {
    case 'PACKAGES_DESC':
      sorted.sort(
        (a, b) =>
          b.packageCount - a.packageCount || a.lowestRatePct - b.lowestRatePct,
      );
      break;
    case 'LIMIT_DESC':
      sorted.sort(
        (a, b) =>
          b.maxAmountVnd - a.maxAmountVnd || a.lowestRatePct - b.lowestRatePct,
      );
      break;
    case 'NAME_ASC':
      sorted.sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi'));
      break;
    case 'RATE_ASC':
    default:
      sorted.sort(
        (a, b) =>
          a.lowestRatePct - b.lowestRatePct || b.packageCount - a.packageCount,
      );
      break;
  }
  return sorted;
}

export interface PlatformPublicStats {
  verifiedOrganizations: number;
  publishedPackages: number;
  lowestRatePct: number | null;
  highestLimitVnd: number | null;
}

export function computePlatformPublicStats(
  lenders: PublicLenderSummary[],
  packages: V2PublicPackage[],
): PlatformPublicStats {
  return {
    verifiedOrganizations: lenders.length,
    publishedPackages: packages.length,
    lowestRatePct:
      packages.length > 0
        ? Math.min(...packages.map((p) => p.annualInterestPct))
        : null,
    highestLimitVnd:
      packages.length > 0
        ? Math.max(...packages.map((p) => p.maxAmountVnd))
        : null,
  };
}
