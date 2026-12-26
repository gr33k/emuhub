'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const {
  SCUMMVM_VKEYBD_ARCHIVE_ENTRY,
  stageMinimalScummVMPlayerAssets,
} = require('./scummvm-system-assets');

test('minimal ScummVM player manifest stages only the virtual-keyboard support archive', () => {
  const entries = new Map([['scummvm.ini', Buffer.from('[scummvm]')]]);
  const keyboardAsset = Buffer.from('vkeybd-test-payload');
  const reads = [];

  const staged = stageMinimalScummVMPlayerAssets(entries, {
    systemZipPath: '/data/scummvm/bios/scummvm.zip',
    fileExists: () => true,
    readArchiveEntry: (archivePath, entryName) => {
      reads.push({ archivePath, entryName });
      return keyboardAsset;
    },
  });

  assert.equal(staged, true);
  assert.deepEqual(reads, [{
    archivePath: '/data/scummvm/bios/scummvm.zip',
    entryName: SCUMMVM_VKEYBD_ARCHIVE_ENTRY,
  }]);
  assert.deepEqual([...entries.keys()], ['scummvm.ini', SCUMMVM_VKEYBD_ARCHIVE_ENTRY]);
  assert.equal(entries.get(SCUMMVM_VKEYBD_ARCHIVE_ENTRY), keyboardAsset);
});

test('missing or unreadable support archive leaves the minimal manifest usable', () => {
  const missingEntries = new Map([['scummvm.ini', Buffer.from('[scummvm]')]]);
  assert.equal(stageMinimalScummVMPlayerAssets(missingEntries, {
    systemZipPath: '/missing/scummvm.zip',
    fileExists: () => false,
    readArchiveEntry: () => Buffer.from('unused'),
  }), false);
  assert.deepEqual([...missingEntries.keys()], ['scummvm.ini']);

  const warnings = [];
  const unreadableEntries = new Map([['scummvm.ini', Buffer.from('[scummvm]')]]);
  assert.equal(stageMinimalScummVMPlayerAssets(unreadableEntries, {
    systemZipPath: '/data/scummvm/bios/scummvm.zip',
    fileExists: () => true,
    readArchiveEntry: () => { throw new Error('bad archive'); },
    logWarning: (message) => warnings.push(message),
  }), false);
  assert.deepEqual([...unreadableEntries.keys()], ['scummvm.ini']);
  assert.match(warnings[0], /virtual-keyboard asset: bad archive/);
});
