'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { parseVitaParamSfo, scanNativeDesktopEntries, scanPreparedVitaEntries } = require('./native-desktop-scanner');

test('Vita metadata parser accepts bounded title IDs and rejects malformed tables', () => {
  const sfo = Buffer.alloc(112);
  sfo.writeUInt32LE(0x46535000, 0);
  sfo.writeUInt32LE(36, 8);
  sfo.writeUInt32LE(64, 12);
  sfo.writeUInt32LE(1, 16);
  sfo.writeUInt32LE(10, 24);
  sfo.write('TITLE_ID\0', 36);
  sfo.write('PCSB00405\0', 64);
  assert.deepEqual(parseVitaParamSfo(sfo), { titleId: 'PCSB00405', title: '' });
  sfo.writeUInt32LE(65536, 24);
  assert.equal(parseVitaParamSfo(sfo), null);
});

test('Wii U scanner reads title subfolders but not DLC or nested tools', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-wiiu-'));
  try {
    fs.mkdirSync(path.join(root, 'Monkey Pirates (USA)'));
    fs.writeFileSync(path.join(root, 'Monkey Pirates (USA)', 'Monkey Pirates (USA).wua'), 'game');
    fs.mkdirSync(path.join(root, 'Monkey Pirates (USA) (DLC) (v16)'));
    fs.writeFileSync(path.join(root, 'Monkey Pirates (USA) (DLC) (v16)', 'DLC.wua'), 'dlc');
    fs.mkdirSync(path.join(root, 'tools'));
    fs.writeFileSync(path.join(root, 'tools', 'not-a-game.zip'), 'tool');
    const scan = scanNativeDesktopEntries(root, 'wiiu');
    assert.equal(scan.truncated, false);
    assert.deepEqual(scan.entries.map((entry) => entry.source_file),
      ['Monkey Pirates (USA)/Monkey Pirates (USA).wua']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Vita scanner rejects malformed packages and ignores nested tools', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-vita-'));
  try {
    fs.writeFileSync(path.join(root, 'AnotherWorld.VPK'), 'game');
    fs.mkdirSync(path.join(root, 'tools'));
    fs.writeFileSync(path.join(root, 'tools', 'MaiDumpTool.vpk'), 'tool');
    const scan = scanNativeDesktopEntries(root, 'vita');
    assert.deepEqual(scan.entries, []);
    assert.equal(scan.warnings.length, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});


test('prepared Vita scanner selects only canonical non-Vitamin ZIPs and exact IDs', () => {
  const { execFileSync } = require('node:child_process');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-vita-prepared-'));
  try {
    const ready = path.join(root, 'Vita3K-Ready');
    fs.mkdirSync(ready);
    fs.mkdirSync(path.join(root, 'raw'));
    const sfo = Buffer.alloc(112);
    sfo.writeUInt32LE(0x46535000, 0);
    sfo.writeUInt32LE(36, 8);
    sfo.writeUInt32LE(64, 12);
    sfo.writeUInt32LE(1, 16);
    sfo.writeUInt32LE(10, 24);
    sfo.write('TITLE_ID\0', 36);
    sfo.write('PCSB00405\0', 64);
    const game = path.join(root, 'game');
    fs.mkdirSync(path.join(game, 'sce_sys', 'package'), { recursive: true });
    fs.writeFileSync(path.join(game, 'eboot.bin'), 'fixture');
    fs.writeFileSync(path.join(game, 'sce_sys', 'param.sfo'), sfo);
    fs.writeFileSync(path.join(game, 'sce_sys', 'package', 'work.bin'), 'fixture');
    execFileSync('zip', ['-q', '-r', path.join(ready, 'PCSB00405.zip'), 'eboot.bin', 'sce_sys'], { cwd: game });
    fs.copyFileSync(path.join(ready, 'PCSB00405.zip'), path.join(ready, 'PCSB99999.zip'));
    execFileSync('zip', ['-q', '-r', path.join(root, 'raw', 'source.zip'), 'game'], { cwd: root });
    fs.writeFileSync(path.join(ready, 'PCSB12345.zip'), 'not zip');
    const scan = scanPreparedVitaEntries(root);
    const combined = scanNativeDesktopEntries(root, 'vita');
    assert.deepEqual(combined.entries.map(({ key }) => key), ['vita:PCSB00405']);
    assert.equal(scan.truncated, false);
    assert.deepEqual(scan.entries.map(({ key, source_file, vita_package_format }) =>
      [key, source_file, vita_package_format]),
      [['vita:PCSB00405', 'Vita3K-Ready/PCSB00405.zip', 'prepared-nonvitamin-zip']]);
    assert.equal(scan.warnings.length, 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
