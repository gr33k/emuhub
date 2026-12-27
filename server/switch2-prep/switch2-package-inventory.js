'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { listExtractedCandidates } = require('./switch2-extracted-admission');
const { verifyNupForMedia } = require('./switch2-auto-media');

const BETA_STATUS_FILE = process.env.SWITCH2_PS5_BETA_STATUS_FILE || '/config/switch2-ps5-beta-status.json';
const BETA_STATES = new Set(['base-verified:base-gameplay-pass', 'base-verified:white-scene-fail', 'shards-pending:not-ready']);

function readBetaStatus(file, packages, root) {
  let saved;
  try {
    saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return new Map();
  }
  if (saved.schema !== 'emuhub.switch2.ps5-beta-status.v1' || !Array.isArray(saved.packages) ||
      saved.packages.length > packages.length) return new Map();
  const byName = new Map();
  for (const item of saved.packages) {
    if (typeof item.sourceFile !== 'string' || byName.has(item.sourceFile) ||
        !packages.some(pkg => pkg.sourceFile === item.sourceFile) ||
        !/\[[0-9a-fA-F]{16}\]/.test(item.sourceFile) ||
        !BETA_STATES.has(`${item.preparation}:${item.launch}`) ||
        !/^[a-f0-9]{64}$/.test(item.evidenceReceiptSha256 || '') ||
        (item.displayTitle !== undefined &&
         (typeof item.displayTitle !== 'string' || item.displayTitle.length > 120 ||
          /[\x00-\x1f]/.test(item.displayTitle))) ||
        typeof item.asOfUtc !== 'string') return new Map();
    let source;
    try {
      source = fs.lstatSync(path.join(root, item.sourceFile), { bigint: true });
    } catch {
      return new Map();
    }
    if (!source.isFile() || source.size.toString() !== item.sourceBytes ||
        source.ino.toString() !== item.sourceInode ||
        source.mtimeNs.toString() !== item.sourceMtimeNs) return new Map();
    if (packages.find(pkg => pkg.sourceFile === item.sourceFile).duplicateTitleId) continue;
    byName.set(item.sourceFile, {
      preparation: item.preparation,
      launch: item.launch,
      asOfUtc: item.asOfUtc,
      evidenceReceiptSha256: item.evidenceReceiptSha256,
      ...(item.displayTitle ? { displayTitle: item.displayTitle } : {}),
    });
  }
  return byName;
}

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

function listSwitch2SourceFolders(romsDir) {
  const root = path.join(romsDir, 'switch2');
  let candidates;
  try { candidates = listExtractedCandidates(root); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  return candidates.map(row => ({
    folder: row.folder,
    archiveCount: row.archiveCount || 0,
    candidateCount: row.state === 'direct-extracted-candidate' ? 1 : 0,
    sourceType: row.state,
    titleId: row.titleId || null,
    layout: row.layout || null,
    updateVersions: row.updateVersions || [],
    playable: false,
  })).sort((a,b) => a.folder.localeCompare(b.folder));
}

function switch2PreparationEntries(romsDir, normalizeTitle = title => title) {
  const packages = listSwitch2RootNups(romsDir);
  const stemCounts = new Map();
  for (const item of packages) stemCounts.set(item.title.toLowerCase(),
    (stemCounts.get(item.title.toLowerCase()) || 0) + 1);
  return packages.filter(item => item.titleId && !item.duplicateTitleId).map(item => ({
    key: stemCounts.get(item.title.toLowerCase()) === 1 ? item.title :
      `${item.title}__${crypto.createHash('sha256').update(item.sourceFile).digest('hex').slice(0, 12)}`,
    title: normalizeTitle(item.title), source_file: item.sourceFile,
    source_format: 'nup', rom_extension: '.nup',
    preparation_status: 'required',
  }));
}

function switch2PublishedEntries(romsDir, ledger) {
  if (!ledger) return [];
  const packages = listSwitch2RootNups(romsDir);
  const eligible = new Set(packages.filter(item => item.titleId && !item.duplicateTitleId)
    .map(item => item.sourceFile));
  return ledger.publishedEntries().filter(item => eligible.has(item.source_file));
}

function withSwitch2RootNups(scanData, romsDir, betaStatusFile = BETA_STATUS_FILE, ledger = null, referenceStatus = null) {
  if (!Array.isArray(scanData.results)) return scanData;
  const packages = listSwitch2RootNups(romsDir);
  const sourceFolders = listSwitch2SourceFolders(romsDir);
  const beta = readBetaStatus(betaStatusFile, packages, path.join(romsDir, 'switch2'));
  const ready = new Map(ledger?.readReady().map(row => [row.sourceFile, row]) || []);
  const references = new Map((referenceStatus?.recorded() || []).map(row => [row.sourceFile, row]));
  return {
    ...scanData,
    results: scanData.results.map(entry => entry.systemId === 'switch2'
      ? { ...entry, archiveCount: packages.length, packages: packages.map(item => ({
          ...item, sourceValidation: validateRootNup(item, path.join(romsDir, 'switch2')),
          ...(beta.has(item.sourceFile) ? { ps5Beta: beta.get(item.sourceFile) } : {}),
          ...(item.duplicateTitleId || !references.has(item.sourceFile) ||
              references.get(item.sourceFile).titleId !== item.titleId ? {} : {
            contentReference: references.get(item.sourceFile),
          }),
          ...(item.duplicateTitleId || !ready.has(item.sourceFile) ? {} : {
            nasPrepared: { state: 'ready', receiptSha256: ready.get(item.sourceFile).receiptSha256,
              sourceSha256: ready.get(item.sourceFile).sourceSha256,
              media: ledger.mediaFor(ready.get(item.sourceFile)) ? 'ready' : 'pending' },
          }),
        })), sourceFolders }
      : entry),
  };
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

module.exports = { listSwitch2RootNups, listSwitch2SourceFolders,
  switch2PreparationEntries, switch2PublishedEntries, withSwitch2RootNups, readBetaStatus, validateRootNup };
