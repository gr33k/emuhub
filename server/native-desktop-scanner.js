'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const MAX_ROOT_ENTRIES = 4096;
const MAX_TITLE_FILES = 32;

function listEntries(directory) {
  try {
    return fs.readdirSync(directory, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

function parseVitaParamSfo(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 20 || buffer.readUInt32LE(0) !== 0x46535000) return null;
  const keysOffset = buffer.readUInt32LE(8);
  const dataOffset = buffer.readUInt32LE(12);
  const count = buffer.readUInt32LE(16);
  if (count > 128 || 20 + count * 16 > buffer.length || keysOffset >= buffer.length || dataOffset >= buffer.length) return null;
  const values = {};
  for (let index = 0; index < count; index += 1) {
    const record = 20 + index * 16;
    const keyStart = keysOffset + buffer.readUInt16LE(record);
    const valueLength = buffer.readUInt32LE(record + 4);
    const valueStart = dataOffset + buffer.readUInt32LE(record + 12);
    if (keyStart >= buffer.length || valueLength > 1024 || valueStart + valueLength > buffer.length) continue;
    const keyEnd = buffer.indexOf(0, keyStart);
    if (keyEnd < 0 || keyEnd - keyStart > 64) continue;
    const key = buffer.toString('utf8', keyStart, keyEnd);
    if (!['TITLE', 'STITLE', 'TITLE_ID'].includes(key)) continue;
    values[key] = buffer.toString('utf8', valueStart, valueStart + valueLength)
      .split('\0')[0].replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const titleId = String(values.TITLE_ID || '').toUpperCase();
  if (!/^[A-Z]{4}\d{5}$/.test(titleId)) return null;
  return { titleId, title: String(values.TITLE || values.STITLE || '').slice(0, 240) };
}

function readVitaMetadata(filePath) {
  try {
    const data = execFileSync('unzip', ['-p', filePath, 'sce_sys/param.sfo'], {
      timeout: 2000, maxBuffer: 64 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
    });
    return parseVitaParamSfo(data);
  } catch {
    return null;
  }
}

function gameEntry(relativeFile, core, metadata = null) {
  const basename = path.basename(relativeFile, path.extname(relativeFile));
  const title = metadata?.title || basename.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    key: title,
    title,
    source_file: relativeFile.split(path.sep).join('/'),
    rom_extension: path.extname(relativeFile).toLowerCase(),
    preferred_core: core,
    ...(metadata?.titleId ? { vita_title_id: metadata.titleId } : {}),
  };
}

function scanNativeDesktopEntries(romDir, systemId) {
  if (systemId !== 'wiiu' && systemId !== 'vita') {
    throw new Error(`Unsupported native desktop scan: ${systemId}`);
  }
  const rootEntries = listEntries(romDir);
  const entries = [];
  const seen = new Set();
  const warnings = [];
  const extension = systemId === 'wiiu' ? '.wua' : '.vpk';
  const core = systemId === 'wiiu' ? 'cemu' : 'vita3k';
  let truncated = rootEntries.length > MAX_ROOT_ENTRIES;

  function add(relativeFile) {
    const metadata = systemId === 'vita' ? readVitaMetadata(path.join(romDir, relativeFile)) : null;
    if (systemId === 'vita' && !metadata) {
      warnings.push(`Skipped Vita package without valid game metadata: ${relativeFile}`);
      return;
    }
    const entry = gameEntry(relativeFile, core, metadata);
    const key = entry.key.toLowerCase();
    if (seen.has(key)) {
      entry.key = metadata?.titleId ? `${entry.title} (${metadata.titleId})` : `${entry.title} (${path.basename(relativeFile)})`;
    }
    seen.add(entry.key.toLowerCase());
    entries.push(entry);
  }

  for (const rootEntry of rootEntries.slice(0, MAX_ROOT_ENTRIES)) {
    if (rootEntry.name.startsWith('.')) continue;
    if (rootEntry.isFile() && path.extname(rootEntry.name).toLowerCase() === extension) {
      add(rootEntry.name);
      continue;
    }
    if (systemId !== 'wiiu' || !rootEntry.isDirectory()) continue;
    if (/\((?:dlc|update)\)/i.test(rootEntry.name)) continue;
    const titleFiles = listEntries(path.join(romDir, rootEntry.name));
    if (titleFiles.length > MAX_TITLE_FILES) {
      truncated = true;
      warnings.push(`Skipped oversized title folder: ${rootEntry.name}`);
      continue;
    }
    for (const file of titleFiles) {
      if (!file.isFile() || path.extname(file.name).toLowerCase() !== extension) continue;
      if (/\((?:dlc|update)\)/i.test(file.name)) continue;
      add(path.join(rootEntry.name, file.name));
    }
  }

  if (systemId === 'vita') {
    const prepared = scanPreparedVitaEntries(romDir);
    entries.push(...prepared.entries);
    warnings.push(...prepared.warnings);
    truncated = truncated || prepared.truncated;
  }
  return { entries, truncated, warnings };
}

// Prepared NoNpDrm-style ZIPs are selected only from the dedicated Vita folder.
// Inspect only archive names and param.sfo; never read work.bin or game payload.
function scanPreparedVitaEntries(romDir) {
  const prepared = path.join(romDir, 'Vita3K-Ready');
  const directoryEntries = listEntries(prepared);
  const entries = [];
  const warnings = [];
  const seenIds = new Set();
  const truncated = directoryEntries.length > MAX_ROOT_ENTRIES;
  for (const file of directoryEntries.slice(0, MAX_ROOT_ENTRIES)) {
    if (!file.isFile() || !/^([A-Z]{4}\d{5})\.zip$/i.test(file.name)) continue;
    const filenameId = file.name.slice(0, -4).toUpperCase();
    const source = path.join(prepared, file.name);
    let members;
    try {
      members = execFileSync('unzip', ['-Z', '-1', source], {
        timeout: 3000, maxBuffer: 256 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
      }).toString('utf8').split('\n').filter(Boolean);
    } catch {
      warnings.push(`Skipped prepared Vita ZIP with unreadable bounded member list: ${file.name}`);
      continue;
    }
    const names = new Set(members);
    if (members.length > 8192 || names.size !== members.length ||
        members.some((name) => name.startsWith('/') || name.split('/').includes('..')) ||
        !names.has('eboot.bin') || !names.has('sce_sys/param.sfo') ||
        !names.has('sce_sys/package/work.bin') ||
        names.has('sce_module/steroid.suprx')) {
      warnings.push(`Skipped prepared Vita ZIP without safe non-Vitamin root layout: ${file.name}`);
      continue;
    }
    const metadata = readVitaMetadata(source);
    if (!metadata || metadata.titleId !== filenameId || seenIds.has(filenameId)) {
      warnings.push(`Skipped prepared Vita ZIP with mismatched/duplicate title ID: ${file.name}`);
      continue;
    }
    seenIds.add(filenameId);
    const relative = `Vita3K-Ready/${file.name}`;
    entries.push({ ...gameEntry(relative, 'vita3k', metadata),
      key: `vita:${filenameId}`, vita_package_format: 'prepared-nonvitamin-zip' });
  }
  return { entries, truncated, warnings };
}

module.exports = { MAX_ROOT_ENTRIES, parseVitaParamSfo, scanNativeDesktopEntries, scanPreparedVitaEntries };
