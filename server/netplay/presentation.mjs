// Personal output settings only. Never copy a single-player core, cheats, rewind or save policy into a room.
export function presentationPreferences(effective = {}) {
  const volume = effective['audio.volume'];
  const shader = typeof effective['video.shader'] === 'string' ? effective['video.shader'] : '';
  const aspect = effective['video.aspectRatio'];
  return {
    volume: Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0.8,
    shader: effective['video.shaderEnabled'] === true && shader ? shader : 'disabled',
    aspect: ['core', '4:3', '16:9', 'pixel-perfect', 'stretch'].includes(aspect) ? aspect : 'core',
  };
}
export async function loadPresentation(candidate, fetcher = fetch) {
  const query = new URLSearchParams({ systemId: candidate.systemId, gameKey: candidate.gameId });
  const response = await fetcher(`/api/remote/preferences/effective?${query}`, {
    cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Personal display preferences could not be loaded.');
  return presentationPreferences((await response.json()).effective);
}
export function configurePresentation(emu, preferences) {
  // Indices from this pinned RetroArch source's gfx/video_defines.h.
  const aspect = { '4:3': 0, '16:9': 1, 'pixel-perfect': 21, core: 22, stretch: 24 }[preferences.aspect];
  emu.retroarchOpts = [
    { name: 'aspect_ratio_index', default: String(aspect), isString: false },
    { name: 'video_scale_integer', default: preferences.aspect === 'pixel-perfect' ? 'true' : 'false', isString: false },
  ];
  emu.config.hideSettings = [...(emu.config.hideSettings || []), 'aspect_ratio_index', 'video_scale_integer'];
  if (preferences.shader !== 'disabled' && !emu.config.shaders?.[preferences.shader]) {
    emu.config.defaultOptions.shader = 'disabled';
    return false;
  }
  return true;
}
