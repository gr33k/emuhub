'use strict';

const fs = require('node:fs');
const path = require('node:path');

const WUA_FOOTER_BYTES = 144;
const WUA_MAGIC = 0x169f52d6;
const WUA_VERSION = 0x61bf3a01;

function isIOSWiiULeaseRequest({ systemId, header, distributionHeader, distribution, enabled }) {
  return systemId === 'wiiu' && enabled === true && header === 'wua-v1'
    && distributionHeader === 'sideload' && distribution === 'sideload';
}

function invalidWUA() {
  const error = new Error('This Wii U title is not a valid WUA archive. Select a verified WUA in ROM Scanner.');
  error.code = 'IOS_NATIVE_WIIU_WUA_INVALID';
  error.status = 409;
  return error;
}

function inspectIOSWiiUWUA({ source, romsDir }) {
  if (!source || !/\.wua$/i.test(String(source.sourceFile || ''))) throw invalidWUA();
  try {
    const root = fs.realpathSync(path.resolve(romsDir, 'wiiu'));
    const real = fs.realpathSync(source.sourcePath);
    if (!real.startsWith(`${root}${path.sep}`)) throw invalidWUA();
    const stat = fs.lstatSync(source.sourcePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= WUA_FOOTER_BYTES
      || stat.size !== source.stat?.size || stat.ino !== source.stat?.ino) throw invalidWUA();

    const footer = Buffer.alloc(WUA_FOOTER_BYTES);
    const fd = fs.openSync(source.sourcePath, 'r');
    try {
      if (fs.readSync(fd, footer, 0, footer.length, stat.size - footer.length) !== footer.length) {
        throw invalidWUA();
      }
    } finally {
      fs.closeSync(fd);
    }

    if (footer.readUInt32BE(136) !== WUA_VERSION
      || footer.readUInt32BE(140) !== WUA_MAGIC
      || footer.readBigUInt64BE(128) !== BigInt(stat.size)) throw invalidWUA();

    // ZArchive identifies the archive in its footer; valid WUAs need not share a first-byte magic.
    const bodyEnd = BigInt(stat.size - WUA_FOOTER_BYTES);
    const sections = Array.from({ length: 6 }, (_, index) => ({
      offset: footer.readBigUInt64BE(index * 16),
      size: footer.readBigUInt64BE(index * 16 + 8),
    }));
    if (sections.some(({ offset, size }) => offset > bodyEnd || size > bodyEnd - offset)
      || sections.slice(0, 4).some(({ size }) => size === 0n)
      || sections[1].size % 40n !== 0n
      || sections[3].size % 16n !== 0n) throw invalidWUA();
    return null;
  } catch {
    throw invalidWUA();
  }
}

module.exports = { inspectIOSWiiUWUA, isIOSWiiULeaseRequest };
