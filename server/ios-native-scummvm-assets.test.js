'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  resolveIOSNativeScummVMAssets,
  WINTERMUTE_ENTRY,
  MISSING_WINTERMUTE_SHADERS,
} = require('./ios-native-scummvm-assets');

test('verified Wintermute games stage their shared engine assets for iOS', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ios-scummvm-'));
  try {
    const systemZipPath = path.join(root, 'scummvm.zip');
    const cacheRoot = path.join(root, 'cache');
    fs.writeFileSync(systemZipPath, 'source');
    const archive = Buffer.from('504b030400010203', 'hex');
    const readArchiveEntry = (_source, entry) => {
      return entry === WINTERMUTE_ENTRY ? archive : Buffer.from('shader');
    };
    const listArchiveEntries = () => [
      WINTERMUTE_ENTRY,
      'scummvm/extra/shaders/wme_sprite.vertex',
      'scummvm/extra/shaders/wme_sprite.fragment',
    ];

    assert.deepEqual(resolveIOSNativeScummVMAssets({
      gameId: 'monkey', systemZipPath, cacheRoot, listArchiveEntries, readArchiveEntry,
    }), []);
    const entries = resolveIOSNativeScummVMAssets({
      gameId: 'twc', systemZipPath, cacheRoot, listArchiveEntries, readArchiveEntry,
    });
    assert.equal(entries.length, 3 + MISSING_WINTERMUTE_SHADERS.length);
    assert.equal(entries[0].targetPath, WINTERMUTE_ENTRY);
    assert.deepEqual(fs.readFileSync(entries[0].sourcePath), archive);
    for (const name of MISSING_WINTERMUTE_SHADERS) {
      const entry = entries.find((item) => item.targetPath.endsWith(`/${name}`));
      assert.ok(entry, `${name} must be staged`);
      assert.ok(fs.readFileSync(entry.sourcePath).length > 0);
    }
    assert.deepEqual(resolveIOSNativeScummVMAssets({
      gameId: 'twc', systemZipPath, cacheRoot, listArchiveEntries, readArchiveEntry,
    }), entries);
    assert.deepEqual(resolveIOSNativeScummVMAssets({
      gameId: 'Chivalry', systemZipPath, cacheRoot, listArchiveEntries, readArchiveEntry,
    }), entries);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('does not duplicate shaders already present in the system archive', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ios-scummvm-'));
  try {
    const systemZipPath = path.join(root, 'scummvm.zip');
    fs.writeFileSync(systemZipPath, 'source');
    const entries = resolveIOSNativeScummVMAssets({
      gameId: 'twc', systemZipPath, cacheRoot: path.join(root, 'cache'),
      listArchiveEntries: () => [
        WINTERMUTE_ENTRY,
        'scummvm/extra/shaders/wme_sprite.vertex',
        ...MISSING_WINTERMUTE_SHADERS.map((name) => `scummvm/extra/shaders/${name}`),
      ],
      readArchiveEntry: (_source, entry) => entry === WINTERMUTE_ENTRY
        ? Buffer.from('504b030400010203', 'hex') : Buffer.from('archive shader'),
    });
    assert.equal(entries.length, 2 + MISSING_WINTERMUTE_SHADERS.length);
    const brightness = entries.find((entry) => entry.targetPath.endsWith('/wme_brightness_oknytt.vertex'));
    assert.equal(fs.readFileSync(brightness.sourcePath).toString(), 'archive shader');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('rejects invalid Wintermute asset bytes before staging', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ios-scummvm-'));
  try {
    const systemZipPath = path.join(root, 'scummvm.zip');
    fs.writeFileSync(systemZipPath, 'source');
    assert.throws(() => resolveIOSNativeScummVMAssets({
      gameId: 'twc',
      systemZipPath,
      cacheRoot: path.join(root, 'cache'),
      listArchiveEntries: () => ['scummvm/extra/shaders/wme_sprite.vertex'],
      readArchiveEntry: () => Buffer.from('bad'),
    }), /invalid/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
