export function filterComparePackages<T extends { id: string }>(
  selectedIds: string[],
  publicPackages: T[],
): { valid: T[]; removedIds: string[] } {
  const byId = new Map(publicPackages.map((p) => [p.id, p]));
  const removedIds = selectedIds.filter((id) => !byId.has(id));
  const valid = selectedIds
    .map((id) => byId.get(id))
    .filter((p): p is T => Boolean(p));
  return { valid, removedIds };
}
