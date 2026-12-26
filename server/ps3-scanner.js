'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_PS3_GAME_DIRECTORIES = 4096;
const PS3_TITLE_ID_PATTERN = /^[A-Z]{4}\d{5}$/i;

function normalizeRelativePath(value) {
  return String(value || '').split(path.sep).join('/');
}

function parsePS3GameDirectoryName(directoryName) {
  const value = String(directoryName || '').trim();
  const bracketed = value.match(/^([A-Z]{4}\d{5})-\[(.+)]$/i);
  const prefixed = value.match(/^([A-Z]{4}\d{5})[-_ ]+(.+)$/i);
  const titleId = String(bracketed?.[1] || prefixed?.[1] || '').toUpperCase();
  const rawTitle = String(bracketed?.[2] || prefixed?.[2] || value)
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    titleId: PS3_TITLE_ID_PATTERN.test(titleId) ? titleId : '',
    title: rawTitle || value || 'PlayStation 3 Game',
  };
}

function listDirectories(directoryPath) {
  try {
    return fs.readdirSync(directoryPath, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

function listPS3IsoFiles(romDir) {
  const isoDir = path.join(romDir, 'PS3ISO');
  try {
    return fs.readdirSync(isoDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && path.extname(entry.name).toLowerCase() === '.iso')
      .map((entry) => normalizeRelativePath(path.join('PS3ISO', entry.name)))
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

function scanPS3LaunchEntries(romDir) {
  const gamesDir = path.join(romDir, 'GAMES');
  const directoryNames = listDirectories(gamesDir);
  const entries = [];
  const usedKeys = new Set();

  for (const directoryName of directoryNames.slice(0, MAX_PS3_GAME_DIRECTORIES)) {
    const gameRoot = path.join(gamesDir, directoryName);
    const ebootPath = path.join(gameRoot, 'PS3_GAME', 'USRDIR', 'EBOOT.BIN');
    if (!fs.existsSync(ebootPath)) continue;

    const parsed = parsePS3GameDirectoryName(directoryName);
    let key = parsed.title;
    if (usedKeys.has(key.toLowerCase())) {
      key = parsed.titleId ? `${parsed.title} (${parsed.titleId})` : `${parsed.title} (${directoryName})`;
    }
    usedKeys.add(key.toLowerCase());

    const relativeGameRoot = normalizeRelativePath(path.relative(romDir, gameRoot));
    const relativeEboot = normalizeRelativePath(path.relative(romDir, ebootPath));
    const paramSfoPath = path.join(gameRoot, 'PS3_GAME', 'PARAM.SFO');

    entries.push({
      key,
      title: parsed.title,
      source_file: relativeEboot,
      rom_extension: '.ps3dir',
      preferred_core: 'rpcs3',
      ps3_content_type: 'folder',
      ps3_content_root: relativeGameRoot,
      ps3_title_id: parsed.titleId || undefined,
      ps3_param_sfo: fs.existsSync(paramSfoPath)
        ? normalizeRelativePath(path.relative(romDir, paramSfoPath))
        : undefined,
    });
  }

  return {
    entries,
    ignoredIsoFiles: listPS3IsoFiles(romDir),
    truncated: directoryNames.length > MAX_PS3_GAME_DIRECTORIES,
  };
}

module.exports = {
  MAX_PS3_GAME_DIRECTORIES,
  parsePS3GameDirectoryName,
  scanPS3LaunchEntries,
};
