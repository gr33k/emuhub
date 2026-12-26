'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  resolveIOSNativeDOSCoreOptions,
} = require('./ios-native-dos-options');

function run() {
  assert.deepStrictEqual(
    resolveIOSNativeDOSCoreOptions({
      baseOptions: { dosbox_pure_cpu_core: 'normal' },
      selectedAudioMode: 'mt32',
      mt32Available: true,
      gusAvailable: true,
    }),
    {
      dosbox_pure_cpu_core: 'normal',
      dosbox_pure_midi: 'MT32_CONTROL.ROM',
      dosbox_pure_gus: 'false',
    },
  );

  assert.deepStrictEqual(
    resolveIOSNativeDOSCoreOptions({
      selectedAudioMode: 'gus',
      mt32Available: true,
      gusAvailable: true,
    }),
    {
      dosbox_pure_midi: 'disabled',
      dosbox_pure_gus: 'true',
    },
  );

  for (const unavailableMode of ['mt32', 'gus']) {
    assert.deepStrictEqual(
      resolveIOSNativeDOSCoreOptions({
        selectedAudioMode: unavailableMode,
        mt32Available: false,
        gusAvailable: false,
      }),
      {
        dosbox_pure_midi: 'disabled',
        dosbox_pure_gus: 'false',
        dosbox_pure_sblaster_type: 'sb16',
      },
    );
  }

  assert.deepStrictEqual(
    resolveIOSNativeDOSCoreOptions({
      baseOptions: { dosbox_pure_cycles: 'auto' },
      selectedAudioMode: '',
    }),
    { dosbox_pure_cycles: 'auto' },
  );

  const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  assert.match(serverSource, /resolveCoreOptions:\s*resolveIOSNativeCoreOptions/);
  assert.match(serverSource, /detectDosArchivePreferredAudioMode\(\s*sourcePath,\s*sourceMode,/);
  assert.match(serverSource, /hasScummVMMT32Roms\(path\.join\(DATA_DIR, 'scummvm', 'bios'\)\)/);
  assert.match(serverSource, /gusAvailable:\s*hasDosUltrasndSupport\(\)/);

  process.stdout.write('iOS native DOS option tests passed\n');
}

run();
