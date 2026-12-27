'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const manifest = require('./native-media-catalog.cjs').load('tic80-catalog.json', 'entries');

const MAX_BYTES = 1024 * 1024;
const bySource = new Map(manifest.map(entry => [entry.source, entry]));

function readPS5TIC80(romsRoot, source, catalog = bySource) {
  if (typeof source !== 'string' || source.length > 200 ||
      !source.toLowerCase().endsWith('.tic') || source.includes('..') ||
      /[\\/\0]/.test(source)) return null;
  const entry = catalog.get(source);
  if (!entry || !Number.isSafeInteger(entry.size) || entry.size <= 0 ||
      entry.size > MAX_BYTES || !/^[a-f0-9]{64}$/.test(entry.sha256)) return null;
  let fd;
  try {
    const directory = fs.realpathSync(path.join(romsRoot, 'tic80'));
    fd = fs.openSync(path.join(directory, source), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size !== entry.size) return null;
    const bytes = Buffer.allocUnsafe(entry.size);
    let offset = 0;
    while (offset < bytes.length) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (count <= 0) return null;
      offset += count;
    }
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== entry.sha256) return null;
    return bytes;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

module.exports = { readPS5TIC80 };
