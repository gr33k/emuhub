import curatedRuntimeShaderNames from './curated-runtime-shader-names.json';

export type ShaderTarget = 'frontend' | 'runtime' | 'both';

export interface ShaderPreset {
  id: string;
  label: string;
  target: ShaderTarget;
  tags: string[];
  frontendFilter?: string;
  frontendOverlay?: string;
  frontendOverlaySize?: string;
  frontendOverlayBlendMode?: string;
  frontendOverlayOpacity?: number;
  runtimeShader?: string;
}

const REMOVED_RUNTIME_SHADER_NAMES = new Set([
  'emuhub-msx-crt.glslp',
  'gb-dot-matrix-inverted.glslp',
  'lcd-grid-v2.glslp',
  'lcd-grid-v2-gba-color.glslp',
  'lcd-grid-v2-gbc-color.glslp',
  'lcd-grid-v2-nds-color.glslp',
  'lcd-grid-v2-psp-color.glslp',
  'lcd-grid-v2-vba-color.glslp',
]);

const LEGACY_RUNTIME_SHADER_ID_MAP: Record<string, string> = {
  'emuhub-msx-crt': 'crt-easymode.glslp',
  'emuhub-msx-crt.glslp': 'crt-easymode.glslp',
  'dmg-green': 'gb-dot-matrix-DMG.glslp',
  'gb-dot-matrix-inverted': 'gb-dmg-dot-matrix',
  'gb-dot-matrix-inverted.glslp': 'gb-dot-matrix-DMG.glslp',
  'gbc-dot-matrix': 'lcd-shader-gbc-color.glslp',
  'gbc-lcd-grid': 'lcd-shader-gbc-color.glslp',
  'gba-lcd-grid': 'lcd-shader-gba-color.glslp',
  'lcd-grid': 'lcd-shader.glslp',
  'lcd-grid-v2': 'lcd-shader.glslp',
  'lcd-grid-v2.glslp': 'lcd-shader.glslp',
  'lcd-grid-v2-gba-color.glslp': 'lcd-shader-gba-color.glslp',
  'lcd-grid-v2-gbc-color.glslp': 'lcd-shader-gbc-color.glslp',
  'lcd-grid-v2-nds-color': 'lcd-shader-nds-color.glslp',
  'lcd-grid-v2-nds-color.glslp': 'lcd-shader-nds-color.glslp',
  'lcd-grid-v2-psp-color': 'lcd-shader-psp-color.glslp',
  'lcd-grid-v2-psp-color.glslp': 'lcd-shader-psp-color.glslp',
  'lcd-grid-v2-vba-color': 'lcd-shader-vba-color.glslp',
  'lcd-grid-v2-vba-color.glslp': 'lcd-shader-vba-color.glslp',
  'gamegear-lcd': 'zfast-lcd.glslp',
};

const LEGACY_FRONTEND_SHADER_ID_MAP: Record<string, string> = {
  'dmg-green': 'dmg-green',
  'gb-dot-matrix-DMG.glslp': 'dmg-green',
  'gb-dot-matrix-light.glslp': 'dmg-green',
  'gb-dot-matrix-pocket.glslp': 'dmg-green',
  'gb-dot-matrix-white.glslp': 'dmg-green',
  'gb-palette-dmg.glslp': 'dmg-green',
  'gb-palette-light.glslp': 'dmg-green',
  'gb-palette-pocket.glslp': 'dmg-green',
  'gameboy.glslp': 'dmg-green',
  'gameboy-light.glslp': 'dmg-green',
  'gameboy-pocket.glslp': 'dmg-green',
  'gbc-dot-matrix': 'gbc-dot-matrix',
  'lcd-shader-gbc-color.glslp': 'gbc-dot-matrix',
  'authentic_gbc_fast.glslp': 'gbc-dot-matrix',
  'lcd-grid': 'lcd-grid',
  'lcd-shader.glslp': 'lcd-grid',
  'lcd-shader-gba-color.glslp': 'lcd-grid',
  'lcd-shader-nds-color.glslp': 'lcd-grid',
  'lcd-shader-psp-color.glslp': 'lcd-grid',
  'lcd-shader-vba-color.glslp': 'lcd-grid',
  'lcd-grid-v2': 'lcd-grid',
  'lcd-grid-v2.glslp': 'lcd-grid',
  'lcd-grid-v2-gba-color.glslp': 'lcd-grid',
  'lcd-grid-v2-gbc-color.glslp': 'lcd-grid',
  'lcd-grid-v2-nds-color.glslp': 'lcd-grid',
  'lcd-grid-v2-psp-color.glslp': 'lcd-grid',
  'lcd-grid-v2-vba-color.glslp': 'lcd-grid',
  'gamegear-lcd': 'gamegear-lcd',
  'zfast-lcd.glslp': 'gamegear-lcd',
};

export const SHADER_PRESETS: ShaderPreset[] = [
  {
    id: 'none',
    label: 'None',
    target: 'both',
    tags: ['default', 'clean'],
  },
  {
    id: 'dmg-green',
    label: 'Game Boy DMG Dot Matrix',
    target: 'frontend',
    tags: ['handheld', 'gameboy', 'dmg', 'lcd'],
    frontendFilter: 'grayscale(1) sepia(0.9) hue-rotate(45deg) saturate(2.8) brightness(0.92) contrast(1.18)',
    frontendOverlay: [
      'radial-gradient(circle, rgba(18,31,13,0.72) 0 0.42px, transparent 0.72px)',
      'repeating-linear-gradient(0deg, rgba(236,255,174,0.12) 0 1px, rgba(29,47,18,0.08) 1px 2px)',
      'linear-gradient(135deg, rgba(177,202,80,0.28), rgba(80,104,38,0.16))',
    ].join(', '),
    frontendOverlaySize: '3px 3px, 100% 3px, 100% 100%',
    frontendOverlayBlendMode: 'multiply',
    frontendOverlayOpacity: 0.78,
  },
  {
    id: 'gbc-dot-matrix',
    label: 'Game Boy Color Dot Matrix',
    target: 'frontend',
    tags: ['handheld', 'gameboy', 'gbc', 'lcd', 'color'],
    frontendFilter: 'saturate(1.08) contrast(1.08) brightness(1.02)',
    frontendOverlay: [
      'radial-gradient(circle at 30% 50%, rgba(255,64,64,0.22) 0 0.38px, transparent 0.68px)',
      'radial-gradient(circle at 50% 50%, rgba(64,255,96,0.20) 0 0.38px, transparent 0.68px)',
      'radial-gradient(circle at 70% 50%, rgba(72,120,255,0.22) 0 0.38px, transparent 0.68px)',
      'repeating-linear-gradient(0deg, rgba(255,255,255,0.05) 0 1px, rgba(0,0,0,0.08) 1px 3px)',
      'repeating-linear-gradient(90deg, rgba(0,0,0,0.10) 0 1px, transparent 1px 3px)',
    ].join(', '),
    frontendOverlaySize: '3px 3px, 3px 3px, 3px 3px, 100% 3px, 3px 100%',
    frontendOverlayBlendMode: 'soft-light',
    frontendOverlayOpacity: 0.88,
  },
  {
    id: 'lcd-grid',
    label: 'LCD Grid',
    target: 'frontend',
    tags: ['handheld', 'lcd', 'gbc', 'lynx', 'wonderswan'],
    frontendFilter: 'saturate(0.92) contrast(1.04) brightness(1.02)',
    frontendOverlay: 'repeating-linear-gradient(0deg, rgba(255,255,255,0.025) 0 1px, rgba(0,0,0,0.04) 1px 2px), repeating-linear-gradient(90deg, rgba(255,255,255,0.02) 0 1px, rgba(0,0,0,0.03) 1px 2px)',
    frontendOverlaySize: '100% 2px, 2px 100%',
    frontendOverlayBlendMode: 'multiply',
    frontendOverlayOpacity: 0.7,
  },
  {
    id: 'gamegear-lcd',
    label: 'Game Gear LCD',
    target: 'frontend',
    tags: ['handheld', 'lcd', 'gamegear'],
    frontendFilter: 'saturate(0.95) contrast(1.08) brightness(1.03)',
    frontendOverlay: 'linear-gradient(rgba(45,77,94,0.12), rgba(0,0,0,0.04)), repeating-linear-gradient(0deg, rgba(255,255,255,0.02) 0 1px, rgba(0,0,0,0.045) 1px 2px)',
    frontendOverlaySize: '100% 100%, 100% 2px',
    frontendOverlayBlendMode: 'multiply',
    frontendOverlayOpacity: 0.72,
  },
  {
    id: 'soft-crt',
    label: 'Soft CRT',
    target: 'both',
    tags: ['crt', 'tv', 'console'],
    frontendFilter: 'saturate(1.08) contrast(1.12) brightness(0.96)',
    frontendOverlay: 'radial-gradient(ellipse at center, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 38%, rgba(0,0,0,0.28) 100%), repeating-linear-gradient(0deg, rgba(255,255,255,0.012) 0 1px, rgba(0,0,0,0.085) 1px 3px)',
    frontendOverlaySize: '100% 100%, 100% 3px',
    frontendOverlayBlendMode: 'multiply',
    frontendOverlayOpacity: 0.82,
    runtimeShader: 'crt-easymode.glslp',
  },
  {
    id: 'scanlines',
    label: 'Scanlines',
    target: 'frontend',
    tags: ['crt', 'scanlines', 'arcade'],
    frontendFilter: 'contrast(1.05) brightness(0.98)',
    frontendOverlay: 'repeating-linear-gradient(0deg, rgba(255,255,255,0.01) 0 1px, rgba(0,0,0,0.09) 1px 3px)',
    frontendOverlaySize: '100% 3px',
    frontendOverlayBlendMode: 'multiply',
    frontendOverlayOpacity: 0.8,
  },
  {
    id: 'sharp-pixels',
    label: 'Sharp Pixels',
    target: 'frontend',
    tags: ['pixel', 'clean', 'sharp'],
    frontendFilter: 'contrast(1.08) saturate(1.01)',
  },
  {
    id: 'crt-easymode',
    label: 'CRT Easymode',
    target: 'runtime',
    tags: ['runtime', 'crt', 'console'],
    runtimeShader: 'crt-easymode.glslp',
  },
  {
    id: 'crt-aperture',
    label: 'CRT Aperture',
    target: 'runtime',
    tags: ['runtime', 'crt', 'console'],
    runtimeShader: 'crt-aperture.glslp',
  },
  {
    id: 'crt-zfast',
    label: 'CRT zFast',
    target: 'runtime',
    tags: ['runtime', 'crt', 'console'],
    runtimeShader: 'crt-zfast',
  },
  {
    id: 'crt-geom',
    label: 'CRT Geom',
    target: 'runtime',
    tags: ['runtime', 'crt', 'console'],
    runtimeShader: 'crt-geom.glslp',
  },
  {
    id: 'crt-mattias',
    label: 'CRT Mattias',
    target: 'runtime',
    tags: ['runtime', 'crt', 'console'],
    runtimeShader: 'crt-mattias.glslp',
  },
  {
    id: 'crt-lottes',
    label: 'CRT Lottes',
    target: 'runtime',
    tags: ['runtime', 'crt', 'console'],
    runtimeShader: 'crt-lottes',
  },
  {
    id: 'crt-beam',
    label: 'CRT Beam',
    target: 'runtime',
    tags: ['runtime', 'crt', 'console'],
    runtimeShader: 'crt-beam',
  },
  {
    id: 'gb-dmg-dot-matrix',
    label: 'Game Boy DMG Dot Matrix',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'dmg', 'lcd'],
    runtimeShader: 'gb-dot-matrix-DMG.glslp',
  },
  {
    id: 'gb-dot-matrix-light',
    label: 'Game Boy Light Dot Matrix',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'gbl', 'lcd'],
    runtimeShader: 'gb-dot-matrix-light.glslp',
  },
  {
    id: 'gb-dot-matrix-pocket',
    label: 'Game Boy Pocket Dot Matrix',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'gbp', 'lcd'],
    runtimeShader: 'gb-dot-matrix-pocket.glslp',
  },
  {
    id: 'gb-dot-matrix-white',
    label: 'Game Boy White Dot Matrix',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'dmg', 'lcd'],
    runtimeShader: 'gb-dot-matrix-white.glslp',
  },
  {
    id: 'gb-palette-dmg',
    label: 'Game Boy DMG Palette',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'dmg', 'palette'],
    runtimeShader: 'gb-palette-dmg.glslp',
  },
  {
    id: 'gb-palette-light',
    label: 'Game Boy Light Palette',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'gbl', 'palette'],
    runtimeShader: 'gb-palette-light.glslp',
  },
  {
    id: 'gb-palette-pocket',
    label: 'Game Boy Pocket Palette',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'gbp', 'palette'],
    runtimeShader: 'gb-palette-pocket.glslp',
  },
  {
    id: 'gameboy',
    label: 'Game Boy LCD Classic',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'dmg', 'lcd'],
    runtimeShader: 'gameboy.glslp',
  },
  {
    id: 'gameboy-light',
    label: 'Game Boy Light Screen',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'gbl', 'lcd'],
    runtimeShader: 'gameboy-light.glslp',
  },
  {
    id: 'gameboy-pocket',
    label: 'Game Boy Pocket Screen',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'gbp', 'lcd'],
    runtimeShader: 'gameboy-pocket.glslp',
  },
  {
    id: 'gbc-authentic',
    label: 'Game Boy Color Authentic',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'gbc', 'lcd'],
    runtimeShader: 'authentic_gbc_fast.glslp',
  },
  {
    id: 'gbc-color',
    label: 'Game Boy Color LCD',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'gbc', 'lcd'],
    runtimeShader: 'gbc-color.glslp',
  },
  {
    id: 'gbc-gambatte-color',
    label: 'Game Boy Color Gambatte',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'gbc', 'color'],
    runtimeShader: 'gbc-gambatte-color.glslp',
  },
  {
    id: 'gba-color',
    label: 'Game Boy Advance Color',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gba', 'color', 'lcd'],
    runtimeShader: 'gba-color.glslp',
  },
  {
    id: 'lcd-shader',
    label: 'LCD Shader',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'lcd'],
    runtimeShader: 'lcd-shader.glslp',
  },
  {
    id: 'lcd-shader-gbc-color',
    label: 'LCD Shader GBC Color',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gameboy', 'gbc', 'lcd'],
    runtimeShader: 'lcd-shader-gbc-color.glslp',
  },
  {
    id: 'lcd-shader-gba-color',
    label: 'LCD Shader GBA Color',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gba', 'lcd'],
    runtimeShader: 'lcd-shader-gba-color.glslp',
  },
  {
    id: 'lcd-shader-nds-color',
    label: 'LCD Shader DS Color',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'nds', 'lcd'],
    runtimeShader: 'lcd-shader-nds-color.glslp',
  },
  {
    id: 'lcd-shader-psp-color',
    label: 'LCD Shader PSP Color',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'psp', 'lcd'],
    runtimeShader: 'lcd-shader-psp-color.glslp',
  },
  {
    id: 'lcd-shader-vba-color',
    label: 'LCD Shader VBA Color',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gba', 'lcd'],
    runtimeShader: 'lcd-shader-vba-color.glslp',
  },
  {
    id: 'zfast-lcd',
    label: 'zFast LCD',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'lcd', 'fast'],
    runtimeShader: 'zfast-lcd.glslp',
  },
  {
    id: 'dot',
    label: 'Dot Matrix',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'lcd', 'dot'],
    runtimeShader: 'dot.glslp',
  },
  {
    id: 'ds-hybrid-sabr',
    label: 'DS Hybrid SABR',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'nds', 'scale'],
    runtimeShader: 'ds-hybrid-sabr.glslp',
  },
  {
    id: 'psp-color',
    label: 'PSP Color',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'psp', 'color'],
    runtimeShader: 'psp-color.glslp',
  },
  {
    id: 'nds-color',
    label: 'Nintendo DS Color',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'nds', 'color'],
    runtimeShader: 'nds-color.glslp',
  },
  {
    id: 'nds',
    label: 'Nintendo DS LCD',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'nds', 'lcd'],
    runtimeShader: 'nds.glslp',
  },
  {
    id: 'vba-color',
    label: 'VisualBoy Advance Color',
    target: 'runtime',
    tags: ['runtime', 'handheld', 'gba', 'color'],
    runtimeShader: 'vba-color.glslp',
  },
  {
    id: 'scalehq2x',
    label: '2x ScaleHQ',
    target: 'runtime',
    tags: ['runtime', 'scale', 'pixel'],
    runtimeShader: '2xScaleHQ.glslp',
  },
  {
    id: 'scalehq4x',
    label: '4x ScaleHQ',
    target: 'runtime',
    tags: ['runtime', 'scale', 'pixel'],
    runtimeShader: '4xScaleHQ.glslp',
  },
];

export function getShaderPreset(id?: string | null): ShaderPreset {
  const normalizedId = normalizeFrontendShaderSelection(id);
  return SHADER_PRESETS.find((preset) => preset.id === normalizedId) || SHADER_PRESETS[0];
}

export function getShaderPresetsForTarget(target: ShaderTarget): ShaderPreset[] {
  return SHADER_PRESETS.filter((preset) => preset.target === target || preset.target === 'both');
}

export function getRuntimeShaderPresets(systemId?: string): ShaderPreset[] {
  const presets = SHADER_PRESETS.filter((preset) => preset.id === 'none' || preset.target === 'runtime');
  const none = presets.find((preset) => preset.id === 'none');
  const byId = new Map<string, ShaderPreset>();
  const runtimeShaderNames = new Set<string>();

  for (const preset of presets.filter((entry) => entry.id !== 'none')) {
    if (preset.runtimeShader && REMOVED_RUNTIME_SHADER_NAMES.has(preset.runtimeShader)) continue;
    byId.set(preset.id, preset);
    if (preset.runtimeShader) runtimeShaderNames.add(preset.runtimeShader);
  }

  const curatedShaders = Array.isArray(curatedRuntimeShaderNames?.shaderNames)
    ? curatedRuntimeShaderNames.shaderNames
    : [];

  for (const runtimeShader of curatedShaders) {
    if (REMOVED_RUNTIME_SHADER_NAMES.has(runtimeShader)) continue;
    if (runtimeShaderNames.has(runtimeShader)) continue;
    byId.set(runtimeShader, {
      id: runtimeShader,
      label: runtimeShader,
      target: 'runtime',
      tags: ['runtime'],
      runtimeShader,
    });
    runtimeShaderNames.add(runtimeShader);
  }

  const system = systemId?.toLowerCase();
  const tag = system === 'gb' ? 'gameboy' : system;
  const handheld = ['gb', 'gbc', 'gba', 'nds', 'psp', 'segagg', 'lynx', 'ngp', 'ws', 'pokemini'].includes(system || '');
  const priority = (preset: ShaderPreset) => {
    if (!tag) return 0;
    if (preset.id === system + '-color' || (system === 'segagg' && preset.id === 'zfast-lcd')) return -1;
    if (preset.tags.includes(tag)) return 0;
    return preset.tags.includes(handheld ? 'handheld' : 'crt') ? 1 : 2;
  };
  const rest = [...byId.values()]
    .sort((a, b) => priority(a) - priority(b) || compareRuntimeShaderPresets(a, b));
  return none ? [none, ...rest] : rest;
}

export function getRuntimeShaderPresetDisplayName(preset: ShaderPreset): string {
  if (preset.label && preset.label !== preset.id) return preset.label;
  return preset.runtimeShader || preset.label;
}

export function getRuntimeShaderPresetValue(preset: ShaderPreset): string {
  if (preset.id === 'none') return 'none';
  return normalizeRuntimeShaderSelection(preset.runtimeShader || preset.id);
}

export function normalizeFrontendShaderSelection(value?: string | null): string {
  const normalized = String(value || '').trim();
  if (!normalized) return 'none';
  return LEGACY_FRONTEND_SHADER_ID_MAP[normalized] || normalized;
}

export function normalizeRuntimeShaderSelection(value?: string | null): string {
  const normalized = String(value || '').trim();
  if (!normalized) return 'none';
  const remapped = LEGACY_RUNTIME_SHADER_ID_MAP[normalized] || normalized;
  const preset = SHADER_PRESETS.find((entry) => entry.id === remapped || entry.runtimeShader === remapped);
  if (preset?.id === 'none') return 'none';
  if (preset?.runtimeShader) return preset.runtimeShader;
  return remapped;
}

function compareRuntimeShaderPresets(a: ShaderPreset, b: ShaderPreset): number {
  const leftName = getRuntimeShaderPresetDisplayName(a);
  const rightName = getRuntimeShaderPresetDisplayName(b);
  const rankDiff = getRuntimeShaderGroupRank(leftName) - getRuntimeShaderGroupRank(rightName);
  if (rankDiff !== 0) return rankDiff;
  return leftName.localeCompare(rightName, undefined, {
    sensitivity: 'base',
    numeric: true,
  });
}

function getRuntimeShaderGroupRank(name: string): number {
  const normalized = String(name || '').toLowerCase();
  if (normalized.includes('crt')) return 10;
  if (normalized.includes('scalehq')) return 20;
  if (normalized.includes('gameboy') || normalized.includes('gb-') || normalized.includes('gbp') || normalized.includes('gbl') || normalized.includes('dmg')) return 30;
  if (normalized.includes('gbc') || normalized.includes('authentic_gbc')) return 40;
  if (normalized.includes('gba') || normalized.includes('vba')) return 50;
  if (normalized.includes('lcd')) return 60;
  if (normalized.includes('nds') || normalized.includes('psp')) return 70;
  return 100;
}
