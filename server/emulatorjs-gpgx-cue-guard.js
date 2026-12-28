const MINIFIED_ANCHOR = '["pcsx_rearmed","genesis_plus_gx","picodrive"';
const MINIFIED_REPLACEMENT = '["pcsx_rearmed","genesis_plus_gx","genesis-plus-gx-ra-casual","picodrive"';
const SOURCE_ANCHOR = '["pcsx_rearmed", "genesis_plus_gx", "picodrive"';
const SOURCE_REPLACEMENT = '["pcsx_rearmed", "genesis_plus_gx", "genesis-plus-gx-ra-casual", "picodrive"';
const PCE_MINIFIED_ANCHOR = '"mednafen_pce","smsplus"';
const OLD_PCE_MINIFIED = '"mednafen_pce","mednafen_pce_fast-ra-casual","smsplus"';
const PCE_MINIFIED_REPLACEMENT = '"mednafen_pce","mednafen_pce_fast-ra-casual","mednafen_supergrafx-ra-casual","smsplus"';
const PCE_SOURCE_ANCHOR = '"mednafen_pce", "smsplus"';
const OLD_PCE_SOURCE = '"mednafen_pce", "mednafen_pce_fast-ra-casual", "smsplus"';
const PCE_SOURCE_REPLACEMENT = '"mednafen_pce", "mednafen_pce_fast-ra-casual", "mednafen_supergrafx-ra-casual", "smsplus"';

/**
 * Treat isolated RetroAchievements cartridge builds exactly like their stock
 * cores when EmulatorJS decides whether to synthesize a cue sheet. Genesis and
 * PCE cartridge media must retain their real extension; genuine Sega CD and
 * PCE CD cue metadata is still selected by the existing optical launch path.
 */
function patchEmulatorJsGpgxCueGuard(content = '') {
  let next = String(content || '');
  next = next.replace(MINIFIED_ANCHOR, MINIFIED_REPLACEMENT);
  next = next.replace(SOURCE_ANCHOR, SOURCE_REPLACEMENT);
  next = next.replace(PCE_MINIFIED_ANCHOR, PCE_MINIFIED_REPLACEMENT);
  next = next.replace(PCE_SOURCE_ANCHOR, PCE_SOURCE_REPLACEMENT);
  next = next.replace(OLD_PCE_MINIFIED, PCE_MINIFIED_REPLACEMENT);
  next = next.replace(OLD_PCE_SOURCE, PCE_SOURCE_REPLACEMENT);
  return {
    content: next,
    changed: next !== content,
  };
}

module.exports = {
  MINIFIED_ANCHOR,
  MINIFIED_REPLACEMENT,
  SOURCE_ANCHOR,
  SOURCE_REPLACEMENT,
  PCE_MINIFIED_ANCHOR,
  PCE_MINIFIED_REPLACEMENT,
  PCE_SOURCE_ANCHOR,
  PCE_SOURCE_REPLACEMENT,
  patchEmulatorJsGpgxCueGuard,
};
