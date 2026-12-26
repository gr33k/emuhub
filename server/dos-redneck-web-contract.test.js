'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

test('Redneck Rampage uses a title-local compact Mode1 web CD', () => {
  assert.match(serverSource, /function isRedneckRampage1997DosKey/);
  assert.match(serverSource, /function patchRedneckRampageDosboxBat/);
  assert.match(serverSource, /REDNECK-DATA\.iso/);
  assert.match(serverSource, /stageRedneckRampageDataIsoCached/);
  assert.match(serverSource, /\/api\/dos-derived-iso\/:gameKey\/redneck-data\.iso/);
  assert.match(serverSource, /isRedneckRampage1997DosKey\(gameKey\) && matchesDosBootMediaSelection/);
  assert.match(
    serverSource,
    /isCrimeWave1990DosKey\(key\)[\s\S]*?isRedneckRampage1997DosKey\(key\)\)[\s\S]*?return 'pure_upstream_test'/,
  );
});

test('the compact CD path does not widen other DOS image families', () => {
  const helperStart = serverSource.indexOf('function stageRedneckRampageDataIsoCached');
  const helperEnd = serverSource.indexOf('function getDosConfigDefaults', helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart);
  const helper = serverSource.slice(helperStart, helperEnd);
  assert.match(helper, /if \(!isRedneckRampage1997DosKey\(gameKey\)\)/);
  assert.match(helper, /redneck\\\.cue/);
  assert.match(helper, /redneck\\\.img/);
});
