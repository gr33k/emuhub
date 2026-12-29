'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SOURCE_EXTENSIONS = { pcfx: ['.rar'], pcecd: ['.rar', '.cue'], segaSaturn: ['.zip'] };
const MAX_CHD_BYTES = 4 * 1024 * 1024 * 1024;

function preparedDiscName(systemId, sourceName) {
  const sourceExtension = Object.hasOwn(SOURCE_EXTENSIONS, systemId)
    ? SOURCE_EXTENSIONS[systemId].find((ext) =>
      typeof sourceName === 'string' && sourceName.toLowerCase().endsWith(ext)) : null;
  if (!sourceExtension || typeof sourceName !== 'string'
      || sourceName.length > 200 || !sourceName.toLowerCase().endsWith(sourceExtension)
      || sourceName.includes('..') || /[\\/\0]/.test(sourceName)) return null;
  return sourceName.slice(0, -sourceExtension.length) + '.chd';
}

function resolvePS5PreparedDisc(dataRoot, systemId, sourceName) {
  const name = preparedDiscName(systemId, sourceName);
  if (!name) return null;
  try {
    const directory = fs.realpathSync(path.join(dataRoot, 'ps5-prepared', systemId));
    const filePath = path.join(directory, name);
    const stat = fs.lstatSync(filePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 8
        || stat.size > MAX_CHD_BYTES) return null;
    if (path.dirname(fs.realpathSync(filePath)) !== directory) return null;
    const fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(8);
    try {
      if (fs.readSync(fd, header, 0, 8, 0) !== 8
          || header.toString('ascii') !== 'MComprHD') return null;
    } finally {
      fs.closeSync(fd);
    }
    return { filePath, size: stat.size };
  } catch {
    return null;
  }
}

module.exports = { resolvePS5PreparedDisc, preparedDiscName, MAX_CHD_BYTES };
