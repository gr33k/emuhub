'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');
const serverSource = read('server/server.js');
const systemsSource = read('src/config/systems.ts');
const playerSource = read('public/3do-player.html');
const auditSource = read('scripts/core-audit-smoke.mjs');

const expectedBios = [
  ['panafz1.bin', 'f47264dd47fe30f73ab3c010015c155b'],
  ['panafz10.bin', '51f2f43ae2f3508a14d9f56597e2d3ce'],
  ['goldstar.bin', '8639fd5e549bd6238cfee79e3e749114'],
  ['sanyotry.bin', '35fa1a1ebaaeea286dc5cd15487c13ea'],
];

test('3DO exposes the proven default and three verified optional BIOS choices', () => {
  for (const [filename, md5] of expectedBios) {
    const escapedFilename = filename.replace('.', '\\.');
    assert.match(serverSource, new RegExp(`filename: '${escapedFilename}'[^\\n]+md5: '${md5}'`));
    assert.match(systemsSource, new RegExp(`filename: '${escapedFilename}'[^\\n]+md5: '${md5}'`));
  }

  assert.match(serverSource, /'3do': \[\s*\{ filename: 'panafz1\.bin'[^\n]+required: true \}/);
  assert.match(systemsSource, /'3do': \{[\s\S]{0,500}biosFiles: \[\s*\{ filename: 'panafz1\.bin'[^\n]+required: true \}/);
});

test('the dedicated 3DO player maps preferred firmware to Opera without changing optical mounting', () => {
  assert.match(playerSource, /systemId === '3do' && biosFile[\s\S]{0,220}opera_bios: biosFile/);
  assert.match(playerSource, /else if \(systemId === '3do'\) \{[\s\S]{0,420}mountExternalBundle\(mountedSystemBundleUrl, '\/'\)/);
  assert.match(playerSource, /const queryOverrides = \{\};[\s\S]{0,220}key\.startsWith\('opt\.'\)/);
  assert.match(auditSource, /preferred3doBios: window\.EJS_defaultOptions\?\.opera_bios \|\| ''/);
});
