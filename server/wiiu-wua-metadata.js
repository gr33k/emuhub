'use strict';

const fs = require('node:fs');

// ZArchive stores Wii U titles as root folders named <16-hex-title-id>_v<version>.
// Only the uncompressed footer, root file-tree records, and bounded name slices
// are needed to identify the base title. No game-content blocks are read.
const FOOTER_BYTES = 144;
const ENTRY_BYTES = 16;
const MAX_ROOT_ENTRIES = 128;
const MAX_NAME_BYTES = 80;
const MAGIC = 0x169f52d6;
const VERSION = 0x61bf3a01;

function readExactly(fd, size, offset) {
  const bytes = Buffer.alloc(size);
  let read = 0;
  while (read < size) {
    const count = fs.readSync(fd, bytes, read, size - read, offset + read);
    if (count === 0) throw new Error('Truncated WUA metadata');
    read += count;
  }
  return bytes;
}

function safeU64(buffer, offset) {
  const value = buffer.readBigUInt64BE(offset);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('WUA metadata offset is too large');
  return Number(value);
}

function section(footer, index, fileSize) {
  const offset = safeU64(footer, index * 16);
  const size = safeU64(footer, index * 16 + 8);
  if (offset > fileSize || size > fileSize - offset) throw new Error('WUA section is outside the file');
  return { offset, size };
}

function readName(fd, names, offset) {
  if (offset === 0x7fffffff) return '';
  if (offset >= names.size) throw new Error('WUA name offset is outside the name table');
  const length = readExactly(fd, 1, names.offset + offset)[0];
  if (length > MAX_NAME_BYTES || offset + 1 + length > names.size) {
    throw new Error('WUA root name exceeds the limit');
  }
  return readExactly(fd, length, names.offset + offset + 1).toString('ascii');
}

function readWuaBaseTitleId(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const fileSize = fs.fstatSync(fd).size;
    if (!Number.isSafeInteger(fileSize) || fileSize < FOOTER_BYTES + ENTRY_BYTES) {
      throw new Error('WUA is too small');
    }
    const footer = readExactly(fd, FOOTER_BYTES, fileSize - FOOTER_BYTES);
    if (footer.readUInt32BE(140) !== MAGIC || footer.readUInt32BE(136) !== VERSION
      || safeU64(footer, 128) !== fileSize) {
      throw new Error('WUA footer is invalid');
    }
    const names = section(footer, 2, fileSize);
    const tree = section(footer, 3, fileSize);
    if (tree.size < ENTRY_BYTES || tree.size % ENTRY_BYTES !== 0 || names.size < 1) {
      throw new Error('WUA directory metadata is invalid');
    }
    const root = readExactly(fd, ENTRY_BYTES, tree.offset);
    const rootType = root.readUInt32BE(0);
    const first = root.readUInt32BE(4);
    const count = root.readUInt32BE(8);
    if (rootType !== 0x7fffffff || count < 1 || count > MAX_ROOT_ENTRIES
      || first < 1 || first > tree.size / ENTRY_BYTES
      || count > tree.size / ENTRY_BYTES - first
      || readName(fd, names, rootType) !== '') {
      throw new Error('WUA root directory is invalid');
    }
    const entries = readExactly(fd, count * ENTRY_BYTES, tree.offset + first * ENTRY_BYTES);
    const baseIds = new Set();
    for (let index = 0; index < count; index += 1) {
      const typeAndName = entries.readUInt32BE(index * ENTRY_BYTES);
      if ((typeAndName & 0x80000000) !== 0) continue;
      const name = readName(fd, names, typeAndName & 0x7fffffff);
      const match = /^([0-9a-fA-F]{16})_v\d{1,6}$/.exec(name);
      if (match?.[1].toLowerCase().startsWith('00050000')) {
        baseIds.add(match[1].toLowerCase());
      }
    }
    if (baseIds.size !== 1) throw new Error('WUA has no unique base title ID');
    return [...baseIds][0];
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { readWuaBaseTitleId };
