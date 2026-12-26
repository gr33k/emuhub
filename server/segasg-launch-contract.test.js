const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const player = fs.readFileSync(path.resolve(__dirname, '../public/emulator-player.html'), 'utf8');
const smoke = fs.readFileSync(path.resolve(__dirname, '../scripts/core-audit-smoke.mjs'), 'utf8');

test('SG-1000 primary launches use the declared Genesis Plus GX core', () => {
  assert.match(player, /if \(systemId === 'segaSG'\) return 'genesis_plus_gx';/);
  assert.match(player, /segaSG: 'segaMS'/);
});

test('core lanes without a qualified threaded artifact default to proven standard archives', () => {
  assert.match(player, /THREAD_DISABLED_BY_DEFAULT_CORE_LANES = new Set\(\[[\s\S]*?'segaMS\/smsplus'[\s\S]*?'segaSG\/gearsystem'[\s\S]*?'segaSaturn\/mednafen_saturn-ra-casual'[\s\S]*?'snes\/snes9x2002'[\s\S]*?\]\)/);
  assert.match(player, /THREAD_DISABLED_BY_DEFAULT_CORE_LANES\.has\(coreLaneId\) && !threadOverrideEnabled/);
  assert.match(player, /String\(configuredCoreHint \|\| launchCore \|\| ''\)/);
  assert.match(player, /earlyDosLaunchPreflight\?\.hints \|\| null,\s+launchCore,\s+preferredCore,/);
  assert.match(player, /document\.body\.dataset\.emuhubThreadMode = requestedThreadedSystem \? 'threaded' : 'standard'/);
});

test('the smoke audit does not accept the SMS wrapper as SG-1000 primary-core proof', () => {
  assert.match(smoke, /PRIMARY_WRAPPER_ALIAS_DISABLED_SYSTEMS = new Set\(\['segaSG'\]\)/);
  assert.match(smoke, /!PRIMARY_WRAPPER_ALIAS_DISABLED_SYSTEMS\.has\(systemId\)/);
});
