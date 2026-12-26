'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  FIRMWARE_NAME, firmwarePath, firmwareStatus, storeFirmware,
  FONT_NAME, FONT_BYTES, FONT_SHA256, fontPath, fontSha256, fontStatus,
} = require('./vita-firmware');

test('Vita firmware stays in private config storage and rejects undersized files', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-vita-firmware-'));
  try {
    assert.equal(path.basename(firmwarePath(root)), FIRMWARE_NAME);
    assert.deepEqual(firmwareStatus(root), { present: false, valid: null, bytes: 0 });
    await assert.rejects(storeFirmware(null, root, 1024), RangeError);
    assert.equal(fs.existsSync(firmwarePath(root)), false);
    fs.mkdirSync(path.dirname(firmwarePath(root)), { recursive: true });
    fs.writeFileSync(firmwarePath(root), 'SCEUF-not-a-full-package');
    assert.deepEqual(firmwareStatus(root), { present: true, valid: false, bytes: 24 });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Vita font package uses private storage and exact size before checksum verification', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-vita-font-'));
  try {
    assert.equal(path.basename(fontPath(root)), FONT_NAME);
    assert.deepEqual(fontStatus(root), { present: false, valid: null, bytes: 0 });
    fs.mkdirSync(path.dirname(fontPath(root)), { recursive: true });
    const fd = fs.openSync(fontPath(root), 'w');
    try {
      fs.writeSync(fd, Buffer.from('SCEUF'));
      fs.ftruncateSync(fd, FONT_BYTES);
    } finally { fs.closeSync(fd); }
    assert.deepEqual(fontStatus(root), { present: true, valid: true, bytes: FONT_BYTES });
    assert.notEqual(await fontSha256(root), FONT_SHA256);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
