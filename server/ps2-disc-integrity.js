'use strict';

const fs = require('fs');
const path = require('path');

const ISO_SECTOR_BYTES = 2048;
const PRIMARY_VOLUME_DESCRIPTOR_SECTOR = 16;
const MAX_VOLUME_DESCRIPTORS = 16;
const MAX_ROOT_DIRECTORY_BYTES = 8 * 1024 * 1024;
const MAX_SYSTEM_CNF_BYTES = 64 * 1024;

// Keep this catalog deliberately narrow. Entries are added only after the
// owner-supplied image and ARMSX2's bundled Redump/GameDB data are reconciled.
const VERIFIED_PS2_DISCS = Object.freeze({
  'PBPX-95503:1.10': Object.freeze({
    title: 'Gran Turismo 3 A-Spec',
    size: 3_878_649_856,
    md5: '05e47ea6aee8da89289c5567c742db8d',
    minimumBlendingAccuracy: 1,
    automaticGameFixes: true,
  }),
  'SCUS-97328:1.01': Object.freeze({
    title: 'Gran Turismo 4',
    size: 5_314_478_080,
    md5: 'b179e241b9e696063a8c915f1bde78e1',
    minimumBlendingAccuracy: 3,
    automaticGameFixes: true,
  }),
});

class PS2DiscIntegrityError extends Error {
  constructor(message, code = 'IOS_NATIVE_PS2_DISC_INTEGRITY_FAILED', status = 409) {
    super(message);
    this.name = 'PS2DiscIntegrityError';
    this.code = code;
    this.status = status;
  }
}

function readExactly(fileDescriptor, length, position) {
  const buffer = Buffer.alloc(length);
  let offset = 0;
  while (offset < length) {
    const bytesRead = fs.readSync(
      fileDescriptor,
      buffer,
      offset,
      length - offset,
      position + offset,
    );
    if (bytesRead <= 0) {
      throw new PS2DiscIntegrityError(
        'The PS2 disc image ends before its ISO9660 metadata is complete.',
      );
    }
    offset += bytesRead;
  }
  return buffer;
}

function parseDirectoryRecord(buffer, offset) {
  const recordLength = buffer[offset];
  if (recordLength === 0) return null;
  if (recordLength < 34 || offset + recordLength > buffer.length) {
    throw new PS2DiscIntegrityError('The PS2 disc image has malformed ISO9660 directory data.');
  }
  const identifierLength = buffer[offset + 32];
  if (33 + identifierLength > recordLength) {
    throw new PS2DiscIntegrityError('The PS2 disc image has an invalid ISO9660 filename record.');
  }
  return {
    recordLength,
    extent: buffer.readUInt32LE(offset + 2),
    size: buffer.readUInt32LE(offset + 10),
    flags: buffer[offset + 25],
    identifier: buffer.subarray(offset + 33, offset + 33 + identifierLength).toString('ascii'),
  };
}

function readPS2DiscIdentity(sourcePath) {
  const fileDescriptor = fs.openSync(sourcePath, 'r');
  try {
    const stat = fs.fstatSync(fileDescriptor);
    let rootRecord = null;
    for (let index = 0; index < MAX_VOLUME_DESCRIPTORS; index += 1) {
      const descriptor = readExactly(
        fileDescriptor,
        ISO_SECTOR_BYTES,
        (PRIMARY_VOLUME_DESCRIPTOR_SECTOR + index) * ISO_SECTOR_BYTES,
      );
      if (descriptor.subarray(1, 6).toString('ascii') !== 'CD001') continue;
      if (descriptor[0] === 1) {
        rootRecord = parseDirectoryRecord(descriptor, 156);
        break;
      }
      if (descriptor[0] === 255) break;
    }
    if (!rootRecord || (rootRecord.flags & 0x02) === 0) {
      throw new PS2DiscIntegrityError('The PS2 image has no valid ISO9660 root directory.');
    }
    if (rootRecord.size <= 0 || rootRecord.size > MAX_ROOT_DIRECTORY_BYTES) {
      throw new PS2DiscIntegrityError('The PS2 image has an unsafe ISO9660 root directory size.');
    }
    const rootOffset = rootRecord.extent * ISO_SECTOR_BYTES;
    if (rootOffset + rootRecord.size > stat.size) {
      throw new PS2DiscIntegrityError('The PS2 image is truncated inside its ISO9660 directory.');
    }
    const directory = readExactly(fileDescriptor, rootRecord.size, rootOffset);
    let systemRecord = null;
    for (let offset = 0; offset < directory.length;) {
      if (directory[offset] === 0) {
        offset = Math.ceil((offset + 1) / ISO_SECTOR_BYTES) * ISO_SECTOR_BYTES;
        continue;
      }
      const record = parseDirectoryRecord(directory, offset);
      if (record.identifier.toUpperCase().replace(/;\d+$/, '') === 'SYSTEM.CNF') {
        systemRecord = record;
        break;
      }
      offset += record.recordLength;
    }
    if (!systemRecord || (systemRecord.flags & 0x02) !== 0) {
      throw new PS2DiscIntegrityError('The PS2 disc image has no bootable SYSTEM.CNF file.');
    }
    if (systemRecord.size <= 0 || systemRecord.size > MAX_SYSTEM_CNF_BYTES) {
      throw new PS2DiscIntegrityError('The PS2 disc image has an unsafe SYSTEM.CNF size.');
    }
    const systemOffset = systemRecord.extent * ISO_SECTOR_BYTES;
    if (systemOffset + systemRecord.size > stat.size) {
      throw new PS2DiscIntegrityError('The PS2 disc image is truncated before SYSTEM.CNF.');
    }
    const systemConfiguration = readExactly(
      fileDescriptor,
      systemRecord.size,
      systemOffset,
    ).toString('ascii');
    const boot = systemConfiguration.match(
      /^\s*BOOT2?\s*=\s*cdrom0:\s*[\\/]*([A-Z]{4})[_-](\d{3})\.(\d{2});1\s*$/im,
    );
    if (!boot) {
      throw new PS2DiscIntegrityError('The PS2 disc image has no recognized boot serial.');
    }
    const version = systemConfiguration.match(/^\s*VER\s*=\s*([0-9.]+)\s*$/im);
    return {
      serial: `${boot[1].toUpperCase()}-${boot[2]}${boot[3]}`,
      version: version?.[1] || '',
    };
  } finally {
    fs.closeSync(fileDescriptor);
  }
}

function inspectPS2Disc(
  { sourcePath, sourceFile = '', title = '', stat = null },
  { catalog = VERIFIED_PS2_DISCS } = {},
) {
  if (path.extname(String(sourceFile || sourcePath)).toLowerCase() !== '.iso') return null;
  const actualStat = stat || fs.lstatSync(sourcePath);
  const identity = readPS2DiscIdentity(sourcePath);
  const profile = catalog[`${identity.serial}:${identity.version}`]
    || catalog[identity.serial]
    || null;
  const coreOptions = {
    emuhub_ps2_disc_serial: identity.serial,
    emuhub_ps2_disc_version: identity.version,
    emuhub_ps2_redump_verified: Boolean(profile),
  };
  if (!profile) return { coreOptions, identity, profile: null };

  if (actualStat.size !== profile.size) {
    const difference = profile.size - actualStat.size;
    const diagnosis = difference > 0
      ? `is incomplete by ${difference.toLocaleString('en-US')} bytes`
      : `has ${Math.abs(difference).toLocaleString('en-US')} unexpected bytes`;
    throw new PS2DiscIntegrityError(
      `${profile.title} (${identity.serial} v${identity.version}) ${diagnosis}. `
      + `The installed image is ${actualStat.size.toLocaleString('en-US')} bytes; `
      + `the verified disc is ${profile.size.toLocaleString('en-US')} bytes. `
      + 'Replace the owner-supplied ISO; EmuHub will not stream or boot this damaged copy.',
    );
  }

  return {
    coreOptions: {
      ...coreOptions,
      emuhub_ps2_automatic_game_fixes: profile.automaticGameFixes === true,
      emuhub_ps2_minimum_blending_accuracy: profile.minimumBlendingAccuracy,
    },
    expectedMD5: profile.md5,
    identity,
    integrityErrorCode: 'IOS_NATIVE_PS2_DISC_INTEGRITY_FAILED',
    integrityErrorMessage: `${profile.title} (${identity.serial} v${identity.version}) does not match its verified Redump checksum. Replace the owner-supplied ISO; EmuHub will not boot altered or damaged media.`,
    profile,
  };
}

module.exports = {
  PS2DiscIntegrityError,
  VERIFIED_PS2_DISCS,
  inspectPS2Disc,
  readPS2DiscIdentity,
};
