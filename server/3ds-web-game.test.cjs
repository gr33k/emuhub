'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { resolve3DSWebGame } = require('./3ds-web-game');

test('only a prepared cartridge is offered to browser Azahar', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-3ds-web-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const output = path.join(root, 'prepared.cci');
  fs.writeFileSync(output, Buffer.alloc(128));
  const config = { items: {
    cartridge: { source_file: 'game.3ds' },
    package: { source_file: 'game.cia' },
    homebrew: { source_file: 'game.3dsx' },
    executable: { source_file: 'game.cxi' },
  } };
  const readyManager = { getManagedSource: () => ({ sourcePath: output }) };
  assert.equal(resolve3DSWebGame(config, 'cartridge', readyManager).state, 'ready');
  assert.equal(resolve3DSWebGame(config, 'cartridge', readyManager).bytes, 128);
  assert.equal(resolve3DSWebGame(config, 'package', readyManager).state, 'ready');
  assert.equal(resolve3DSWebGame(config, 'package', { getManagedSource: () => null }).state, 'conversion-required');
  assert.equal(resolve3DSWebGame(config, 'homebrew', readyManager).extension, '3dsx');
  assert.equal(resolve3DSWebGame(config, 'executable', readyManager).extension, 'cci');
  assert.equal(resolve3DSWebGame(config, 'unknown', readyManager).status, 404);
  assert.equal(resolve3DSWebGame(config, 'cartridge', { getManagedSource: () => null }).state, 'conversion-required');
  assert.equal(resolve3DSWebGame(config, 'cartridge', readyManager, 64).state, 'browser-size-limit');
});
