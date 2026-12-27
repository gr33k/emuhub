'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createLedger: createArtLedger } = require('./switch2-prepared-ledger');

const SHA = /^[a-f0-9]{64}$/;
const ID = /^[A-F0-9]{16}$/;
const RESERVE = 32n * 1024n ** 3n;
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const code = name => Object.assign(new Error(name), { code: name });
const identity = s => Object.fromEntries(['dev','ino','size','mtimeNs','ctimeNs'].map(k => [k, String(s[k])]));
const same = (a,b) => a && b && Object.keys(a).every(k => a[k] === b[k]);
const titleId = name => {
  if (typeof name !== 'string' || !/\.nup$/i.test(name)) return null;
  const ids = [...name.matchAll(/\[([A-Fa-f0-9]{16})\]/g)];
  return ids.length === 1 ? ids[0][1].toUpperCase() : null;
};
const safeName = name => typeof name === 'string' && name.length <= 240 &&
  name === path.basename(name) && !/[\\\0]/.test(name) && titleId(name);
const safeRelative = name => typeof name === 'string' && name.length <= 1024 &&
  name.split('/').every(p => p && p !== '.' && p !== '..' && p.length <= 255 && !/[\\\0-\x1f]/.test(p));
const fsyncDir = dir => { const fd = fs.openSync(dir, 'r'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); } };
function atomic(file, bytes) {
  const tmp = file + '.' + crypto.randomBytes(8).toString('hex') + '.tmp';
  const fd = fs.openSync(tmp, 'wx', 0o600);
  try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { fs.renameSync(tmp, file); fsyncDir(path.dirname(file)); }
  catch (e) { try { fs.unlinkSync(tmp); } catch {} throw e; }
}
function source(root, name) {
  if (!safeName(name)) throw code('SOURCE_UNSAFE');
  const file = path.join(root, name);
  const st = fs.lstatSync(file, { bigint: true });
  if (!st.isFile() || st.nlink !== 1n || st.size <= 0n) throw code('SOURCE_CHANGED');
  return { file, stat: identity(st) };
}
async function hashFile(file, expectedStat, cancelled = () => false, ioGate = async () => {}) {
  const h = crypto.createHash('sha256');
  const fd = await fs.promises.open(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    if (expectedStat && !same(expectedStat, identity(await fd.stat({ bigint: true })))) throw code('SOURCE_CHANGED');
    let bytes = 0;
    for await (const chunk of fd.createReadStream({ highWaterMark: 1024 * 1024, autoClose: false })) {
      if (cancelled()) throw code('CANCELLED');
      h.update(chunk); bytes += chunk.length;
      if (bytes % (32 * 1024 * 1024) < chunk.length) await ioGate();
    }
    if (expectedStat && !same(expectedStat, identity(await fd.stat({ bigint: true })))) throw code('SOURCE_CHANGED');
    return { sha256: h.digest('hex'), bytes };
  } finally { await fd.close(); }
}
const MAX_BASE_FILES = 200000;
const MAX_TREE_ENTRIES = 260000;
const MAX_RECEIPT_BYTES = 96 * 1024 * 1024;
function walk(dir, limit = MAX_TREE_ENTRIES) {
  const files = [], stack = [''];
  while (stack.length) {
    const rel = stack.pop();
    for (const item of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const child = rel ? rel + '/' + item.name : item.name;
      if (!safeRelative(child) || files.length + stack.length >= limit) throw code('LAYOUT_UNSAFE');
      const st = fs.lstatSync(path.join(dir, child), { bigint: true });
      if (st.isSymbolicLink() || (st.isFile() && st.nlink !== 1n)) throw code('LAYOUT_UNSAFE');
      if (st.isDirectory()) stack.push(child);
      else if (st.isFile()) files.push(child);
      else throw code('LAYOUT_UNSAFE');
    }
  }
  return files.sort();
}
async function inspectLayout(dir, expected = null, ioGate = async () => {}) {
  const names = walk(dir).filter(p => p !== 'receipt.json');
  if (!names.includes('exefs/main')) throw code('LAYOUT_UNSUPPORTED');
  if (expected && (names.length !== expected.length || names.some((n,i) => n !== expected[i].path))) throw code('LAYOUT_CHANGED');
  const files = [];
  for (const name of names) {
    const file = path.join(dir, name);
    const st = fs.lstatSync(file, { bigint: true });
    if (!st.isFile() || st.nlink !== 1n) throw code('LAYOUT_UNSAFE');
    const hashed = await hashFile(file, null, () => false, ioGate);
    if (hashed.bytes !== Number(st.size)) throw code('LAYOUT_CHANGED');
    const row = { path: name, bytes: hashed.bytes, sha256: hashed.sha256, outputStat: identity(st) };
    if (expected && JSON.stringify(row) !== JSON.stringify(expected[files.length])) throw code('LAYOUT_CHANGED');
    files.push(row);
  }
  return { files, layoutDigest: sha(Buffer.from(JSON.stringify(files.map(({ path, bytes, sha256 }) =>
    ({ path, bytes, sha256 }))))) };
}

async function defaultIoGate() {
  const start = Date.now();
  while (true) {
    const pressure = await fs.promises.readFile('/proc/pressure/io', 'utf8');
    const line = pressure.split('\n').find(x => x.startsWith('full ')) || '';
    const values = ['avg10', 'avg60', 'avg300'].map(key =>
      Number(line.match(new RegExp(key + '=([0-9.]+)'))?.[1]));
    if (values.some(value => !Number.isFinite(value))) throw code('IO_PRESSURE_UNKNOWN');
    if (values.every(value => value <= 3)) return;
    if (Date.now() - start > 600000) throw code('IO_PRESSURE_TIMEOUT');
    await new Promise(resolve => setTimeout(resolve, 10000));
  }
}

function createNasPrepared({ romsDir, preparedRoot, dataDir, mediaFile,
  converter = null, reserveBytes = RESERVE, statfs = fs.statfsSync,
  scanEntries, sourceRoot = path.join(romsDir, 'switch2'), launchProof = null,
  ioGate = defaultIoGate, expectedSourceSha256 = null, now = Date.now, schedule = setImmediate }) {
  if (![romsDir, preparedRoot, dataDir, mediaFile].every(path.isAbsolute) ||
      typeof scanEntries !== 'function' || typeof reserveBytes !== 'bigint') throw new Error('invalid paths or scanner');
  const root = sourceRoot;
  const art = createArtLedger({ romsDir, ledgerFile: path.join(preparedRoot, '.unused-ledger'),
    stageRoot: preparedRoot, dataDir, mediaFile });
  const jobs = new Map(), active = new Map();
  function capability() {
    return converter && converter.qualified === true &&
      typeof converter.plan === 'function' && typeof converter.prepare === 'function'
      ? { enabled: true, reason: '' } : { enabled: false, reason: 'NAS_NUP_CONVERTER_UNAVAILABLE' };
  }
  function outputName(id, sourceSha256) { return `${id}-${sourceSha256}`; }
  function checkSource(record) {
    const s = source(root, record.sourceFile);
    if (!same(s.stat, record.sourceStat)) throw code('SOURCE_CHANGED');
    const roots = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isFile() && titleId(d.name) === record.titleId);
    if (roots.length !== 1) throw code('ROOT_IDENTITY_NOT_UNIQUE');
    return s;
  }
  async function validate(record, full = true) {
    if (!record || record.schema !== 'emuhub.switch2.nas-content.v1' || !ID.test(record.titleId || '') ||
        !safeName(record.sourceFile) || titleId(record.sourceFile) !== record.titleId ||
        !SHA.test(record.sourceSha256 || '') || !SHA.test(record.layoutDigest || '') ||
        record.format !== 'extracted-dir' || record.contentSelection !== 'base-only' ||
        !SHA.test(record.tocSha256 || '') || record.verifiedPackageIdentity?.titleId !== record.titleId ||
        !SHA.test(record.verifiedPackageIdentity?.evidenceSha256 || '') ||
        !Array.isArray(record.files) || record.files.length > MAX_BASE_FILES ||
        record.outputName !== outputName(record.titleId, record.sourceSha256)) throw code('RECEIPT_INVALID');
    checkSource(record);
    const dir = path.join(preparedRoot, record.outputName);
    if (!fs.lstatSync(dir).isDirectory()) throw code('OUTPUT_MISSING');
    if (full) {
      const actualSource = await hashFile(path.join(root, record.sourceFile), record.sourceStat, () => false, ioGate);
      if (actualSource.sha256 !== record.sourceSha256) throw code('SOURCE_CHANGED');
      const layout = await inspectLayout(dir, record.files, ioGate);
      if (layout.layoutDigest !== record.layoutDigest) throw code('LAYOUT_CHANGED');
    } else {
      const names = walk(dir).filter(p => p !== 'receipt.json');
      if (names.length !== record.files.length || names.some((n,i) => n !== record.files[i].path)) throw code('LAYOUT_CHANGED');
      for (const row of record.files) {
        const st = fs.lstatSync(path.join(dir, row.path), { bigint: true });
        if (!st.isFile() || st.nlink !== 1n || st.size !== BigInt(row.bytes) ||
            !same(identity(st), row.outputStat)) throw code('LAYOUT_CHANGED');
      }
    }
    return true;
  }
  function readReady() {
    let names;
    try { names = fs.readdirSync(preparedRoot).filter(n => /^[A-F0-9]{16}-[a-f0-9]{64}$/.test(n)).slice(0, 65); }
    catch { return []; }
    if (names.length > 64) return [];
    const rows = [];
    for (const name of names) {
      try {
        const file = path.join(preparedRoot, name, 'receipt.json');
        const st = fs.lstatSync(file);
        if (!st.isFile() || st.size > MAX_RECEIPT_BYTES) continue;
        const bytes = fs.readFileSync(file);
        const record = JSON.parse(bytes);
        if (record.outputName !== name || record.outputName !== outputName(record.titleId, record.sourceSha256) ||
            titleId(record.sourceFile || '') !== record.titleId) continue;
        // Synchronous shallow gate for scanner; client transfer calls validate(full).
        checkSource(record);
        if (!Array.isArray(record.files) || record.files.length > MAX_BASE_FILES) continue;
        // Large trees must be deeply checked by manifest()/validate() before transfer.
        // Never walk 185,999 Zelda files on every Admin catalog/media poll.
        if (record.files.length > 100000) {
          record.largeNeedsDeepValidation = true;
          record.receiptSha256 = sha(bytes);
          rows.push(record);
          continue;
        }
        const paths = walk(path.join(preparedRoot, name)).filter(p => p !== 'receipt.json');
        if (record.schema !== 'emuhub.switch2.nas-content.v1' || record.format !== 'extracted-dir' ||
            record.contentSelection !== 'base-only' || !SHA.test(record.tocSha256 || '') ||
            record.verifiedPackageIdentity?.titleId !== record.titleId ||
            !SHA.test(record.verifiedPackageIdentity?.evidenceSha256 || '') ||
            !SHA.test(record.layoutDigest || '') || !SHA.test(record.sourceSha256 || '') ||
            !Array.isArray(record.files) || paths.length !== record.files.length ||
            paths.some((p,i) => p !== record.files[i].path)) continue;
        for (const row of record.files) {
          const stat = fs.lstatSync(path.join(preparedRoot, name, row.path), { bigint: true });
          if (!stat.isFile() || stat.nlink !== 1n || stat.size !== BigInt(row.bytes) ||
              !same(identity(stat), row.outputStat)) throw code('LAYOUT_CHANGED');
        }
        record.receiptSha256 = sha(bytes);
        rows.push(record);
      } catch {}
    }
    const seen = new Set();
    return rows.filter(r => { if (seen.has(r.titleId)) return false; seen.add(r.titleId); return true; });
  }
  function mediaFor(record) { return art.mediaFor(record); }
  function contentEntries() {
    return readReady().flatMap(r => {
      const media = mediaFor(r);
      if (r.largeNeedsDeepValidation || !media ||
          r.verifiedPackageIdentity.displayTitle !== media.displayTitle) return [];
      return [{ key: r.titleId, title: media.displayTitle, source_file: r.sourceFile,
        source_format: 'extracted-dir', rom_extension: '.dir', title_id: r.titleId,
        preparation_status: 'ready', prepared_receipt_sha256: r.receiptSha256,
        source_sha256: r.sourceSha256, layout_digest: r.layoutDigest,
        prepared_manifest_url: `/api/remote/switch2/prepared/${r.titleId}/manifest`,
        media_key: r.titleId, logo_url: `/data/switch2/logos/${r.titleId}.png`,
        background_url: `/data/switch2/backgrounds/${r.titleId}.png`,
        media_provenance_sha256: media.provenanceSha256, has_logo: true, has_back: true }];
    });
  }
  function publishedEntries() {
    return typeof launchProof === 'function'
      ? contentEntries().filter(row => launchProof(row) === true) : [];
  }
  function planSpace(requiredBytes) {
    if (typeof requiredBytes !== 'bigint' || requiredBytes <= 0n) throw code('OUTPUT_BUDGET_UNKNOWN');
    const outputStat = fs.lstatSync(preparedRoot);
    if (!outputStat.isDirectory() || outputStat.isSymbolicLink()) throw code('OUTPUT_ROOT_UNSAFE');
    const actualOutput = fs.realpathSync(preparedRoot);
    const actualSource = fs.realpathSync(root);
    if (actualOutput === actualSource || actualOutput.startsWith(actualSource + path.sep))
      throw code('OUTPUT_ROOT_OVERLAPS_SOURCE');
    const st = statfs(preparedRoot, { bigint: true });
    const available = st.bavail * st.bsize;
    if (available < requiredBytes + reserveBytes) throw code('NO_SPACE');
    return { available: String(available), required: String(requiredBytes), reserve: String(reserveBytes) };
  }
  function start(sourceFile, actor) {
    if (!actor) throw code('UNAUTHORIZED');
    if (!capability().enabled) throw code('NAS_NUP_CONVERTER_UNAVAILABLE');
    const rows = scanEntries().filter(r => r.source_file === sourceFile && r.source_format === 'nup');
    if (rows.length !== 1) throw code('SCANNER_IDENTITY_MISMATCH');
    const s = source(root, sourceFile), id = titleId(sourceFile);
    if (fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isFile() && titleId(d.name) === id).length !== 1)
      throw code('ROOT_IDENTITY_NOT_UNIQUE');
    if (readReady().some(r => r.sourceFile === sourceFile)) throw code('ALREADY_PREPARED');
    if (active.has(id)) {
      const existing = jobs.get(active.get(id));
      if (existing.actor !== actor) throw code('PREPARATION_BUSY');
      return existing;
    }
    const job = { id: crypto.randomBytes(16).toString('hex'), actor, sourceFile,
      titleId: id, key: rows[0].key, sourceStat: s.stat, state: 'queued', progress: 0, error: '',
      created: now(), cancel: false };
    jobs.set(job.id, job); active.set(id, job.id);
    schedule(() => { void run(job); });
    return job;
  }
  async function run(job) {
    let tmp = null;
    try {
      if (job.cancel) throw code('CANCELLED');
      const s = source(root, job.sourceFile);
      if (!same(s.stat, job.sourceStat)) throw code('SOURCE_CHANGED');
      // The converter must provide an upper bound before source hashing or allocation.
      if (BigInt(s.stat.size) > 1024n * 1024n) await ioGate();
      const plan = await converter.plan({ source: s.file, sourceStat: s.stat, titleId: job.titleId });
      if (plan?.format !== 'extracted-dir' || plan.selection !== 'base-only' ||
          !SHA.test(plan.tocSha256 || '') || !Number.isSafeInteger(plan.maxOutputBytes) || plan.maxOutputBytes <= 0)
        throw code('OUTPUT_BUDGET_UNKNOWN');
      planSpace(BigInt(plan.maxOutputBytes));
      job.state = 'hashing';
      const hashed = await hashFile(s.file, s.stat, () => job.cancel, ioGate);
      if (expectedSourceSha256 && hashed.sha256 !== expectedSourceSha256) throw code('SOURCE_HASH_MISMATCH');
      if (!same(source(root, job.sourceFile).stat, s.stat)) throw code('SOURCE_CHANGED');
      const name = outputName(job.titleId, hashed.sha256);
      const existing = readReady().find(r => r.outputName === name);
      if (existing) { job.state = 'ready'; job.receiptSha256 = existing.receiptSha256; return; }
      if (job.cancel) throw code('CANCELLED');
      planSpace(BigInt(plan.maxOutputBytes));
      tmp = path.join(preparedRoot, `.${job.id}.tmp`);
      fs.mkdirSync(tmp, { mode: 0o700 });
      job.state = 'converting';
      const converted = await converter.prepare({ source: s.file, output: tmp, plan, sourceSha256: hashed.sha256,
        titleId: job.titleId, cancelled: () => job.cancel });
      if (job.cancel) throw code('CANCELLED');
      if (converted?.verifiedTitleId !== job.titleId || !SHA.test(converted.identityEvidenceSha256 || '') ||
          converted.selection !== plan.selection || converted.tocSha256 !== plan.tocSha256)
        throw code('PACKAGE_IDENTITY_UNVERIFIED');
      if (!same(source(root, job.sourceFile).stat, s.stat)) throw code('SOURCE_CHANGED');
      if (fs.existsSync(path.join(tmp, 'receipt.json'))) throw code('LAYOUT_UNSAFE');
      const layout = await inspectLayout(tmp, null, ioGate);
      const total = layout.files.reduce((n,r) => n + r.bytes, 0);
      if (total > plan.maxOutputBytes) throw code('OUTPUT_BUDGET_EXCEEDED');
      for (const row of layout.files) {
        const fd = fs.openSync(path.join(tmp, row.path), fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
        try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      }
      for (const rel of [...new Set(layout.files.flatMap(row => {
        const parts = row.path.split('/');
        return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/'));
      }))].sort((a, b) => b.split('/').length - a.split('/').length)) fsyncDir(path.join(tmp, rel));
      const record = { schema: 'emuhub.switch2.nas-content.v1', titleId: job.titleId,
        sourceFile: job.sourceFile, sourceSha256: hashed.sha256, sourceStat: s.stat,
        scannerKey: job.key, format: 'extracted-dir', contentSelection: converted.selection,
        tocSha256: converted.tocSha256, outputName: name,
        packageSummary: plan.packageSummary,
        layoutDigest: layout.layoutDigest, files: layout.files,
        contentBytes: total, createdUtc: new Date(now()).toISOString(),
        verifiedPackageIdentity: { titleId: converted.verifiedTitleId,
          evidenceSha256: converted.identityEvidenceSha256,
          displayTitle: typeof converted.verifiedDisplayTitle === 'string' &&
            converted.verifiedDisplayTitle.length <= 120 &&
            !/[\x00-\x1f]/.test(converted.verifiedDisplayTitle)
              ? converted.verifiedDisplayTitle : null },
        clientLaunchMetadata: null };
      const bytes = Buffer.from(JSON.stringify(record) + '\n');
      atomic(path.join(tmp, 'receipt.json'), bytes);
      fsyncDir(tmp);
      if (fs.existsSync(path.join(preparedRoot, name))) throw code('OUTPUT_ALREADY_EXISTS');
      fs.renameSync(tmp, path.join(preparedRoot, name)); tmp = null;
      fsyncDir(preparedRoot);
      job.state = 'ready'; job.progress = 100; job.receiptSha256 = sha(bytes);
    } catch (e) {
      job.state = 'failed'; job.error = /^[A-Z0-9_]{3,48}$/.test(e?.code || '') ? e.code : 'NAS_PREP_FAILED';
    } finally {
      active.delete(job.titleId);
      // Failed partials remain in the isolated managed root for an explicit, reviewed cleanup.
      if (tmp) job.partialPath = tmp;
    }
  }
  function get(id, actor) {
    const job = jobs.get(id);
    if (!job || job.actor !== actor) throw code('JOB_NOT_FOUND');
    return job;
  }
  function cancel(id, actor) {
    const job = get(id, actor);
    if (job.state === 'ready') throw code('ALREADY_PREPARED');
    job.cancel = true;
    if (job.state === 'queued') { job.state = 'failed'; job.error = 'CANCELLED'; active.delete(job.titleId); }
    return job;
  }
  async function manifest(id) {
    if (!ID.test(id || '')) throw code('INVALID_TITLE_ID');
    const row = readReady().find(r => r.titleId === id);
    if (!row) throw code('PREPARED_NOT_FOUND');
    await validate(row, true);
    return row;
  }
  async function fileFor(id, relative) {
    if (!safeRelative(relative)) throw code('INVALID_PATH');
    const row = await manifest(id);
    if (!row.files.some(f => f.path === relative)) throw code('INVALID_PATH');
    return { file: path.join(preparedRoot, row.outputName, relative), row };
  }
  return { capability, start, get, cancel, readReady, mediaFor, contentEntries, publishedEntries,
    planSpace, validate, manifest, fileFor, jobs };
}
module.exports = { createNasPrepared, titleId, hashFile, inspectLayout };
