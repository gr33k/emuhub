'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scan3DSGameEntries, saved3DSGames } = require('./3ds-scanner');

test('3DS preparation before first scan is empty, not a server error', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-3ds-list-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, '3ds.json');
  assert.deepEqual(saved3DSGames(file), []);
  fs.writeFileSync(file, '{');
  assert.throws(() => saved3DSGames(file), SyntaxError);
  fs.writeFileSync(file, JSON.stringify({ items: { demo: { title: 'Demo', source_file: 'demo/game.3ds' } } }));
  assert.deepEqual(saved3DSGames(file), [{ gameKey: 'demo', title: 'Demo', sourceFile: 'demo/game.3ds' }]);
});

test('3DS scan finds one-folder games, prefers a root duplicate, and ignores managed or unrelated files', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-3ds-scan-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'Harvest Moon.3ds'), 'root');
  fs.mkdirSync(path.join(root, 'Harvest Moon'));
  fs.writeFileSync(path.join(root, 'Harvest Moon', 'Harvest Moon.3ds'), 'nested');
  fs.mkdirSync(path.join(root, 'Pokemon_X'));
  fs.writeFileSync(path.join(root, 'Pokemon_X', 'ctr-ekja.3ds'), 'game');
  fs.writeFileSync(path.join(root, 'Pokemon_X', 'readme.txt'), 'ignore');
  fs.mkdirSync(path.join(root, '.managed'));
  fs.writeFileSync(path.join(root, '.managed', 'duplicate.cci'), 'ignore');
  fs.mkdirSync(path.join(root, 'Homebrew'), { recursive: true });
  fs.writeFileSync(path.join(root, 'Homebrew', 'Example.3dsx'), '3DSX');
  fs.writeFileSync(path.join(root, 'Program.elf'), 'ELF');
  fs.mkdirSync(path.join(root, 'SecondHomebrew'));
  fs.writeFileSync(path.join(root, 'SecondHomebrew', 'Example.axf'), 'AXF');
  const result = scan3DSGameEntries(root);
  assert.equal(result.entries.length, 5);
  assert.equal(result.entries.find(entry => entry.key === 'Harvest Moon').source_file, 'Harvest Moon.3ds');
  assert.equal(result.entries.find(entry => entry.key === 'Pokemon_X').source_file, path.join('Pokemon_X', 'ctr-ekja.3ds'));
  assert.equal(result.entries.find(entry => entry.key === 'Homebrew').source_file, path.join('Homebrew', 'Example.3dsx'));
  assert.equal(result.entries.find(entry => entry.key === 'Program').source_file, 'Program.elf');
  assert.equal(result.entries.find(entry => entry.key === 'SecondHomebrew').source_file, path.join('SecondHomebrew', 'Example.axf'));
});
