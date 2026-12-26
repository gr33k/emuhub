'use strict';

const fs = require('fs');
const path = require('path');

const HEADER_SIZE = 0x200;
const MEDIA_UNIT_SIZE = 0x200;
const MAX_HEADER_OFFSET = 0x100000;

function inspect3DSContent({ sourcePath, sourceFile, stat }) {
  const filePath = sourcePath || sourceFile;
  if (!filePath || !['.3ds', '.cci'].includes(path.extname(filePath).toLowerCase())) {
    return null;
  }

  const fileSize = Number(stat?.size) || fs.statSync(filePath).size;
  if (fileSize < HEADER_SIZE * 2) return null;

  const file = fs.openSync(filePath, 'r');
  try {
    const ncsd = Buffer.alloc(HEADER_SIZE);
    fs.readSync(file, ncsd, 0, HEADER_SIZE, 0);
    if (ncsd.toString('ascii', 0x100, 0x104) !== 'NCSD') return null;

    const partitionOffset = ncsd.readUInt32LE(0x120) * MEDIA_UNIT_SIZE;
    if (
      partitionOffset < HEADER_SIZE
      || partitionOffset > MAX_HEADER_OFFSET
      || partitionOffset + HEADER_SIZE > fileSize
    ) return null;

    const ncch = Buffer.alloc(HEADER_SIZE);
    fs.readSync(file, ncch, 0, HEADER_SIZE, partitionOffset);
    if (ncch.toString('ascii', 0x100, 0x104) !== 'NCCH') return null;

    if ((ncch[0x18f] & 0x04) === 0) {
      const error = new Error(
        'This 3DS backup is encrypted. Azahar requires a decrypted dump; the original file was not changed.'
      );
      error.code = 'IOS_NATIVE_3DS_ENCRYPTED_CONTENT';
      error.status = 409;
      throw error;
    }
    return null;
  } finally {
    fs.closeSync(file);
  }
}

module.exports = { inspect3DSContent };
