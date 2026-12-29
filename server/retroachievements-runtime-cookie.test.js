const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

test('scopes the direct-launch achievement credential to the secure runtime route', () => {
  assert.match(source, /const RETROACHIEVEMENTS_RUNTIME_COOKIE = 'emuhub_ra_launch';/);
  assert.match(source, /res\.cookie\(RETROACHIEVEMENTS_RUNTIME_COOKIE,[\s\S]*?httpOnly: true,[\s\S]*?sameSite: 'strict',[\s\S]*?secure: true,[\s\S]*?path: '\/api\/ra'/);
  assert.match(source, /Math\.min\(8 \* 60 \* 60 \* 1000, expiresAt - Date\.now\(\)\)/);
});

test('accepts only an active signed launch cookie and resolves its account owner', () => {
  assert.match(source, /function authenticateRetroAchievementsRuntimeRequest\(req\)[\s\S]*?authenticateRemoteRequest\(req, \{ allowFrontendCookie: true \}\)/);
  const runtime = source.match(/function authenticateRetroAchievementsRuntimeRequest\(req\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(runtime, /verifyRemoteLaunchForRequest\(req, launchToken, ''\)/);
  const verifier = source.match(/function verifyRemoteLaunchForRequest\([^)]*\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(verifier, /verifyRemoteLaunchToken\(CONFIG_DIR, token, sessionId, getRemoteAccessSettings\(\)\)/);
  assert.match(verifier, /return isPairedSessionAllowed\(req, session,[\s\S]*?\? verified : null;/);
  assert.match(source, /if \(!verified \|\| !userId \|\| !user\) return null;/);
  assert.match(source, /authSource: 'ra-launch-cookie'/);
});

test('issues the runtime cookie only after a launch token has been verified', () => {
  assert.match(source, /req\.retroAchievementsLaunch = verified\.session;[\s\S]*?req\.retroAchievementsLaunchToken = launchToken;/);
  assert.match(source, /if \(req\.retroAchievementsLaunchToken && req\.retroAchievementsLaunch\) \{[\s\S]*?setRetroAchievementsRuntimeCookie/);
  assert.match(source, /server\.post\([\s\S]*?'\/api\/ra\/dorequest\.php',[\s\S]*?authenticateRetroAchievementsRuntimeRequest\(req\)/);
});
