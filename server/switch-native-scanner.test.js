'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { cleanTitle, scanSwitchLaunchEntries } = require('./switch-native-scanner');

test('normalizes release folders without exposing their packer tags', () => {
  assert.equal(cleanTitle('Assassins_Creed_III_Remastered_NSW-VENOM'), 'Assassins Creed III Remastered');
  assert.equal(cleanTitle('Kirby_Star_Allies_(RF)_PROPER_NSW'), 'Kirby Star Allies');
  assert.equal(cleanTitle('Arcade.Archives.DONKEY.KONG.eShop.NSW-BigBlueBox'), 'Arcade Archives DONKEY KONG');
});

test('scans base packages, ignores multipart archives and add-ons, and prefers XCI', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-switch-scan-'));
  try {
    const game = path.join(root, 'Mortal_Kombat_11');
    fs.mkdirSync(game);
    fs.writeFileSync(path.join(game, 'game.nsp'), 'base');
    fs.writeFileSync(path.join(game, 'game.xci'), 'base');
    fs.writeFileSync(path.join(game, 'game.rar'), 'archive');
    fs.writeFileSync(path.join(root, 'bbb-n-alpwa.nsp'), 'unlabeled');
    const update = path.join(root, 'Game Upd v1.0.1');
    fs.mkdirSync(update);
    fs.writeFileSync(path.join(update, 'update.nsp'), 'addon');
    const dlc = path.join(game, 'Mortal_Kombat_11_DLC_Unlocker_NSW-VENOM');
    fs.mkdirSync(dlc);
    fs.writeFileSync(path.join(dlc, 'addon.nsp'), 'addon');
    const release = path.join(root, 'Kirby_Star_Allies_(RF)_PROPER_NSW');
    fs.mkdirSync(release);
    fs.writeFileSync(path.join(release, 'short-name.xci'), 'base');
    const result = scanSwitchLaunchEntries(root);
    assert.equal(result.truncated, false);
    assert.deepEqual(result.entries.map((entry) => entry.title), ['Kirby Star Allies', 'Mortal Kombat 11']);
    assert.equal(result.entries[1].source_file, 'Mortal_Kombat_11/game.xci');
    assert.equal(result.entries[1].preferred_core, 'ryujinx');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
