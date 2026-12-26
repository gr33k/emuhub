'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const start = source.indexOf('function isAllowedAutomaticSaveCore(');
const end = source.indexOf('\nfunction listUserSaveInventory(', start);
assert.ok(start >= 0 && end > start, 'automatic save lane guard must be present');

const isAllowedAutomaticSaveCore = vm.runInNewContext(
  `${source.slice(start, end)}\nisAllowedAutomaticSaveCore;`,
  {
    resolveConfiguredAutomaticSaveCore: (game) => game.systemId === 'nes' ? 'nestopia' : game.systemId,
    AUTOMATIC_SAVE_WRAPPER_CORES: {},
    SEGA_RA_LANES: {},
    HANDHELD_RA_LANES: {},
    NES_RA_LANES: {},
    ADDITIONAL_RA_LANES: {},
    N64_PARALLEL_RA_LANE: { coreId: 'parallel_n64' },
    STOCK_RA_LANES: {},
    saveSyncStore: {
      describeTarget: (systemId, coreId) => {
        if (systemId !== 'nes' || !['fceumm', 'nestopia'].includes(coreId)) throw new Error('Unsupported target');
      },
    },
  },
);

const nes = { systemId: 'nes' };

test('allows NES FCEUmm saves only for an authenticated desktop launch lane', () => {
  assert.equal(isAllowedAutomaticSaveCore(nes, 'fceumm', { clientId: 'desktop-windows' }), true);
  assert.equal(isAllowedAutomaticSaveCore(nes, 'fceumm', { clientId: 'desktop-macos' }), true);
  assert.equal(isAllowedAutomaticSaveCore(nes, 'fceumm', { clientId: 'ios-sideload' }), false);
  assert.equal(isAllowedAutomaticSaveCore(nes, 'fceumm', null), false);
});

test('keeps the configured hosted NES save core available', () => {
  assert.equal(isAllowedAutomaticSaveCore(nes, 'nestopia', null), true);
  assert.equal(isAllowedAutomaticSaveCore(nes, 'unknown-core', { clientId: 'desktop-windows' }), false);
});
