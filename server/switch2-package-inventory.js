'use strict';
const fs = require('fs');
const path = require('path');
const { verifyNupForMedia } = require('./switch2-auto-media');

function listSwitch2RootNups(romsDir) {
  let entries;
  try {
    entries = fs.readdirSync(path.join(romsDir, 'switch2'), { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const packages = entries
    .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.nup'))
    .map(entry => ({
      sourceFile: entry.name,
      title: entry.name.slice(0, -4),
      titleId: entry.name.match(/\[([0-9a-fA-F]{16})\]/)?.[1].toUpperCase() || null,
      preparation: 'nup-only',
      launch: 'not-launchable',
    }))
    .sort((a, b) => a.sourceFile.localeCompare(b.sourceFile));
  const counts = new Map();
  for (const item of packages) if (item.titleId)
    counts.set(item.titleId, (counts.get(item.titleId) || 0) + 1);
  return packages.map(item => ({ ...item,
    duplicateTitleId: !!item.titleId && counts.get(item.titleId) > 1,
  }));
}

function listSwitch2NupMediaCandidates(romsDir) {
  return listSwitch2RootNups(romsDir).flatMap(item => {
    const suffix = /\s*\[([a-f0-9]{16})\](?:\s*\[v\d+\])*\s*$/i.exec(item.title);
    if (!suffix || suffix[1].toUpperCase() !== item.titleId) return [];
    // Remove dump tags, not edition names. This is a search hint, not a title receipt.
    const query = item.title.slice(0, suffix.index).trim()
      .replace(/\s+(?:Nintendo\s+)?Switch\s*2$/i, '').trim();
    if (!query) return [];
    return [{
      titleId: item.titleId,
      sourceFile: item.sourceFile,
      query,
      sourceVariants: [],
      preparation: item.duplicateTitleId ? 'duplicate-title-id' : 'nup-only',
      associationStatus: 'inventory-only',
      mediaReady: false,
    }];
  });
}

function validateRootNup(item, root) {
  if (!item.titleId || item.duplicateTitleId) return { state: 'invalid', reason: 'TITLE_ID_INVALID' };
  try {
    const source = fs.lstatSync(path.join(root, item.sourceFile), { bigint: true });
    const sourceStat = Object.fromEntries(['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs']
      .map(key => [key, String(source[key])]));
    const verified = verifyNupForMedia({ ...item, sourceType: 'root-nup-inventory',
      query: item.title, sourceStat }, root);
    return { state: 'valid', packageCount: verified.packageCount };
  } catch (error) {
    const reason = String(error?.message || 'NUP_CHECK_FAILED');
    return { state: 'invalid', reason: /^NUP_[A-Z_]+$/.test(reason) ? reason : 'NUP_CHECK_FAILED' };
  }
}

function withSwitch2RootNups(scanData, romsDir) {
  if (!Array.isArray(scanData.results)) return scanData;
  const packages = listSwitch2RootNups(romsDir);
  return {
    ...scanData,
    results: scanData.results.map(entry => entry.systemId === 'switch2'
      ? { ...entry, archiveCount: packages.length, packages: packages.map(item => ({
          ...item, sourceValidation: validateRootNup(item, path.join(romsDir, 'switch2')),
        })) }
      : entry),
  };
}

module.exports = { listSwitch2RootNups, listSwitch2NupMediaCandidates, withSwitch2RootNups, validateRootNup };
