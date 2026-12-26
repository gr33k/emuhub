'use strict';

const fs = require('node:fs');
const { pipeline } = require('node:stream/promises');

const align64 = value => Math.ceil(value / 64) * 64;
const MAX_CONTENT_BYTES = 8 * 1024 * 1024 * 1024;

function isGbaVirtualConsole(fd, ncch, ncchOffset, contentBytes) {
  // Azahar rejects a .code section ending in this AGB_FIRM marker. Only
  // inspect decrypted, uncompressed bytes; unknown packages stay unknown.
  if (!(ncch[0x18f] & 0x04)) return false;
  const exefsOffset = ncch.readUInt32LE(0x1a0) * 512;
  const exefsBytes = ncch.readUInt32LE(0x1a4) * 512;
  if (!exefsOffset || exefsBytes < 0x200 || exefsOffset + exefsBytes > contentBytes) return false;
  const entries = Buffer.alloc(0xa0);
  if (fs.readSync(fd, entries, 0, entries.length, ncchOffset + exefsOffset) !== entries.length) return false;
  for (let index = 0; index < 10; index += 1) {
    const entry = index * 0x10;
    if (entries.toString('ascii', entry, entry + 8).replace(/\0.*$/, '') !== '.code') continue;
    const offset = entries.readUInt32LE(entry + 8);
    const bytes = entries.readUInt32LE(entry + 12);
    if (bytes < 16 || offset + bytes > exefsBytes - 0x200) return false;
    const tail = Buffer.alloc(16);
    const position = ncchOffset + exefsOffset + 0x200 + offset + bytes - tail.length;
    if (fs.readSync(fd, tail, 0, tail.length, position) !== tail.length) return false;
    return tail.toString('ascii', 0, 4) === '.CAA' && tail.readUInt32LE(4) === 1;
  }
  return false;
}

function inspectCIA(filePath) {
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size < 0x4000) throw new Error('Invalid CIA package size.');
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(0x20);
    fs.readSync(fd, header, 0, header.length, 0);
    const headerSize = header.readUInt32LE(0);
    const certSize = header.readUInt32LE(8);
    const ticketSize = header.readUInt32LE(12);
    const tmdSize = header.readUInt32LE(16);
    const contentBytes = Number(header.readBigUInt64LE(24));
    const contentOffset = [headerSize, certSize, ticketSize, tmdSize]
      .reduce((sum, size) => sum + align64(size), 0);
    if (headerSize < 0x2020 || headerSize > 0x10000 || !certSize || !ticketSize || !tmdSize
      || !Number.isSafeInteger(contentBytes) || contentBytes < 0x4000
      || contentBytes > MAX_CONTENT_BYTES || !Number.isSafeInteger(contentOffset)
      || contentOffset + contentBytes > stat.size) {
      throw new Error('Invalid or oversized CIA package.');
    }
    const ncch = Buffer.alloc(0x200);
    fs.readSync(fd, ncch, 0, ncch.length, contentOffset);
    if (ncch.toString('ascii', 0x100, 0x104) !== 'NCCH'
      || ncch.readUInt32LE(0x104) * 512 !== contentBytes) {
      throw new Error('This CIA is not a single-content NCCH game image. Use a native client for installable or multi-content packages.');
    }
    return {
      contentOffset, contentBytes, outputBytes: 0x200 + contentBytes,
      titleId: ncch.readBigUInt64LE(0x108).toString(16),
      decrypted: Boolean(ncch[0x18f] & 0x04),
      gbaVirtualConsole: isGbaVirtualConsole(fd, ncch, contentOffset, contentBytes),
    };
  } finally { fs.closeSync(fd); }
}

function inspectNCCH(filePath) {
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size < 0x400 || stat.size > MAX_CONTENT_BYTES) {
    throw new Error('Invalid or oversized standalone NCCH image.');
  }
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(0x200);
    if (fs.readSync(fd, header, 0, header.length, 0) !== header.length
      || header.toString('ascii', 0x100, 0x104) !== 'NCCH'
      || header.readUInt32LE(0x104) * 512 !== stat.size) {
      throw new Error('This file is not a complete standalone CXI/APP game image.');
    }
    return {
      contentOffset: 0, contentBytes: stat.size, outputBytes: stat.size + 0x200,
      titleId: header.readBigUInt64LE(0x108).toString(16),
      decrypted: Boolean(header[0x18f] & 0x04),
      gbaVirtualConsole: isGbaVirtualConsole(fd, header, 0, stat.size),
    };
  } finally { fs.closeSync(fd); }
}

async function wrapNCCHAsCCI(sourcePath, outputPath, content) {
  const header = Buffer.alloc(0x200);
  header.write('NCSD', 0x100, 'ascii');
  header.writeUInt32LE(1 + Math.ceil(content.contentBytes / 512), 0x104);
  header.writeUInt32LE(1, 0x120);
  header.writeUInt32LE(Math.ceil(content.contentBytes / 512), 0x124);
  fs.writeFileSync(outputPath, header, { flag: 'wx', mode: 0o600 });
  await pipeline(
    fs.createReadStream(sourcePath, { start: content.contentOffset, end: content.contentOffset + content.contentBytes - 1 }),
    fs.createWriteStream(outputPath, { flags: 'r+', start: 0x200 }),
  );
  fs.truncateSync(outputPath, 0x200 + Math.ceil(content.contentBytes / 512) * 512);
}

module.exports = { inspectCIA, inspectNCCH, wrapNCCHAsCCI, wrapCIAAsCCI: wrapNCCHAsCCI };
