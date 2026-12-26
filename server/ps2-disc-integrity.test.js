'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  PS2DiscIntegrityError,
  inspectPS2Disc,
  readPS2DiscIdentity,
} = require('./ps2-disc-integrity');

const SECTOR_BYTES = 2048;

function directoryRecord(identifier, extent, size, flags = 0) {
  const name = Buffer.from(identifier, 'ascii');
  const recordLength = 33 + name.length + (name.length % 2 === 0 ? 1 : 0);
  const record = Buffer.alloc(recordLength);
  record[0] = recordLength;
  record.writeUInt32LE(extent, 2);
  record.writeUInt32BE(extent, 6);
  record.writeUInt32LE(size, 10);
  record.writeUInt32BE(size, 14);
  record[25] = flags;
  record.writeUInt16LE(1, 28);
  record.writeUInt16BE(1, 30);
  record[32] = name.length;
  name.copy(record, 33);
  return record;
}

function createPS2ISO(root, {
  serial = 'PBPX-95503',
  version = '1.10',
  includeSystemConfiguration = true,
} = {}) {
  const image = Buffer.alloc(24 * SECTOR_BYTES);
  const primary = image.subarray(16 * SECTOR_BYTES, 17 * SECTOR_BYTES);
  primary[0] = 1;
  primary.write('CD001', 1, 'ascii');
  primary[6] = 1;
  directoryRecord(Buffer.from([0]).toString('latin1'), 20, SECTOR_BYTES, 0x02)
    .copy(primary, 156);
  const terminator = image.subarray(17 * SECTOR_BYTES, 18 * SECTOR_BYTES);
  terminator[0] = 255;
  terminator.write('CD001', 1, 'ascii');
  terminator[6] = 1;

  const directory = image.subarray(20 * SECTOR_BYTES, 21 * SECTOR_BYTES);
  let offset = 0;
  const rootDirectoryRecord = directoryRecord(
    Buffer.from([0]).toString('latin1'),
    20,
    SECTOR_BYTES,
    0x02,
  );
  rootDirectoryRecord.copy(directory, offset);
  offset += rootDirectoryRecord.length;
  if (includeSystemConfiguration) {
    const [prefix, digits] = serial.split('-');
    const systemConfiguration = Buffer.from(
      `BOOT2 = cdrom0:\\${prefix}_${digits.slice(0, 3)}.${digits.slice(3)};1\r\nVER = ${version}\r\n`,
      'ascii',
    );
    directoryRecord('SYSTEM.CNF;1', 21, systemConfiguration.length).copy(directory, offset);
    systemConfiguration.copy(image, 21 * SECTOR_BYTES);
  }

  const imagePath = path.join(root, `${serial}-${version}.iso`);
  fs.writeFileSync(imagePath, image);
  return { imagePath, stat: fs.lstatSync(imagePath) };
}

test('reads the PS2 serial and version from bounded ISO9660 metadata', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ps2-disc-'));
  try {
    const { imagePath } = createPS2ISO(root);
    assert.deepEqual(readPS2DiscIdentity(imagePath), {
      serial: 'PBPX-95503',
      version: '1.10',
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('returns an exact checksum and compatibility profile for a known disc', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ps2-disc-'));
  try {
    const source = createPS2ISO(root);
    const result = inspectPS2Disc(
      { ...source, sourcePath: source.imagePath, sourceFile: 'Gran Turismo 3.iso' },
      { catalog: {
        'PBPX-95503:1.10': {
          title: 'Gran Turismo 3 A-Spec',
          size: source.stat.size,
          md5: '05e47ea6aee8da89289c5567c742db8d',
          minimumBlendingAccuracy: 1,
          automaticGameFixes: true,
        },
      } },
    );
    assert.equal(result.expectedMD5, '05e47ea6aee8da89289c5567c742db8d');
    assert.equal(result.coreOptions.emuhub_ps2_disc_serial, 'PBPX-95503');
    assert.equal(result.coreOptions.emuhub_ps2_redump_verified, true);
    assert.equal(result.coreOptions.emuhub_ps2_automatic_game_fixes, true);
    assert.equal(result.coreOptions.emuhub_ps2_minimum_blending_accuracy, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('rejects a known PS2 image before hashing when its byte size is wrong', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ps2-disc-'));
  try {
    const source = createPS2ISO(root, { serial: 'SCUS-97328', version: '1.01' });
    assert.throws(
      () => inspectPS2Disc(
        { ...source, sourcePath: source.imagePath, sourceFile: 'Gran Turismo 4.iso' },
        { catalog: {
          'SCUS-97328:1.01': {
            title: 'Gran Turismo 4',
            size: source.stat.size + 634_519_552,
            md5: 'b179e241b9e696063a8c915f1bde78e1',
            minimumBlendingAccuracy: 3,
            automaticGameFixes: true,
          },
        } },
      ),
      (error) => {
        assert.ok(error instanceof PS2DiscIntegrityError);
        assert.equal(error.code, 'IOS_NATIVE_PS2_DISC_INTEGRITY_FAILED');
        assert.match(error.message, /incomplete by 634,519,552 bytes/);
        return true;
      },
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('keeps an unknown but structurally valid PS2 image unverified rather than guessing', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ps2-disc-'));
  try {
    const source = createPS2ISO(root, { serial: 'SLUS-99999', version: '1.00' });
    const result = inspectPS2Disc({
      ...source,
      sourcePath: source.imagePath,
      sourceFile: 'Homebrew.iso',
    });
    assert.equal(result.expectedMD5, undefined);
    assert.equal(result.coreOptions.emuhub_ps2_disc_serial, 'SLUS-99999');
    assert.equal(result.coreOptions.emuhub_ps2_redump_verified, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('rejects an ISO that has no bootable SYSTEM.CNF', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ps2-disc-'));
  try {
    const { imagePath } = createPS2ISO(root, { includeSystemConfiguration: false });
    assert.throws(
      () => readPS2DiscIdentity(imagePath),
      /no bootable SYSTEM\.CNF/,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
