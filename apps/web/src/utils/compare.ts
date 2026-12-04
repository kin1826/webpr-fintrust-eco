import type { PublicPackage } from '../types/contracts';

export function filterComparePackages(
  selectedIds: string[],
  publicPackages: PublicPackage[],
): { valid: PublicPackage[]; removedIds: string[] } {
  const byId = new Map(publicPackages.map((p) => [p.id, p]));
  const removedIds = selectedIds.filter((id) => !byId.has(id));
  const valid = selectedIds
    .map((id) => byId.get(id))
    .filter((p): p is PublicPackage => Boolean(p));
  return { valid, removedIds };
}

