const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

test('frontend session persistence keeps credentials HttpOnly and exposes only a presence hint', () => {
  assert.match(serverSource, /const FRONTEND_SESSION_HINT_COOKIE = 'emuhub_session';/);
  assert.match(serverSource, /res\.cookie\(FRONTEND_SESSION_HINT_COOKIE, '1', \{[\s\S]*?httpOnly: true,[\s\S]*?path: '\/',[\s\S]*?maxAge: refreshMaxAge,/);
  assert.match(serverSource, /res\.clearCookie\(FRONTEND_SESSION_HINT_COOKIE, \{ httpOnly: true, sameSite: 'strict', secure, path: '\/' \}\);/);
});

test('web and management logins retain a non-credential endpoint identity cookie', () => {
  assert.match(serverSource, /const FRONTEND_DEVICE_COOKIE = 'emuhub_device';/);
  assert.match(serverSource, /const ADMIN_DEVICE_COOKIE = 'emuhub_admin_device';/);
  assert.match(serverSource, /res\.cookie\(FRONTEND_DEVICE_COOKIE, String\(deviceId \|\| ''\), \{[\s\S]*?httpOnly: true,[\s\S]*?path: '\/api\/remote\/auth',[\s\S]*?maxAge: DEVICE_COOKIE_MAX_AGE_MS,/);
  assert.match(serverSource, /res\.cookie\(ADMIN_DEVICE_COOKIE, String\(deviceId \|\| ''\), \{[\s\S]*?httpOnly: true,[\s\S]*?path: '\/api\/admin\/accounts',[\s\S]*?maxAge: DEVICE_COOKIE_MAX_AGE_MS,/);
  assert.match(serverSource, /getRequestCookie\(req, FRONTEND_DEVICE_COOKIE\)/);
  assert.match(serverSource, /getRequestCookie\(req, ADMIN_DEVICE_COOKIE\)/);
  assert.match(serverSource, /replaceExistingForDevice: true/);
  assert.match(serverSource, /auth\.authSource === 'cookie'[\s\S]*?setFrontendDeviceCookie\(req, res, auth\.device\.id\)/);
  assert.match(serverSource, /setManagementDeviceCookie\(req, res, auth\.device\.id\)/);
});

test('me endpoint distinguishes an expired signed-in session from a true guest', () => {
  assert.match(serverSource, /getRequestCookie\(req, FRONTEND_SESSION_HINT_COOKIE\)/);
  assert.match(serverSource, /if \(!hasSessionHint\) \{[\s\S]*?authenticated: false,[\s\S]*?return buildRemoteAuthError\(res, 401, 'Remote access token required'\);/);
  assert.match(serverSource, /if \(auth\.authSource === 'cookie'\) \{[\s\S]*?setFrontendSessionHintCookie\(req, res\);[\s\S]*?\}/);
});
