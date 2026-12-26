'use strict';

function resolveIOSNativeDOSCoreOptions({
  baseOptions = {},
  selectedAudioMode = '',
  mt32Available = false,
  gusAvailable = false,
} = {}) {
  const options = {
    ...(baseOptions && typeof baseOptions === 'object' ? baseOptions : {}),
  };
  const mode = String(selectedAudioMode || '').trim().toLowerCase();

  if (mode === 'mt32' && mt32Available) {
    options.dosbox_pure_midi = 'MT32_CONTROL.ROM';
    options.dosbox_pure_gus = 'false';
    return options;
  }
  if (mode === 'gus' && gusAvailable) {
    options.dosbox_pure_midi = 'disabled';
    options.dosbox_pure_gus = 'true';
    return options;
  }
  if (mode === 'mt32' || mode === 'gus' || mode === 'sb16') {
    options.dosbox_pure_midi = 'disabled';
    options.dosbox_pure_gus = 'false';
    options.dosbox_pure_sblaster_type = 'sb16';
  }
  return options;
}

module.exports = {
  resolveIOSNativeDOSCoreOptions,
};
