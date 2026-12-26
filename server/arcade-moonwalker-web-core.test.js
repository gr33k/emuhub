const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const player = fs.readFileSync(path.join(__dirname, '..', 'public', 'emulator-player.html'), 'utf8');

test('Moonwalker uses the proven FBNeo lane only for default Web launches', () => {
  const route = player.match(/if \((clientCoreLane === 'web' && systemId === 'arcade' && gameKey === 'mwalk' && !explicitCoreOverride && preferredCore === 'mame2003_plus')\) \{[\s\S]{0,180}preferredCore = 'fbneo';/);
  assert.ok(route, 'FBNeo selection must remain scoped to the exact Web title');
  const useFbNeo = new Function('clientCoreLane', 'systemId', 'gameKey', 'explicitCoreOverride', 'preferredCore', `return ${route[1]};`);
  assert.equal(useFbNeo('web', 'arcade', 'mwalk', '', 'mame2003_plus'), true);
  assert.equal(useFbNeo('web', 'arcade', '1941', '', 'mame2003_plus'), false);
  assert.equal(useFbNeo('desktop-windows', 'arcade', 'mwalk', '', 'mame2003_plus'), false);
  assert.equal(useFbNeo('web', 'arcade', 'mwalk', 'mame2003_plus', 'mame2003_plus'), false);
  assert.equal(useFbNeo('web', 'arcade', 'mwalk', '', 'fbneo'), false);
});
