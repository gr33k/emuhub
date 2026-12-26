const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const player = fs.readFileSync(path.resolve(__dirname, '../public/dolphin-player.html'), 'utf8');
const start = player.indexOf('// ROM pre-flight check: verify the ROM file actually exists');
const end = player.indexOf('const debugParams = new URLSearchParams', start);
const preflight = player.slice(start, end);

test('Dolphin disc preflight runs even when extra-core bundle checks are skipped', () => {
  assert.ok(start >= 0 && end > start);
  const condition = preflight.match(/if \((!skipBundlePreflight \|\| DOLPHIN_SYSTEMS\.has\(systemId\))\) \{/);
  assert.ok(condition, 'Wii and GameCube must not skip the disc-size guard');
  const shouldCheck = new Function('skipBundlePreflight', 'DOLPHIN_SYSTEMS', 'systemId', `return ${condition[1]}`);
  const dolphinSystems = new Set(['gamecube', 'wii']);
  assert.equal(shouldCheck(true, dolphinSystems, 'wii'), true);
  assert.equal(shouldCheck(true, dolphinSystems, 'gamecube'), true);
  assert.equal(shouldCheck(true, dolphinSystems, 'msx'), false);
  assert.equal(shouldCheck(false, dolphinSystems, 'nes'), true);
});

test('Dolphin HEAD size check blocks oversized discs before runtime starts', () => {
  assert.match(player, /const DOLPHIN_BROWSER_DISC_MAX_BYTES = 1536 \* 1024 \* 1024/);
  assert.match(preflight, /fetch\(window\.EJS_gameUrl, \{ method: 'HEAD' \}\)/);
  assert.match(preflight, /romCheck\.headers\.get\('content-length'\)/);
  assert.match(preflight, /sizeBytes > DOLPHIN_BROWSER_DISC_MAX_BYTES/);
  assert.match(preflight, /showLaunchBlock\(getDolphinSizeLimitMessage\(systemId, sourceFile, sizeBytes\), 'dolphin-size'\);\s*return;/);
});

test('Dolphin first-frame observer does not rewrite unchanged loading status', () => {
  assert.match(player, /if \(statusPercentEl\?\.textContent !== '98'\) setStatusProgress\(98\)/);
  assert.match(player, /if \(statusMessageEl && statusMessageEl\.textContent !== 'Waiting for first painted frame…'\)/);
});
