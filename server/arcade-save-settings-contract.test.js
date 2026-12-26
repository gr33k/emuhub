'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('Arcade score retention is normalized server-side and exposed as a compact admin setting', () => {
  const server = read('server/server.js');
  const settings = read('src/pages/admin/AdminSettings.tsx');

  assert.match(server, /next\.arcadeSaves\s*=\s*\{\s*enabled:/);
  assert.match(server, /incoming\.arcadeSaves\s*=\s*\{\s*enabled:/);
  assert.match(server, /normalized\.arcadeSaves\?\.enabled === false/);
  assert.match(settings, /label="Retain Arcade Scores"/);
  assert.match(settings, /label="Reset Arcade Scores"/);
  assert.match(settings, /\/api\/admin\/saves\/arcade/);
  assert.match(settings, /<AlertDialog/);
});

test('Arcade factory reset invalidates stale sessions before they can restore deleted scores', () => {
  const saveSync = read('server/save-sync.js');
  const client = read('public/emuhub-save-sync.js');

  assert.match(saveSync, /deleteSystemData\(systemId\)/);
  assert.match(saveSync, /invalidateSystemSessions\(system, \{ code: 'SAVE_SYNC_RESET' \}\)/);
  assert.match(saveSync, /Stored Arcade scores were reset\. Relaunch the game/);
  assert.match(client, /response\.status === 410/);
  assert.match(client, /payload\.code === 'SAVE_SYNC_RESET'/);
});
