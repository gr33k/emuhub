const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { firmwarePath, firmwareStatus, firmwareVersionChecksums, inspectFirmwareArchive, storeFirmware } = require('./switch-firmware');

function makeArchive(name = 'contents/00.nca') {
  const filename = Buffer.from(name);
  const local = Buffer.alloc(30 + filename.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(filename.length, 26);
  filename.copy(local, 30);
  const payload = Buffer.alloc(1024 * 1024);
  const directoryOffset = local.length + payload.length;
  const directory = Buffer.alloc(46 + filename.length);
  directory.writeUInt32LE(0x02014b50, 0);
  directory.writeUInt32LE(payload.length, 20);
  directory.writeUInt32LE(payload.length, 24);
  directory.writeUInt16LE(filename.length, 28);
  filename.copy(directory, 46);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(directoryOffset, 16);
  return Buffer.concat([local, payload, directory, end]);
}

test('accepts a bounded NCA firmware archive and stores it privately', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'switch-firmware-'));
  try {
    assert.equal(firmwareStatus(dir).present, false);
    const archive = makeArchive();
    await storeFirmware((async function* () { yield archive; })(), dir, archive.length);
    const status = firmwareStatus(dir);
    assert.deepEqual(status, { present: true, valid: true, bytes: archive.length, version: null, versions: [] });
    const file = path.join(dir, 'desktop-native', 'switch', 'switch-firmware.zip');
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('retains older firmware but serves the newest valid version', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'switch-firmware-versions-'));
  try {
    const archive = makeArchive();
    const upload = (version) => storeFirmware((async function* () { yield archive; })(), dir, archive.length, version);
    await upload('21.0.1');
    await upload('22.5.0');
    await upload('19.0.0');
    await upload('22.5.0');
    assert.deepEqual(firmwareStatus(dir), {
      present: true, valid: true, bytes: archive.length,
      version: '22.5.0', versions: ['22.5.0', '21.0.1', '19.0.0'],
    });
    assert.equal(path.basename(firmwarePath(dir)), '22.5.0.zip');
    assert.equal(fs.statSync(firmwarePath(dir)).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.dirname(firmwarePath(dir))).mode & 0o777, 0o700);
    assert.equal(fs.existsSync(path.join(dir, 'desktop-native', 'switch', 'firmware-versions', '19.0.0.zip')), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('skips a corrupt newer file and rejects bad versions without replacing a valid copy', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'switch-firmware-invalid-version-'));
  try {
    const archive = makeArchive();
    await storeFirmware((async function* () { yield archive; })(), dir, archive.length, '22.5.0');
    const versionsDir = path.join(dir, 'desktop-native', 'switch', 'firmware-versions');
    fs.writeFileSync(path.join(versionsDir, '99.0.0.zip'), 'not a ZIP');
    assert.equal(firmwareStatus(dir).version, '22.5.0');
    assert.equal(path.basename(firmwarePath(dir)), '22.5.0.zip');
    await assert.rejects(() => storeFirmware((async function* () { yield archive; })(), dir, archive.length, '../23.0.0'), RangeError);
    await assert.rejects(() => storeFirmware((async function* () { yield Buffer.from('bad'); })(), dir, 3, '22.5.0'), RangeError);
    const differentArchive = makeArchive('contents/01.nca');
    await assert.rejects(
      () => storeFirmware((async function* () { yield differentArchive; })(), dir, differentArchive.length, '22.5.0'),
      { code: 'FIRMWARE_VERSION_CONFLICT' },
    );
    assert.equal(firmwareStatus(dir).version, '22.5.0');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('rejects non-firmware and traversal archives', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'switch-firmware-invalid-'));
  try {
    const file = path.join(dir, 'archive.zip');
    fs.writeFileSync(file, makeArchive('readme.txt'));
    assert.equal(inspectFirmwareArchive(file, fs.statSync(file).size), false);
    fs.writeFileSync(file, makeArchive('../escape.nca'));
    assert.equal(inspectFirmwareArchive(file, fs.statSync(file).size), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('reports per-version MD5 without treating an uploaded file as its own reference', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'switch-firmware-md5-'));
  try {
    const archive = makeArchive();
    await storeFirmware((async function* () { yield archive; })(), dir, archive.length, '22.5.0');
    const currentMd5 = crypto.createHash('md5').update(archive).digest('hex');
    assert.deepEqual(await firmwareVersionChecksums(dir, '22.5.0'), {
      version: '22.5.0', currentMd5, expectedMd5: null, matchesExpected: null,
    });
    const referencePath = path.join(dir, 'desktop-native', 'switch', 'firmware-expected-md5.json');
    fs.writeFileSync(referencePath, JSON.stringify({ '22.5.0': currentMd5 }));
    assert.equal((await firmwareVersionChecksums(dir, '22.5.0')).matchesExpected, true);
    fs.writeFileSync(referencePath, JSON.stringify({ '22.5.0': '0'.repeat(32) }));
    assert.equal((await firmwareVersionChecksums(dir, '22.5.0')).matchesExpected, false);
    await assert.rejects(() => firmwareVersionChecksums(dir, '../22.5.0'), RangeError);
    await assert.rejects(() => firmwareVersionChecksums(dir, '21.0.0'), { code: 'FIRMWARE_VERSION_NOT_FOUND' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
