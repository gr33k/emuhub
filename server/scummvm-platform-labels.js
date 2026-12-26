'use strict';

// Display-only fallbacks for archives whose filenames omit their known platform.
const SCUMMVM_REMOTE_PLATFORM_FALLBACKS = Object.freeze({
  'european space simulator mega': 'pc',
  "fun seeker's guide": 'pc',
  'galactic empire': 'pc',
  'legend of djel': 'pc',
  'loom (cd tg16)': 'pce',
  'maniac mansion (nes)': 'nes',
  'oliver & company': 'pc',
});

function resolveRemoteScummVMPlatform(systemId, gameKey, game) {
  const configured = String(game?.platform || '').trim();
  if (configured) return configured;
  if (String(systemId || '').trim().toLowerCase() !== 'scummvm') return '';
  return SCUMMVM_REMOTE_PLATFORM_FALLBACKS[String(gameKey || '').trim().toLowerCase()] || '';
}

module.exports = {
  SCUMMVM_REMOTE_PLATFORM_FALLBACKS,
  resolveRemoteScummVMPlatform,
};
