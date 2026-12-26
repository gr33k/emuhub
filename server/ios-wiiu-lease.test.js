'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { inspectIOSWiiUWUA, isIOSWiiULeaseRequest } = require('./ios-wiiu-lease');

function fixture(callback) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-wiiu-lease-'));
  const romsDir = path.join(root, 'roms');
  const systemRoot = path.join(romsDir, 'wiiu');
  fs.mkdirSync(systemRoot, { recursive: true });
  const filePath = path.join(systemRoot, 'Test.wua');
  const body = Buffer.alloc(80);
  const footer = Buffer.alloc(144);
  footer.writeBigUInt64BE(0n, 0);
  footer.writeBigUInt64BE(16n, 8);
  footer.writeBigUInt64BE(16n, 16);
  footer.writeBigUInt64BE(40n, 24);
  footer.writeBigUInt64BE(56n, 32);
  footer.writeBigUInt64BE(4n, 40);
  footer.writeBigUInt64BE(60n, 48);
  footer.writeBigUInt64BE(16n, 56);
  footer.writeBigUInt64BE(76n, 64);
  footer.writeBigUInt64BE(76n, 80);
  footer.writeBigUInt64BE(224n, 128);
  footer.writeUInt32BE(0x61bf3a01, 136);
  footer.writeUInt32BE(0x169f52d6, 140);
  fs.writeFileSync(filePath, Buffer.concat([body, footer]));
  const source = () => ({ sourceFile: 'Test.wua', sourcePath: filePath, stat: fs.statSync(filePath) });
  try {
    callback({ root, romsDir, filePath, source });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('Wii U lease requires both server gate and explicit versioned request', () => {
  const valid = { systemId: 'wiiu', header: 'wua-v1', distributionHeader: 'sideload', distribution: 'sideload', enabled: true };
  assert.equal(isIOSWiiULeaseRequest(valid), true);
  for (const args of [
    { enabled: false },
    { header: '' },
    { header: 'wua-v2' },
    { systemId: 'ps2' },
    { distributionHeader: 'app-store' },
    { distribution: 'app-store' },
  ]) assert.equal(isIOSWiiULeaseRequest({ ...valid, ...args }), false);
});

test('accepts a bounded ZArchive WUA footer without relying on first bytes', () => {
  fixture(({ romsDir, source }) => {
    assert.equal(inspectIOSWiiUWUA({ source: source(), romsDir }), null);
  });
});

test('rejects renamed or malformed archives without changing them', () => {
  fixture(({ romsDir, filePath, source }) => {
    const before = fs.readFileSync(filePath);
    const invalid = () => assert.throws(
      () => inspectIOSWiiUWUA({ source: source(), romsDir }),
      { code: 'IOS_NATIVE_WIIU_WUA_INVALID', status: 409 },
    );
    const fd = fs.openSync(filePath, 'r+');
    try { fs.writeSync(fd, Buffer.from('BAD!'), 0, 4, before.length - 4); }
    finally { fs.closeSync(fd); }
    invalid();
    fs.writeFileSync(filePath, before);
    assert.throws(
      () => inspectIOSWiiUWUA({ source: { ...source(), sourceFile: 'Test.zip' }, romsDir }),
      { code: 'IOS_NATIVE_WIIU_WUA_INVALID' },
    );
    assert.deepEqual(fs.readFileSync(filePath), before);
  });
});

test('rejects a symlinked parent outside the Wii U mount', () => {
  fixture(({ root, romsDir, filePath, source }) => {
    const outside = path.join(root, 'outside.wua');
    fs.copyFileSync(filePath, outside);
    const link = path.join(romsDir, 'wiiu', 'outside');
    fs.symlinkSync(root, link);
    assert.throws(
      () => inspectIOSWiiUWUA({
        source: { ...source(), sourceFile: 'outside/outside.wua', sourcePath: path.join(link, 'outside.wua'), stat: fs.statSync(outside) },
        romsDir,
      }),
      { code: 'IOS_NATIVE_WIIU_WUA_INVALID' },
    );
  });
});
