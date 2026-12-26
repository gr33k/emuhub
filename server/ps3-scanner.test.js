'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  parsePS3GameDirectoryName,
  scanPS3LaunchEntries,
} = require('./ps3-scanner');

test('PS3 folder names retain title IDs and clean display titles', () => {
  assert.deepEqual(parsePS3GameDirectoryName('BCUS98123-[Uncharted_2]'), {
    titleId: 'BCUS98123',
    title: 'Uncharted 2',
  });
  assert.deepEqual(parsePS3GameDirectoryName('Custom Homebrew'), {
    titleId: '',
    title: 'Custom Homebrew',
  });
});

test('PS3 scanner indexes only bounded folder launch targets', (t) => {
  const romDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ps3-scan-'));
  t.after(() => fs.rmSync(romDir, { recursive: true, force: true }));

  const gameRoot = path.join(romDir, 'GAMES', 'BCES00065-[Uncharted]');
  fs.mkdirSync(path.join(gameRoot, 'PS3_GAME', 'USRDIR'), { recursive: true });
  fs.writeFileSync(path.join(gameRoot, 'PS3_GAME', 'USRDIR', 'EBOOT.BIN'), 'test');
  fs.writeFileSync(path.join(gameRoot, 'PS3_GAME', 'PARAM.SFO'), 'test');
  fs.mkdirSync(path.join(romDir, 'GAMES', 'BROKEN000-[Missing executable]'), { recursive: true });
  fs.mkdirSync(path.join(romDir, 'PS3ISO'), { recursive: true });
  fs.writeFileSync(path.join(romDir, 'PS3ISO', 'Needs qualification.iso'), 'test');

  const scan = scanPS3LaunchEntries(romDir);
  assert.equal(scan.entries.length, 1);
  assert.equal(scan.entries[0].key, 'Uncharted');
  assert.equal(scan.entries[0].source_file, 'GAMES/BCES00065-[Uncharted]/PS3_GAME/USRDIR/EBOOT.BIN');
  assert.equal(scan.entries[0].ps3_content_root, 'GAMES/BCES00065-[Uncharted]');
  assert.equal(scan.entries[0].ps3_title_id, 'BCES00065');
  assert.equal(scan.entries[0].preferred_core, 'rpcs3');
  assert.deepEqual(scan.ignoredIsoFiles, ['PS3ISO/Needs qualification.iso']);
  assert.equal(scan.truncated, false);
});
