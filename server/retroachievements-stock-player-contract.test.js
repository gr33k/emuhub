'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.join(__dirname, '..');
const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const playerSource = fs.readFileSync(path.join(repoRoot, 'public', 'emulator-player.html'), 'utf8');
const canarySource = fs.readFileSync(path.join(repoRoot, 'public', 'retroachievements-canary.js'), 'utf8');

function sourceBlock(source, startNeedle, endNeedle) {
  const start = source.indexOf(startNeedle);
  const end = source.indexOf(endNeedle, start);
  assert.notEqual(start, -1, `${startNeedle} is present`);
  assert.notEqual(end, -1, `${endNeedle} follows ${startNeedle}`);
  return source.slice(start, end);
}

test('stock achievement events use an authenticated same-origin bounded cursor endpoint', () => {
  const route = sourceBlock(
    serverSource,
    "server.post(\n    '/api/ra/events'",
    "server.post(\n    '/api/ra/dorequest.php'",
  );
  assert.match(route, /authenticateRetroAchievementsRuntimeRequest\(req\)/);
  assert.match(route, /isSecureRequest\(req\)/);
  assert.match(route, /express\.json\(\{ limit: '4kb', strict: true \}\)/);
  assert.match(route, /retroAchievementsBroker\.getRuntimeEvents/);
  assert.match(route, /nextSequence: result\.cursor/);
  assert.match(route, /'Cache-Control': 'private, no-store'/);

  assert.match(canarySource, /const EVENT_ENDPOINT = '\/api\/ra\/events'/);
  assert.match(canarySource, /credentials: 'same-origin'/);
  assert.match(canarySource, /afterSequence: eventSequence/);
  assert.match(canarySource, /events\.slice\(0, 64\)/);
});

test('stock lanes preserve the configured thread request while PSP fails closed without threads', () => {
  assert.match(
    playerSource,
    /'arcade', 'n64', 'nds', 'psx', 'psp', 'segaSaturn', 'dreamcast'/,
  );
  assert.match(playerSource, /requestedThreaded: requestedThreadedSystem === true/);
  assert.match(playerSource, /retroAchievementsThreadMode === 'required'/);
  assert.match(playerSource, /retroAchievementsThreadMode === 'preserve'/);
  assert.match(canarySource, /lane\.threadMode === 'required' && requestedThreaded !== true/);
  assert.match(canarySource, /return disabledSession\('threads-required'\)/);
});

test('Arcade earning selects FBNeo only through exact runtime-verified DAT evidence', () => {
  assert.match(serverSource, /getArcadeRetroAchievementsCompatibilityProfile\(game\.game\)/);
  assert.match(serverSource, /RA_ARCADE_SET_UNQUALIFIED/);
  assert.match(serverSource, /profile\.achievement_route !== true/);
  assert.match(serverSource, /profile\.compatibility_match !== 'exact_named_crc'/);
  assert.match(serverSource, /String\(profile\.preferred_core \|\| ''\)\.toLowerCase\(\) !== 'fbneo'/);
});

