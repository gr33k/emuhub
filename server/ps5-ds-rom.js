'use strict';

const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const MAX_ARCHIVE_BYTES = 256 * 1024 * 1024;
const MAX_ROM_BYTES = 512 * 1024 * 1024;

function parseNdsListing(listing) {
  let contents;
  try {
    const parsed = JSON.parse(listing);
    if (parsed?.lsarFormatVersion !== 2 || !Array.isArray(parsed.lsarContents)) return null;
    contents = parsed.lsarContents;
  } catch {
    return null;
  }
  const matches = [];
  const indexes = new Set();
  for (const entry of contents) {
    if (!entry || typeof entry !== 'object') return null;
    const name = entry.XADFileName;
    const index = entry.XADIndex;
    if (!Number.isSafeInteger(index) || index < 0 || indexes.has(index)) return null;
    indexes.add(index);
    if (typeof name !== 'string' || !name.toLowerCase().endsWith('.nds')) continue;
    if (name.startsWith('/') || name.includes('\\') || name.split('/').includes('..')
        || /[\x00-\x1f]/.test(name) || entry.XADIsDirectory || entry.XADIsLink
        || entry.XADIsEncrypted) return null;
    const size = entry.XADFileSize;
    if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_ROM_BYTES) return null;
    const solid = entry.XADSolidObject;
    if (Array.isArray(solid) && solid.some((part) => part?.Encrypted)) return null;
    matches.push({ entryName: name, size, index });
  }
  return matches.length === 1 ? matches[0] : null;
}

function resolvePS5DSRom(romsRoot, archiveName) {
  if (typeof archiveName !== 'string' || archiveName.length > 200
      || !archiveName.toLowerCase().endsWith('.rar')
      || /[\\/\0]/.test(archiveName)) return null;
  try {
    const directory = fs.realpathSync(path.join(romsRoot, 'nds'));
    const archivePath = path.join(directory, archiveName);
    const stat = fs.lstatSync(archivePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_ARCHIVE_BYTES) return null;
    if (path.dirname(fs.realpathSync(archivePath)) !== directory) return null;
    const listing = execFileSync('lsar', ['-j', '-nr', archivePath], {
      encoding: 'utf8', timeout: 5000, maxBuffer: 256 * 1024,
    });
    const selected = parseNdsListing(listing);
    return selected && { archivePath, ...selected };
  } catch {
    return null;
  }
}

function streamPS5DSRom(selected, response) {
  const child = spawn('unar', ['-q', '-nr', '-o', '-', '-i',
    selected.archivePath, String(selected.index)], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  let written = 0;
  child.stdout.on('data', (chunk) => {
    written += chunk.length;
    if (written > selected.size) {
      child.kill();
      response.destroy();
    }
  });
  child.stdout.pipe(response, { end: false });
  child.on('error', () => response.destroy());
  child.on('close', (code) => {
    if (response.destroyed) return;
    if (code === 0 && written === selected.size) response.end();
    else response.destroy();
  });
  response.on('close', () => {
    if (!child.killed) child.kill();
  });
}

module.exports = {
  parseNdsListing, resolvePS5DSRom, streamPS5DSRom, MAX_ARCHIVE_BYTES, MAX_ROM_BYTES,
};
