'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const playerShells = [
  'emulator-player.html',
  'dreamcast-player.html',
  'dreamcast-player-jitdiag.html',
  'segacd-player.html',
  '3do-player.html',
  'cdi-player.html',
  'pcecd-player.html',
  'pcfx-player.html',
  'quake-player.html',
];

test('every player message handler rejects a foreign origin before reading its payload', () => {
  for (const shell of playerShells) {
    const source = fs.readFileSync(path.join(root, 'public', shell), 'utf8');
    const handlers = [...source.matchAll(/window\.addEventListener\(['"]message['"],\s*\(event\)\s*=>\s*\{\s*([^\n]+)/g)];
    assert.ok(handlers.length > 0, `${shell} has message handlers`);
    for (const [, firstStatement] of handlers) {
      assert.match(firstStatement, /^if \(event\.origin !== window\.location\.origin\) return;/, shell);
    }
  }
});

test('host-to-player messages target the current origin rather than every origin', () => {
  for (const sourcePath of ['src/pages/EmulatorPlayer.tsx', 'public/EmulatorPlayer.tsx']) {
    const source = fs.readFileSync(path.join(root, sourcePath), 'utf8');
    assert.doesNotMatch(source, /postMessage\([\s\S]*?\},\s*['"]\*['"]\)/, sourcePath);
  }
});
