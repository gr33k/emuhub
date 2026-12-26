export type FdsLanguageLabelMode = 'none' | 'english' | 'both';

export const DEFAULT_FDS_LANGUAGE_LABEL_MODE: FdsLanguageLabelMode = 'english';

export function normalizeFdsLanguageLabelMode(value: unknown): FdsLanguageLabelMode {
  return value === 'none' || value === 'both' || value === 'english'
    ? value
    : DEFAULT_FDS_LANGUAGE_LABEL_MODE;
}

export function getFdsLanguageBadge(
  systemId: string | undefined,
  sourceFile: string | undefined,
  mode: unknown,
): string | null {
  if (systemId !== 'fds') return null;
  const normalizedMode = normalizeFdsLanguageLabelMode(mode);
  if (normalizedMode === 'none') return null;

  const source = String(sourceFile || '');
  const isEnglishTranslation = /\(\s*En(?:glish)?\s*\)|\[\s*T[+-](?:Eng|English)[^\]]*\]/i.test(source);
  if (isEnglishTranslation) return 'English Translation';
  if (normalizedMode === 'both' && /\(\s*Japan\s*\)/i.test(source)) return 'Japanese';
  return null;
}
