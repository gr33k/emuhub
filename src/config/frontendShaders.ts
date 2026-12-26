export interface FrontendShaderPreset {
  id: string;
  label: string;
  category: 'off' | 'crt' | 'lcd' | 'pixel';
  description: string;
  frontendFilter?: string;
  frontendOverlay?: string;
  frontendOverlaySize?: string;
  frontendOverlayBlendMode?: string;
  frontendOverlayOpacity?: number;
}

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

const FRONTEND_SHADER_PRESETS: FrontendShaderPreset[] = [
  {
    id: 'none',
    label: 'None',
    category: 'off',
    description: 'Keep frontend videos clean with no display simulation.',
  },
  {
    id: 'dmg-green',
    label: 'Game Boy DMG Dot Matrix',
    category: 'lcd',
    description: 'Muted green LCD tone with a compact monochrome dot matrix.',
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
    category: 'lcd',
    description: 'Subtle RGB dot pattern tuned for color handheld footage.',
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
    category: 'lcd',
    description: 'A neutral, fine LCD pixel grid for handheld system videos.',
    frontendFilter: 'saturate(0.92) contrast(1.04) brightness(1.02)',
    frontendOverlay: 'repeating-linear-gradient(0deg, rgba(255,255,255,0.025) 0 1px, rgba(0,0,0,0.04) 1px 2px), repeating-linear-gradient(90deg, rgba(255,255,255,0.02) 0 1px, rgba(0,0,0,0.03) 1px 2px)',
    frontendOverlaySize: '100% 2px, 2px 100%',
    frontendOverlayBlendMode: 'multiply',
    frontendOverlayOpacity: 0.7,
  },
  {
    id: 'gamegear-lcd',
    label: 'Game Gear LCD',
    category: 'lcd',
    description: 'Softer cool-toned LCD treatment inspired by the Game Gear panel.',
    frontendFilter: 'saturate(0.95) contrast(1.08) brightness(1.03)',
    frontendOverlay: 'linear-gradient(rgba(45,77,94,0.12), rgba(0,0,0,0.04)), repeating-linear-gradient(0deg, rgba(255,255,255,0.02) 0 1px, rgba(0,0,0,0.045) 1px 2px)',
    frontendOverlaySize: '100% 100%, 100% 2px',
    frontendOverlayBlendMode: 'multiply',
    frontendOverlayOpacity: 0.72,
  },
  {
    id: 'soft-crt',
    label: 'Soft CRT',
    category: 'crt',
    description: 'Balanced scanlines, contrast, and vignette for a gentle tube look.',
    frontendFilter: 'saturate(1.08) contrast(1.12) brightness(0.96)',
    frontendOverlay: 'radial-gradient(ellipse at center, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 38%, rgba(0,0,0,0.28) 100%), repeating-linear-gradient(0deg, rgba(255,255,255,0.012) 0 1px, rgba(0,0,0,0.085) 1px 3px)',
    frontendOverlaySize: '100% 100%, 100% 3px',
    frontendOverlayBlendMode: 'multiply',
    frontendOverlayOpacity: 0.82,
  },
  {
    id: 'scanlines',
    label: 'Scanlines',
    category: 'crt',
    description: 'Light horizontal scanlines without the heavier CRT color treatment.',
    frontendFilter: 'contrast(1.05) brightness(0.98)',
    frontendOverlay: 'repeating-linear-gradient(0deg, rgba(255,255,255,0.01) 0 1px, rgba(0,0,0,0.09) 1px 3px)',
    frontendOverlaySize: '100% 3px',
    frontendOverlayBlendMode: 'multiply',
    frontendOverlayOpacity: 0.8,
  },
  {
    id: 'sharp-pixels',
    label: 'Sharp Pixels',
    category: 'pixel',
    description: 'Crisp contrast for clean pixel-art footage without an overlay.',
    frontendFilter: 'contrast(1.08) saturate(1.01)',
  },
];

export function getFrontendShaderPreset(id?: string | null): FrontendShaderPreset {
  const normalizedId = normalizeFrontendShaderSelection(id);
  return FRONTEND_SHADER_PRESETS.find((preset) => preset.id === normalizedId) || FRONTEND_SHADER_PRESETS[0];
}

export function getFrontendShaderPresets(): FrontendShaderPreset[] {
  return FRONTEND_SHADER_PRESETS;
}

export function normalizeFrontendShaderSelection(value?: string | null): string {
  const normalized = String(value || '').trim();
  if (!normalized) return 'none';
  return LEGACY_FRONTEND_SHADER_ID_MAP[normalized] || normalized;
}
