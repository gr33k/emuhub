export type RetroAchievementsQualification =
  | 'qualified'
  | 'qualifying'
  | 'replacement_required'
  | 'standalone_gap';

export interface RetroAchievementsSupportSystem {
  systemId: string;
  name: string;
  coreId: string;
  coreName: string;
  qualification: RetroAchievementsQualification;
  note?: string;
  artifactReady: boolean;
  artifactStatus?: string;
  artifactReason?: string;
  runtimeReady: boolean;
  runtimeStatus?: string;
}

export interface RetroAchievementsSupportMatrix {
  schema: number;
  reviewedAt: string;
  officialSources: string[];
  summary: {
    providerSupported: number;
    artifactReady: number;
    ready: number;
    qualifying: number;
    replacementRequired: number;
    standaloneGap: number;
  };
  webSummary?: {
    supported: number;
    ready: number;
    pending: number;
    nativeFuture: number;
  };
  systems: RetroAchievementsSupportSystem[];
  providerUnsupported: string[];
  notInEmuHub: string[];
}

export const RETROACHIEVEMENTS_QUALIFICATION_LABELS: Record<RetroAchievementsQualification, string> = {
  qualified: 'Ready',
  qualifying: 'Setup needed',
  replacement_required: 'Setup needed',
  standalone_gap: 'Standalone required',
};

export function readyRetroAchievementsSystems(matrix?: RetroAchievementsSupportMatrix) {
  return matrix?.systems.filter((system) => system.runtimeReady) || [];
}

export function retroAchievementsSupportLabel(system: RetroAchievementsSupportSystem) {
  if (system.runtimeReady) return 'Ready';
  if (system.artifactReady) return 'Core installed';
  return RETROACHIEVEMENTS_QUALIFICATION_LABELS[system.qualification];
}
