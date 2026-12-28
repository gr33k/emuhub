'use strict';

// Offline only. Both digests and the pre-comparison cutoff must come from a
// trusted operator audit, never from an API request or an unverified sidecar.
const fs = require('node:fs/promises');
const path = require('node:path');
const { identity, location, receiptName, valid, digest, sha } = require('./ps5-game-digest.cjs');
const { readCatalog } = require('./ps5-xbox360-scanner-catalog');
const { resolvePS5PreparedDisc } = require('./ps5-prepared-disc');
const { resolvePS5DSRom } = require('./ps5-ds-rom');

function check(ok) {
  if (!ok) throw Error('unverified delivery');
}

async function issue(roots, evidence, beforeNs) {
  const { request, serverHash, clientHash, member, delivered } = evidence;
  check(valid(request) && digest(clientHash) && digest(serverHash));
  check(typeof beforeNs === 'bigint' && beforeNs > 0n && beforeNs <= BigInt(Date.now()) * 1000000n);
  const { systemId: id, gameKey: key, extension: ext, bytes } = request;
  const files = [];
  async function bind(root, relative, audited = true) {
    const binding = { root, relative };
    const file = location(roots, binding);
    binding.identity = await identity(file);
    const [, , size, mtime, ctime] = binding.identity.split(':').map(BigInt);
    if (audited) check(mtime < beforeNs && ctime < beforeNs);
    files.push(binding);
    return { file, size: Number(size) };
  }

  const config = await bind('configDir', id + '.json', false);
  check(config.size <= 32 * 1024 * 1024);
  const items = JSON.parse(await fs.readFile(config.file, 'utf8')).items;
  let catalogKey = key;
  if (id === 'xbox360') {
    check(ext === 'iso');
    const scanner = await bind('configDir', 'scan-results.json', false);
    const matches = readCatalog(config.file, scanner.file).trimEnd().split('\n').slice(1)
      .map(line => line.split('\t').map(decodeURIComponent))
      .filter(([candidate, , source]) => candidate === key || path.basename(source) === key + '.iso');
    check(matches.length === 1);
    catalogKey = matches[0][0];
  }
  check(Object.hasOwn(items, catalogKey) && items[catalogKey].type === 'game');
  const source = items[catalogKey].source_file;
  check(typeof source === 'string' && Object.keys(items).filter(k =>
    k.toLowerCase() === catalogKey.toLowerCase()).length === 1);
  const original = await bind('romsDir', id + '/' + source);
  let target = original;
  let hash = serverHash;
  if (id === '3ds' && ext === 'cci') {
    const manifest = await bind('configDir', 'managed/3ds/manifest/' + sha(source) + '.json');
    check(manifest.size < 65536);
    const record = JSON.parse(await fs.readFile(manifest.file, 'utf8'));
    check(record.relative === source && record.sourceBytes === original.size &&
      record.sourceMtimeMs === (await fs.stat(original.file)).mtimeMs &&
      record.sourceSha256 === serverHash && digest(record.outputSha256) &&
      record.outputBytes === bytes && (record.format || 'cci') === 'cci');
    target = await bind('configDir', 'managed/3ds/output/' + record.sourceSha256 + '.cci');
    hash = record.outputSha256;
  } else if (id === 'nds' && ext === 'nds' && /\.rar$/i.test(source)) {
    const ds = resolvePS5DSRom(roots.romsDir, source);
    check(ds && ds.archivePath === original.file && ds.index === member && ds.size === bytes);
    target = { file: original.file, size: ds.size };
  } else if (ext === 'chd' && ['pcfx', 'pcecd', 'segaSaturn', 'cdi'].includes(id) && !/\.chd$/i.test(source)) {
    const prepared = id === 'cdi'
      ? require('./ps5-cdi-prepared').resolve(source, roots.romsDir, roots.dataDir)
      : resolvePS5PreparedDisc(roots.dataDir, id, source);
    check(prepared);
    if (id === 'cdi') await bind('dataDir', 'ps5-prepared/cdi/' + sha(source).slice(0, 24) + '.json');
    target = await bind('dataDir', path.relative(roots.dataDir, prepared.filePath));
    check(target.file === prepared.filePath);
  } else if (id === '3do' && ext === 'iso' && source === key + '.cue') {
    target = await bind('romsDir', id + '/' + key + '.iso');
  } else {
    check(path.extname(source).toLowerCase() === '.' + ext ||
      (id === 'psx' && ext === 'chd' && source === key + '.disk1'));
  }
  if (!(id === 'nds' && /\.rar$/i.test(source))) check(member === null);
  check(hash === clientHash && target.file === delivered && target.size === bytes);
  for (const binding of files) check(await identity(location(roots, binding)) === binding.identity);
  return { version: 1, name: receiptName(request), catalogKey, source, member, sha256: hash, files };
}

async function writeReceipts(roots, evidence, beforeNs, directory) {
  const names = new Set();
  const rows = [];
  for (const audit of evidence) {
    const row = await issue(roots, audit, beforeNs);
    check(!names.has(row.name));
    names.add(row.name);
    rows.push(row);
  }
  // Require a fresh private staging directory, never overwrite active receipts.
  await fs.mkdir(directory, { mode: 0o700 });
  for (const row of rows) {
    await fs.writeFile(path.join(directory, row.name), JSON.stringify(row), { flag: 'wx', mode: 0o600 });
  }
}

module.exports = { issue, writeReceipts };

// Supply a trusted, private audit export on stdin; no names or hashes in logs.
if (require.main === module) {
  const roots = { configDir: process.env.CONFIG_DIR || '/config', dataDir: process.env.DATA_DIR || '/data',
    romsDir: process.env.ROMS_DIR || '/roms' };
  (async () => {
    const { beforeNs, evidence } = JSON.parse(await fs.readFile('/dev/stdin', 'utf8'));
    check(Array.isArray(evidence) && evidence.length > 0 && evidence.length <= 10000);
    await writeReceipts(roots, evidence, BigInt(beforeNs), process.argv[2]);
    console.log('Verified receipts:', evidence.length);
  })().catch(() => { console.error('Receipt staging failed'); process.exitCode = 1; });
}
