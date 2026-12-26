const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {
  resolveRemoteScummVMPlatform,
} = require('./scummvm-platform-labels');

const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

test('remote game summaries resolve platform metadata for iOS badges', () => {
  assert.match(
    serverSource,
    /function buildRemoteGameSummary[\s\S]*?platform:\s*resolveRemoteScummVMPlatform\(systemId, gameKey, game\),/,
  );
});

test('display-only fallbacks cover every untagged authoritative ScummVM archive', () => {
  const expected = new Map([
    ['European Space Simulator Mega', 'pc'],
    ["Fun Seeker's Guide", 'pc'],
    ['Galactic Empire', 'pc'],
    ['Legend of Djel', 'pc'],
    ['Loom (CD TG16)', 'pce'],
    ['Maniac Mansion (NES)', 'nes'],
    ['Oliver & Company', 'pc'],
  ]);
  for (const [gameKey, platform] of expected) {
    assert.equal(resolveRemoteScummVMPlatform('scummvm', gameKey, {}), platform);
  }
  assert.equal(resolveRemoteScummVMPlatform('scummvm', 'Configured', { platform: 'amiga' }), 'amiga');
  assert.equal(resolveRemoteScummVMPlatform('nes', 'Maniac Mansion (NES)', {}), '');
});

test('remote system library routes every catalog entry through the shared summary', () => {
  assert.match(
    serverSource,
    /server\.get\('\/api\/remote\/library\/systems\/:systemId'[\s\S]*?Object\.entries\(items\)\.map\(\(\[gameKey, game\]\) => \([\s\S]*?buildRemoteGameSummary\(systemId, gameKey, game, defaults\)/,
  );
});
