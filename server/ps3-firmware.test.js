'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const test = require('node:test');
const {
  firmwarePath,
  firmwareSha256,
  firmwareStatus,
  storeFirmware,
} = require('./ps3-firmware');

test('streams a PS3 package to private config storage without retaining upload fragments', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ps3-firmware-'));
  try {
    assert.equal(firmwareStatus(root).present, false);
    const payload = Buffer.from('SCEUF-test-package');
    const stored = await storeFirmware(Readable.from([payload.subarray(0, 2), payload.subarray(2)]),
      root, payload.length, { minBytes: 5, maxBytes: 100 });
    assert.equal(stored.sha256, crypto.createHash('sha256').update(payload).digest('hex'));
    assert.equal(await firmwareSha256(root), stored.sha256);
    assert.equal(fs.readFileSync(firmwarePath(root)).compare(payload), 0);
    assert.equal(fs.statSync(firmwarePath(root)).mode & 0o777, 0o600);
    assert.equal(fs.readdirSync(path.dirname(firmwarePath(root))).length, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('rejects malformed uploads without overwriting the installed package', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ps3-firmware-'));
  try {
    const good = Buffer.from('SCEUF-good');
    await storeFirmware(Readable.from([good]), root, good.length, { minBytes: 5, maxBytes: 100 });
    await assert.rejects(
      storeFirmware(Readable.from([Buffer.from('wrong-data')]), root, 10,
        { minBytes: 5, maxBytes: 100 }),
      /not a PS3 update package/,
    );
    await assert.rejects(
      storeFirmware(Readable.from([Buffer.from('SCEUF')]), root, 10,
        { minBytes: 5, maxBytes: 100 }),
      /incomplete/,
    );
    assert.equal(fs.readFileSync(firmwarePath(root)).compare(good), 0);
    assert.equal(fs.readdirSync(path.dirname(firmwarePath(root))).length, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('accepts a bounded chunked upload without a content length', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ps3-firmware-'));
  try {
    const payload = Buffer.from('SCEUF-chunked');
    const stored = await storeFirmware(Readable.from([payload]), root, null,
      { minBytes: 5, maxBytes: 100 });
    assert.equal(stored.bytes, payload.length);
    assert.equal(fs.readFileSync(firmwarePath(root)).compare(payload), 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
