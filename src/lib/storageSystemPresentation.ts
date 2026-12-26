const LEGACY_MEDIA_LABELS: Record<string, string> = {
  thomson: 'Thomson MO/TO Computers',
  'ps2-disc': 'PlayStation 2 Disc Media',
  fbneo: 'Arcade (FinalBurn Neo)',
};

export function storageSystemLabel(systemId: string, apiLabel?: string, catalogLabel?: string): string {
  if (apiLabel && apiLabel !== systemId) return apiLabel;
  return catalogLabel || LEGACY_MEDIA_LABELS[systemId] || systemId;
}
