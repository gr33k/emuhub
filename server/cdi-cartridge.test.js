'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { cartridge, packPlayer, withCartridge } = require('./cdi-cartridge');

test('MPEG Web runtime requires the release digest and preserves custom cores', () => {
  const { canUseRuntime, runtime, runtimeHash } = require('./cdi-cartridge');
  assert.equal(canUseRuntime('.', () => null), false);
  assert.equal(canUseRuntime('.', file => file === runtime ? runtimeHash : null), true);
  for (const local of ['custom', false]) {
    assert.equal(canUseRuntime('.', file => file === runtime ? runtimeHash : local), false);
  }
  assert.equal(canUseRuntime('.', () => { throw new Error('unreadable'); }), false);
});

test('only known MPEG editions on SAME use the separate report and data', () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/cdi-player.html'), 'utf8');
  const select = new Function('game', 'launchCore', 'systemId', 'window',
    source.slice(source.indexOf('const sameMpeg ='), source.indexOf('const bioFiles =', source.indexOf('const sameMpeg =')))
    + 'return window.EJS_paths');
  const game = { cdi_mpeg_region: 'pal', cdi_mpeg_web: true };
  const paths = select(game, 'same_cdi', 'cdi', {});
  assert.equal(paths['same_cdi.json'], '/emulatorjs/cores/same_cdi-mpeg/same_cdi.json');
  assert.equal(paths['same_cdi-wasm.data'], paths['same_cdi-legacy-wasm.data']);
  assert.equal(select(game, 'other', 'cdi', {}), undefined);
  assert.equal(select({}, 'same_cdi', 'cdi', {}), undefined);
  assert.equal(select({ cdi_mpeg_region: 'pal' }, 'same_cdi', 'cdi', {}), undefined);
  assert.equal(select(game, 'same_cdi', 'nes', {}), undefined);
});

test('SAME flushes before close and lets a pending IndexedDB write finish', () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/cdi-player.html'), 'utf8');
  const helper = source.slice(source.indexOf('const cdiSaveMounts'), source.indexOf('const cdiStartupRecoveryAttempts'));
  const calls = [];
  const mount = {};
  const window = {
    addEventListener() {}, removeEventListener() {},
    setInterval(fn) { this.periodic = fn; return 1; },
    clearInterval() { this.periodic = null; },
    setTimeout(fn) { this.finish = fn; },
  };
  const install = require('node:vm').runInNewContext(helper + '\ninstallCdiSaveFlush', { window, document: window });
  const FS = { lookupPath: () => ({ node: { mount } }), unmount: path => calls.push(path) };
  const original = FS.unmount;
  const Module = {};
  const player = window.EJS_emulator = { getCore: () => 'same_cdi', started: true, gameManager: { FS, Module } };
  install(player);
  assert.equal(FS.unmount, original, 'old cores stay unchanged');
  Module._eh_nvram = () => { calls.push('flush'); mount.idbPersistState = 'in flight'; };
  install({ ...player, getCore: () => 'other' });
  assert.equal(FS.unmount, original);
  install(player);
  install(player);
  FS.unmount('/other');
  window.periodic();
  FS.unmount('/data/saves');
  assert.equal(window.periodic, null);
  assert.deepEqual(calls, ['/other', 'flush', 'flush']);
  mount.idbPersistState = null;
  window.finish();
  assert.deepEqual(calls, ['/other', 'flush', 'flush', '/data/saves']);
});

test('native hints are exact editions, never a core override or a mutable config change', () => {
  const items = {
    game: { type: 'game', source_file: '7th Guest, The (Europe) (Disc 1) (The Game).7z', preferred_core: 'same_cdi' },
    other: { type: 'game', source_file: "Dragon's Lair (USA).chd" },
    cd: { type: 'game', source_file: '7th Guest, The (Europe) (Disc 2).chd', cdi_mpeg_region: 'pal' },
  };
  const { game, other, cd } = require('./cdi-cartridge').catalog(items);
  assert.equal(game.cdi_mpeg_region, 'pal');
  assert.equal(game.preferred_core, 'same_cdi');
  assert.equal(other.cdi_mpeg_region, 'ntsc');
  assert.equal(other.preferred_core, undefined);
  assert.equal(cd.cdi_mpeg_region, undefined);
  assert.equal(items.game.cdi_mpeg_region, undefined);
});

function fixture(t, names) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'eh-cdi-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  for (const name of names) {
    const file = path.join(cwd, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from('fixture'));
  }
  execFileSync('zip', ['-q', 'player.zip', ...names], { cwd });
  return path.join(cwd, 'player.zip');
}

test('adds exactly one cartridge to a disposable copy', async t => {
  const zip = fixture(t, ['cdi220b.rom', 'cdi200.rom']);
  const before = fs.readFileSync(zip);
  const entries = await packPlayer(zip, Buffer.from('cartridge'), rows => rows);
  assert.deepEqual(entries.map(row => row.name), ['cdi220b.rom', 'cdi200.rom', 'vmpega.rom']);
  assert.deepEqual(entries.map(row => row.data.toString()), ['fixture', 'fixture', 'cartridge']);
  assert.deepEqual(before, fs.readFileSync(zip));
});

test('no cartridge or invalid cartridge preserves the player', async t => {
  const zip = fixture(t, ['cdi200.rom']);
  const rom = path.join(path.dirname(zip), cartridge.filename);
  for (const bytes of [null, Buffer.alloc(1), Buffer.alloc(cartridge.size)]) {
    if (bytes) fs.writeFileSync(rom, bytes);
    assert.equal(await withCartridge(zip, rom, () => 'unexpected'), null);
  }
});

for (const extra of ['VMPEGA.ROM', 'sub/other.rom', 'extra*.rom']) {
  test('does not repack a custom or ambiguous set containing ' + extra, async t => {
    const zip = fixture(t, ['cdi200.rom', extra]);
    assert.equal(await packPlayer(zip, Buffer.alloc(1), () => 'unexpected'), null);
  });
}
