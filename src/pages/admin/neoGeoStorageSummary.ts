export function mergeLegacyNeoGeoStorage(summary: Record<string, number>): Record<string, number> {
  const legacyBytes = Number(summary.neogeo) || 0;
  if (legacyBytes <= 0) return summary;
  const merged = { ...summary, neogeoaes: (Number(summary.neogeoaes) || 0) + legacyBytes };
  delete merged.neogeo;
  return merged;
}
