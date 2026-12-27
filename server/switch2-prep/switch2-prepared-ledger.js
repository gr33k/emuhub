'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const HEX64 = /^[0-9a-f]{64}$/;
const HEX32 = /^[0-9a-f]{32}$/;
const TITLE_ID = /^[0-9A-F]{16}$/;
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const sourceId = name => name.match(/\[([0-9a-fA-F]{16})\]/)?.[1].toUpperCase() || null;
const safeName = name => typeof name === 'string' && name.length < 241 &&
  path.basename(name) === name && !name.includes('\\') && !name.includes('\0') && /\.nup$/i.test(name);
const statId = stat => ({ dev: String(stat.dev), ino: String(stat.ino),
  size: String(stat.size), mtimeNs: String(stat.mtimeNs), ctimeNs: String(stat.ctimeNs) });
const sameStat = (a, b) => a && b &&
  ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs'].every(key => a[key] === b[key]);
function smallFile(file, limit = 4096) {
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.isSymbolicLink() || st.size < 1 || st.size > limit)
    throw new Error('PREP_EVIDENCE_UNSAFE');
  return fs.readFileSync(file);
}
function lines(bytes) { return bytes.toString('ascii').trimEnd().split('\n'); }

function createLedger({ romsDir, ledgerFile, stageRoot, dataDir,
  mediaFile = path.join(path.dirname(ledgerFile), 'switch2-media-associations.json') }) {
  if (![romsDir, ledgerFile, stageRoot, dataDir, mediaFile].every(path.isAbsolute))
    throw new Error('absolute Switch 2 paths required');
  const root = path.join(romsDir, 'switch2');
  const assetCache = new Map();
  function validAsset(file, asset) {
    const stat = fs.lstatSync(file, { bigint: true });
    if (!stat.isFile() || stat.size !== BigInt(asset.bytes)) return false;
    const identity = statId(stat);
    const cached = assetCache.get(file);
    if (cached && cached.sha256 === asset.sha256 && sameStat(cached.stat, identity)) return true;
    const bytes = smallFile(file, 10 * 1024 * 1024);
    if (bytes.length !== asset.bytes || sha(bytes) !== asset.sha256 ||
        bytes.length < 24 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
        bytes.readUInt32BE(16) === 0 || bytes.readUInt32BE(20) === 0) return false;
    assetCache.set(file, { sha256: asset.sha256, stat: identity });
    if (assetCache.size > 64) assetCache.delete(assetCache.keys().next().value);
    return true;
  }
  function sourceStat(name) {
    if (!safeName(name)) throw new Error('SOURCE_UNSAFE');
    const stat = fs.lstatSync(path.join(root, name), { bigint: true });
    if (!stat.isFile() || stat.nlink !== 1n || stat.size <= 0n) throw new Error('SOURCE_CHANGED');
    return statId(stat);
  }
  function evidence(record) {
    if (!record || !safeName(record.sourceFile) || !TITLE_ID.test(record.titleId || '') ||
        sourceId(record.sourceFile) !== record.titleId || !HEX64.test(record.sourceSha256 || '') ||
        !HEX64.test(record.entryId || '') || !HEX64.test(record.catalogGeneration || '') ||
        !HEX64.test(record.layoutDigest || '') || !HEX64.test(record.ticketSha256 || '') ||
        !HEX64.test(record.verifiedSha256 || '') || !HEX32.test(record.jobId || '') ||
        typeof record.key !== 'string' || record.key.length > 240 ||
        sha(record.key + '\t' + record.sourceFile) !== record.entryId ||
        !sameStat(record.sourceStat, sourceStat(record.sourceFile))) throw new Error('PREP_LEDGER_STALE');
    const dir = path.join(stageRoot, record.jobId);
    if (!fs.lstatSync(dir).isDirectory()) throw new Error('PREP_STAGE_MISSING');
    const ticket = smallFile(path.join(dir, 'launch.txt'));
    const verified = smallFile(path.join(dir, 'verified.txt'));
    if (sha(ticket) !== record.ticketSha256 || sha(verified) !== record.verifiedSha256)
      throw new Error('PREP_EVIDENCE_CHANGED');
    const launch = lines(ticket), proof = lines(verified);
    if (launch.length < 12 || launch[0] !== 'EMUHUB-NS2-LAUNCH-2' ||
        launch[1] !== record.entryId || launch[2] !== record.catalogGeneration ||
        launch[3] !== record.sourceSha256 || launch[5] !== record.layoutDigest ||
        launch[8] !== record.titleId || !/^\d+$/.test(launch[9] || '') ||
        !/^[0-8]$/.test(launch[10] || '') || launch.length !== 12 + Number(launch[10]) ||
        !launch.slice(11, -1).every(id => TITLE_ID.test(id)) ||
        !/^[0-9a-f]{128}$/.test(launch.at(-1) || '') ||
        proof.length !== 10 || proof[0] !== 'EMUHUB-NUP-VERIFIED-1' ||
        proof[1] !== record.entryId || proof[2] !== record.catalogGeneration ||
        proof[3] !== record.sourceSha256 || proof[5] !== record.layoutDigest ||
        proof[4] !== launch[4] || proof[6] !== launch[6] || proof[7] !== launch[7] ||
        !/^\d+$/.test(proof[8] || '') || !/^\d+$/.test(proof[9] || '') ||
        Number(proof[8]) < 1 || Number(proof[9]) < 1)
      throw new Error('PREP_EVIDENCE_MISMATCH');
    return true;
  }
  function readReady() {
    let body;
    try { body = smallFile(ledgerFile, 65536); }
    catch { return []; }
    let saved;
    try { saved = JSON.parse(body); }
    catch { return []; }
    if (saved.schema !== 'emuhub.switch2.prepared-ledger.v1' || !Array.isArray(saved.rows) ||
        saved.rows.length > 64) return [];
    const seen = new Set();
    return saved.rows.filter(record => {
      if (seen.has(record?.titleId)) return false;
      try { evidence(record); seen.add(record.titleId); return true; }
      catch { return false; }
    });
  }
  function recordAuthorized(job, result) {
    if (!job || !result || result.launchAuthorized !== true ||
        !HEX64.test(result.receiptSha256 || '') || result.layoutDigest !== job.layoutDigest ||
        !HEX64.test(job.sourceSha256 || '') || !HEX32.test(job.id || ''))
      throw new Error('PREP_FINAL_RECEIPT_UNVERIFIED');
    const sourceFile = job.row?.source_file;
    const titleId = sourceId(sourceFile || '');
    if (!titleId) throw new Error('PREP_TITLE_ID_MISSING');
    const sourceStatNow = sourceStat(sourceFile);
    const stat = fs.lstatSync(path.join(root, sourceFile));
    if (stat.dev !== job.source.stat.dev || stat.ino !== job.source.stat.ino ||
        stat.size !== job.source.stat.size || stat.mtimeMs !== job.source.stat.mtimeMs ||
        stat.ctimeMs !== job.source.stat.ctimeMs) throw new Error('SOURCE_CHANGED');
    const names = fs.readdirSync(root, { withFileTypes: true }).filter(entry =>
      entry.isFile() && sourceId(entry.name) === titleId);
    if (names.length !== 1) throw new Error('ROOT_IDENTITY_NOT_UNIQUE');
    const dir = path.join(stageRoot, job.id);
    const verifiedSha256 = sha(smallFile(path.join(dir, 'verified.txt')));
    const record = { titleId, sourceFile, key: job.row.key,
      entryId: job.entryId, catalogGeneration: job.catalogGeneration,
      sourceSha256: job.sourceSha256, sourceStat: sourceStatNow,
      jobId: job.id, layoutDigest: result.layoutDigest,
      ticketSha256: result.receiptSha256, verifiedSha256 };
    evidence(record);
    const rows = readReady().filter(row => row.titleId !== titleId && row.sourceFile !== sourceFile);
    rows.push(record);
    const bytes = Buffer.from(JSON.stringify({ schema: 'emuhub.switch2.prepared-ledger.v1', rows }, null, 2) + '\n');
    if (bytes.length > 65536) throw new Error('PREP_LEDGER_FULL');
    const temporary = ledgerFile + '.' + process.pid + '.new';
    const fd = fs.openSync(temporary, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 0o600);
    try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    fs.renameSync(temporary, ledgerFile);
    const parent = fs.openSync(path.dirname(ledgerFile), fs.constants.O_RDONLY);
    try { fs.fsyncSync(parent); } finally { fs.closeSync(parent); }
    return record;
  }
  function mediaFor(record) {
    let saved;
    try { saved = JSON.parse(smallFile(mediaFile, 65536)); }
    catch { return null; }
    if (saved.schema !== 'emuhub.switch2.media-associations.v1' || !Array.isArray(saved.rows))
      return null;
    const matches = saved.rows.filter(row => row.titleId === record.titleId &&
      row.sourceSha256 === record.sourceSha256);
    if (matches.length !== 1) return null;
    const media = matches[0];
    if (media.scope !== 'exact-package' || !HEX64.test(media.provenanceSha256 || '') ||
        typeof media.provenanceFile !== 'string' || !path.isAbsolute(media.provenanceFile) ||
        typeof media.displayTitle !== 'string' || !media.displayTitle.trim() ||
        media.displayTitle.length > 120 || /[\x00-\x1f]/.test(media.displayTitle)) return null;
    try {
      const provenanceBytes = smallFile(media.provenanceFile, 65536);
      const proof = JSON.parse(provenanceBytes);
      if (sha(provenanceBytes) !== media.provenanceSha256 ||
          proof.scope !== 'exact-package' || proof.titleId !== record.titleId ||
          proof.sourceSha256 !== record.sourceSha256 ||
          proof.displayTitle !== media.displayTitle ||
          !['screenscraper-exact', 'verified-package-art', 'igdb-exact-switch2'].includes(proof.matchKind) ||
          (proof.matchKind === 'igdb-exact-switch2' && (
            proof.provider !== 'igdb' || proof.providerPlatform !== 'Nintendo Switch 2' ||
            !Number.isSafeInteger(proof.providerGameId) || proof.providerGameId < 1 ||
            proof.providerTitle !== media.displayTitle ||
            !['igdb', 'nintendo-official'].includes(proof.logoProvider) ||
            proof.backgroundProvider !== 'igdb')) ||
          proof.assets?.logoSha256 !== media.logo?.sha256 ||
          proof.assets?.backgroundSha256 !== media.background?.sha256) return null;
    } catch { return null; }
    for (const [folder, asset] of [['logos', media.logo], ['backgrounds', media.background]]) {
      if (!asset || !HEX64.test(asset.sha256 || '') || !Number.isSafeInteger(asset.bytes) ||
          asset.bytes < 1 || asset.bytes > 10 * 1024 * 1024) return null;
      try {
        const file = path.join(dataDir, 'switch2', folder, record.titleId + '.png');
        if (!validAsset(file, asset)) return null;
      } catch { return null; }
    }
    return media;
  }
  function publishedEntries() {
    return readReady().flatMap(record => {
      const media = mediaFor(record);
      if (!media) return [];
      return [{ key: record.titleId, title: media.displayTitle.trim(),
        source_file: record.sourceFile, media_key: record.titleId,
        logo_url: `/data/switch2/logos/${record.titleId}.png`,
        background_url: `/data/switch2/backgrounds/${record.titleId}.png`,
        title_id: record.titleId, rom_extension: '.nup', source_format: 'nup',
        preparation_status: 'ready', prepared_receipt_sha256: record.ticketSha256,
        source_sha256: record.sourceSha256, media_provenance_sha256: media.provenanceSha256,
        has_logo: true, has_back: true }];
    });
  }
  return { readReady, recordAuthorized, mediaFor, publishedEntries };
}
module.exports = { createLedger };
