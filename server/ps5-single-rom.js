'use strict';

const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const FORMATS = Object.freeze({ supergrafx: '.pce', pokemini: '.min', channelf: '.bin', vectrex: '.vec', doom: '.wad', amstradcpc: '.cpr', msx: '.rom', msx2: '.rom', p2000: '.cas', zx81: '.p', arduboy: '.hex', pc88: '.d88' });
const MAX_ROM_BYTES = 8 * 1024 * 1024;
const DOOM_MAX_BYTES = 24 * 1024 * 1024;

function resolvePS5SingleRom(romsRoot, systemId, archiveName, maxBytes = systemId === 'doom' ? DOOM_MAX_BYTES : MAX_ROM_BYTES) {
  const extension = FORMATS[systemId];
  if (!extension || typeof archiveName !== 'string' || archiveName.length > 200
      || !archiveName.toLowerCase().endsWith('.zip') || archiveName.includes('..')
      || /[\\/\0]/.test(archiveName)) return null;

  try {
    const directory = fs.realpathSync(path.join(romsRoot, systemId));
    const archivePath = path.join(directory, archiveName);
    const stat = fs.lstatSync(archivePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maxBytes) return null;
    if (path.dirname(fs.realpathSync(archivePath)) !== directory) return null;

    const listing = execFileSync('unzip', ['-Z1', archivePath], {
      encoding: 'utf8', timeout: 5000, maxBuffer: 64 * 1024,
    });
    const entries = listing.split(/\r?\n/).filter((entry) => entry
      && !entry.startsWith('/') && !entry.split('/').includes('..') && !entry.includes('\\')
      && entry.toLowerCase().endsWith(extension));
    const evilution = systemId === 'doom' &&
      archiveName === 'Final Doom - Evilution.zip' &&
      entries.includes('TNT.WAD');
    if (entries.length !== 1 && !evilution) return null;

    const entryName = evilution ? 'TNT.WAD' : entries[0];
    const details = execFileSync('zipinfo', ['-l', archivePath], {
      encoding: 'utf8', timeout: 5000, maxBuffer: 64 * 1024,
    });
    const line = details.split(/\r?\n/).map((value) => value.trim())
      .find((value) => value.endsWith(entryName));
    const match = line && line.match(/^[^\s]+\s+[^\s]+\s+[^\s]+\s+(\d+)\s+/);
    const size = match ? Number(match[1]) : NaN;
    if (!Number.isSafeInteger(size) || size <= 0 || size > maxBytes) return null;
    return { archivePath, entryName, size, extension: extension.slice(1) };
  } catch {
    return null;
  }
}

function escapeUnzipPattern(entryName) {
  return Array.from(entryName, (character) =>
    '*?[]'.includes(character) ? String.fromCharCode(92) + character : character).join('');
}

function streamPS5SingleRom(selected, response) {
  const child = spawn('unzip', ['-p', selected.archivePath,
    escapeUnzipPattern(selected.entryName)], {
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

module.exports = { resolvePS5SingleRom, streamPS5SingleRom, MAX_ROM_BYTES };
