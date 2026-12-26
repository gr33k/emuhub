const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');

const {
  RetroAchievementsGameHashError,
  RetroAchievementsGameHashResolver,
} = require('./retroachievements-game-hash');

function fixture(t, options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-hash-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, resolver: new RetroAchievementsGameHashResolver({ romRoot: root, ...options }) };
}

test('hashes an unheadered SNES ROM exactly like rcheevos', (t) => {
  const { root, resolver } = fixture(t);
  const content = Buffer.from('emuhub-snes-runtime-rom');
  fs.writeFileSync(path.join(root, 'game.sfc'), content);
  assert.equal(resolver.hashSnesFile('game.sfc'), crypto.createHash('md5').update(content).digest('hex'));
});

test('hashes a Genesis ROM as the whole file like rcheevos', (t) => {
  const { root, resolver } = fixture(t);
  const content = Buffer.from('emuhub-genesis-runtime-rom');
  fs.writeFileSync(path.join(root, 'game.md'), content);
  assert.equal(resolver.hashMegaDriveFile('game.md'), crypto.createHash('md5').update(content).digest('hex'));
  assert.throws(() => resolver.hashMegaDriveFile('../game.md'), RetroAchievementsGameHashError);
});

test('hashes NES cartridges exactly like pinned rcheevos', (t) => {
  const { root, resolver } = fixture(t);
  const payload = Buffer.from('emuhub-nes-runtime-rom');
  const inesHeader = Buffer.concat([Buffer.from([0x4e, 0x45, 0x53, 0x1a]), Buffer.alloc(12, 0x00)]);
  fs.writeFileSync(path.join(root, 'headered.nes'), Buffer.concat([inesHeader, payload]));
  fs.writeFileSync(path.join(root, 'headerless.nes'), payload);
  fs.writeFileSync(path.join(root, 'game.unif'), payload);
  const expected = crypto.createHash('md5').update(payload).digest('hex');

  assert.equal(resolver.hashNesFile('headered.nes'), expected);
  assert.equal(resolver.hashNesFile('headerless.nes'), expected);
  assert.equal(resolver.hashNesFile('game.unif'), expected);
  assert.throws(() => resolver.hashNesFile('disk.fds'), RetroAchievementsGameHashError);
  assert.throws(() => resolver.hashNesFile('../game.nes'), RetroAchievementsGameHashError);
});

test('hashes bounded system-specific whole-file carts like rcheevos', (t) => {
  const { root, resolver } = fixture(t);
  const content = Buffer.from('emuhub-master-system-runtime-rom');
  fs.writeFileSync(path.join(root, 'game.sms'), content);
  assert.equal(resolver.hashWholeFile('game.sms', {
    extensions: new Set(['.sms']),
    cachePrefix: 'sms',
    label: 'Master System',
  }), crypto.createHash('md5').update(content).digest('hex'));
  assert.throws(() => resolver.hashWholeFile('../game.sms', {
    extensions: new Set(['.sms']),
    cachePrefix: 'sms',
    label: 'Master System',
  }), RetroAchievementsGameHashError);
});

test('hashes GB, GBC, and GBA cartridges as bounded whole files', (t) => {
  const { root, resolver } = fixture(t);
  for (const [filename, label] of [['game.gb', 'Game Boy'], ['game.gbc', 'Game Boy Color'], ['game.gba', 'Game Boy Advance']]) {
    const content = Buffer.from(`emuhub-${filename}-runtime-rom`);
    fs.writeFileSync(path.join(root, filename), content);
    assert.equal(resolver.hashWholeFile(filename, {
      extensions: new Set([path.extname(filename)]),
      cachePrefix: filename,
      label,
    }), crypto.createHash('md5').update(content).digest('hex'));
  }
});

test('ignores a 512-byte copier header only at the rcheevos alignment', (t) => {
  const { root, resolver } = fixture(t);
  const content = Buffer.alloc(0x4000, 0x5a);
  fs.writeFileSync(path.join(root, 'headered.smc'), Buffer.concat([Buffer.alloc(512, 0xa5), content]));
  assert.equal(resolver.hashSnesFile('headered.smc'), crypto.createHash('md5').update(content).digest('hex'));

  const unaligned = Buffer.concat([Buffer.alloc(512, 0xa5), Buffer.alloc(123, 0x5a)]);
  fs.writeFileSync(path.join(root, 'unaligned.smc'), unaligned);
  assert.equal(resolver.hashSnesFile('unaligned.smc'), crypto.createHash('md5').update(unaligned).digest('hex'));
});

test('rejects traversal, symlinks, archives, empty files, and oversized files', (t) => {
  const { root, resolver } = fixture(t, { maxSnesRomBytes: 1024 });
  const outside = path.join(path.dirname(root), `${path.basename(root)}-outside.sfc`);
  fs.writeFileSync(outside, 'outside');
  t.after(() => fs.rmSync(outside, { force: true }));
  fs.symlinkSync(outside, path.join(root, 'linked.sfc'));
  fs.writeFileSync(path.join(root, 'archive.zip'), 'not a ROM');
  fs.writeFileSync(path.join(root, 'empty.sfc'), Buffer.alloc(0));
  fs.writeFileSync(path.join(root, 'large.sfc'), Buffer.alloc(1025));

  for (const sourceFile of ['../outside.sfc', 'linked.sfc', 'archive.zip', 'empty.sfc', 'large.sfc']) {
    assert.throws(() => resolver.hashSnesFile(sourceFile), RetroAchievementsGameHashError);
  }
});

test('invalidates a cached hash when the catalog ROM changes', (t) => {
  const { root, resolver } = fixture(t, { cacheLimit: 2 });
  const target = path.join(root, 'replace.sfc');
  fs.writeFileSync(target, Buffer.from('first-value'));
  const first = resolver.hashSnesFile('replace.sfc');
  fs.writeFileSync(target, Buffer.from('other-value'));
  const future = new Date(Date.now() + 2000);
  fs.utimesSync(target, future, future);
  const second = resolver.hashSnesFile('replace.sfc');
  assert.notEqual(second, first);
  assert.equal(second, crypto.createHash('md5').update('other-value').digest('hex'));
});
