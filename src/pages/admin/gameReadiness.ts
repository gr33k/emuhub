export type ReadinessSystem = 'scummvm' | '3ds' | 'switch' | 'switch2';
export type ReadinessTone = 'neutral' | 'green' | 'amber' | 'red' | 'blue';

export interface ReadinessBadge {
  label: string;
  tone: ReadinessTone;
  detail?: string;
}

export interface ReadinessRow {
  system: ReadinessSystem;
  key: string;
  title: string;
  source: string;
  preparation: ReadinessBadge;
  launch: ReadinessBadge;
}

export interface CatalogItem {
  title?: string;
  source_file?: string;
  rom_extension?: string;
  scummvm_id?: string;
}

export interface Catalog {
  items?: Record<string, CatalogItem>;
}

export interface ScummVMAudit {
  compatibility?: Record<string, {
    status?: 'compatible' | 'warning' | 'incompatible';
    reason?: string;
    detail?: string;
  }>;
}

export interface ThreeDSStatus {
  gameKey: string;
  state: 'ready' | 'converted' | 'encrypted' | 'package' | 'unsupported' | 'failed';
  message?: string;
}

export interface SwitchPreflight {
  gameKey: string;
  status: string;
  reason?: string;
}

export interface Switch2Package {
  sourceFile: string;
  title: string;
  titleId?: string | null;
  duplicateTitleId?: boolean;
  preparation: 'nup-only';
  launch: 'not-launchable';
  contentReference?: { state: string; verifiedAtUtc?: string; receiptSha256?: string } | null;
  sourceValidation?: { state: 'valid' | 'invalid'; reason?: string; packageCount?: number } | null;
}

const badge = (label: string, tone: ReadinessTone, detail?: string): ReadinessBadge => ({ label, tone, detail });

const SWITCH_NEXT_STEP: Record<string, string> = {
  MISSING_KEY_AREA_NAMES: 'Import your own current prod.keys in BIOS Manager, then recheck this game.',
  MISSING_TITLE_KEYS: 'Import matching title.keys in BIOS Manager, then recheck this game.',
  TITLE_KEYS_UNKNOWN: 'Import your own title.keys in BIOS Manager to check rights coverage.',
  AMBIGUOUS_TITLE_KEYS: 'Resolve duplicate title-key entries in your private key file, then recheck.',
  DERIVATION_UNVERIFIED: 'Key derivation could not be verified from this source; inspect it manually.',
  UNCLASSIFIED: 'This image could not be inspected safely. Check the file format and source.',
  KEYS_UNAVAILABLE: 'Import your own valid Switch keys in BIOS Manager, then recheck.',
};

function sourceStem(source: string): string {
  return source.split('/').pop()?.replace(/\.[^.]+$/, '') || source;
}

export function catalogReadinessRows(
  system: Exclude<ReadinessSystem, 'switch2'>,
  catalog: Catalog,
  options: {
    scummvm?: ScummVMAudit;
    threeDS?: ThreeDSStatus[];
    switchPreflight?: SwitchPreflight[];
  } = {},
): ReadinessRow[] {
  const threeDS = new Map((options.threeDS || []).map(game => [game.gameKey, game]));
  const switchPreflight = new Map((options.switchPreflight || []).map(game => [game.gameKey, game]));
  return Object.entries(catalog.items || {}).map(([key, item]) => {
    const source = String(item.source_file || '');
    const title = String(item.title || key);
    let preparation = badge('Indexed', 'blue');
    let launch = badge('Not tested', 'amber');

    if (system === 'scummvm') {
      const audit = options.scummvm?.compatibility;
      const result = audit?.[key] || audit?.[sourceStem(source)];
      if (result?.status === 'compatible') {
        preparation = badge('Audit compatible', 'green');
        launch = badge('Gameplay untested', 'blue', 'Audit compatibility does not prove gameplay.');
      } else if (result?.status === 'warning') {
        preparation = badge('Review warning', 'amber', result.detail || result.reason);
        launch = badge('Gameplay untested', 'blue');
      } else if (result?.status === 'incompatible') {
        preparation = badge('Not supported', 'red', result.detail || result.reason);
        launch = badge('Not qualified', 'red');
      } else {
        preparation = badge('Audit needed', 'blue');
        launch = badge('Not tested', 'amber');
      }
    } else if (system === '3ds') {
      const state = threeDS.get(key);
      if (state?.state === 'ready' || state?.state === 'converted') {
        preparation = badge(state.state === 'converted' ? 'Prepared' : 'Ready source', 'green');
        launch = badge('Gameplay untested', 'blue', 'Preparation does not prove Azahar gameplay.');
      } else if (state?.state === 'encrypted' || state?.state === 'package') {
        preparation = badge('Needs preparation', 'amber', state.message);
        launch = badge('Needs prep', 'red');
      } else if (state?.state === 'unsupported' || state?.state === 'failed') {
        preparation = badge(state.state === 'unsupported' ? 'Separate format' : 'Check file', 'red', state.message);
        launch = badge('Not qualified', 'red');
      } else {
        preparation = badge('Check preparation', 'blue');
        launch = badge('Not tested', 'amber');
      }
    } else {
      const result = switchPreflight.get(key);
      if (!result) {
        preparation = badge('Source unchecked', 'blue', 'Run preflight to check source and key names.');
        launch = badge('Gameplay untested', 'blue');
      } else if (result.status === 'NAS_NAMES_PRESENT' || result.status === 'IMAGE_TICKET_PRESENT') {
        preparation = badge('Source check passed', 'green', 'Source/key check only.');
        launch = badge('Gameplay untested', 'blue', 'Client transfer and gameplay are separate gates.');
      } else {
        preparation = badge('Needs action', 'red', SWITCH_NEXT_STEP[result.status] || result.reason || 'Review the source in Switch preflight.');
        launch = badge('Not qualified', 'red');
      }
    }

    return { system, key, title, source, preparation, launch };
  }).sort((a, b) => a.title.localeCompare(b.title) || a.key.localeCompare(b.key));
}

export function switch2ReadinessRows(packages: Switch2Package[]): ReadinessRow[] {
  return packages.map(item => ({
    system: 'switch2' as const,
    key: item.sourceFile,
    title: item.title.replace(/\s*\[[^\]]+\]/g, '').trim() || item.title,
    source: item.sourceFile,
    preparation: item.duplicateTitleId
      ? badge('Duplicate ID', 'red', 'Resolve the duplicate package identity before using this source.')
      : !item.titleId
        ? badge('Check package', 'red', 'A valid Switch 2 title ID is required to identify this NUP.')
      : item.sourceValidation?.state === 'invalid'
        ? badge('Check package', 'red', item.sourceValidation.reason === 'NUP_PACKAGE_ID_CONFLICT'
          ? 'Package IDs do not match the game ID.'
          : item.sourceValidation.reason === 'NUP_TOC_BOUNDS_INVALID'
            ? 'The NUP package table is malformed or incomplete.'
            : 'The NUP source failed its bounded integrity check.')
      : item.sourceValidation?.state !== 'valid'
        ? badge('Check package', 'blue', 'Run Scan / Prepare to validate this NUP source.')
      : item.contentReference?.state === 'nas-content-ready'
        ? badge('Content verified', 'green', 'Direct NUP source verified; native gameplay remains a separate test.')
        : badge('Direct NUP', 'green', 'No server preparation is required for a root NUP. Package integrity and native gameplay are not proven by indexing.'),
    launch: badge('Native launch unverified', 'amber', 'Direct NUP gameplay still needs a native-client test.'),
  })).sort((a, b) => a.title.localeCompare(b.title) || a.key.localeCompare(b.key));
}
