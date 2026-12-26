'use strict';

// Read-only, bounded NCA-header inventory. The only write is an explicit
// selected-game report under private config; no ROM or key bytes enter a report.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_CATALOG_BYTES = 4 * 1024 * 1024;
const MAX_GAMES = 512;
const MAX_KEY_BYTES = 128 * 1024;
const MAX_TABLE_BYTES = 256 * 1024;
const MAX_NCAS = 128;
const MAX_IMAGE_READ = 512 * 1024;
const MAX_AUDIT_MS = 45000;
const AREAS = ['application', 'ocean', 'system'];
const SAFE_SOURCE = /^[^/\\\x00-\x1f]+\.(?:xci|nsp)$/i;

class PreflightError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function openRegular(file) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    if (!fs.fstatSync(fd).isFile()) throw new PreflightError('not_regular');
    return fd;
  } catch (error) {
    fs.closeSync(fd);
    throw error;
  }
}

function readPrivateFile(file) {
  const fd = openRegular(file);
  try {
    const size = fs.fstatSync(fd).size;
    if (size < 32 || size > MAX_KEY_BYTES) throw new PreflightError('key_file_size');
    const bytes = Buffer.alloc(size);
    if (fs.readSync(fd, bytes, 0, size, 0) !== size) throw new PreflightError('key_file_read');
    return bytes;
  } finally {
    fs.closeSync(fd);
  }
}

function keyInventory(configDir) {
  const directory = path.join(configDir, 'desktop-native', 'switch');
  const prod = readPrivateFile(path.join(directory, 'prod.keys'));
  let title;
  let headerKey;
  try {
    const names = new Set();
    const seen = new Set();
    for (const raw of prod.toString('ascii').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const match = /^([A-Za-z0-9_]+)\s*=\s*([0-9a-fA-F]+)$/.exec(line);
      if (!match || match[2].length % 2 || seen.has(match[1])) throw new PreflightError('prod_key_format');
      seen.add(match[1]);
      const relevant = /^key_area_key_(?:application|ocean|system)_(?:[0-9a-fA-F]{2}|source)$/.test(match[1])
        || /^master_key_[0-9a-fA-F]{2}$/.test(match[1]) || match[1] === 'aes_kek_generation_source';
      // A malformed value cannot count as coverage even when its name exists.
      if (relevant && match[2].length !== 32) continue;
      names.add(match[1]);
      if (match[1] === 'header_key') {
        if (match[2].length !== 64) throw new PreflightError('header_key_shape');
        headerKey = Buffer.from(match[2], 'hex');
      }
    }
    if (!headerKey) throw new PreflightError('header_key_missing');
    try {
      title = readPrivateFile(path.join(directory, 'title.keys'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const titleNames = title ? new Set() : null;
    const ambiguousTitleNames = new Set();
    if (title) {
      for (const raw of title.toString('ascii').split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const match = /^([0-9a-fA-F]{32})\s*=\s*([0-9a-fA-F]{32})$/.exec(line);
        if (!match) throw new PreflightError('title_key_format');
        const name = match[1].toLowerCase();
        if (titleNames.has(name)) {
          titleNames.delete(name);
          ambiguousTitleNames.add(name);
        } else if (!ambiguousTitleNames.has(name)) {
          titleNames.add(name);
        }
      }
    }
    return { headerKey, names, titleNames, ambiguousTitleNames };
  } catch (error) {
    headerKey?.fill(0);
    throw error;
  } finally {
    prod.fill(0);
    title?.fill(0);
  }
}

function loadCatalog(configDir) {
  const file = path.join(configDir, 'switch.json');
  const fd = openRegular(file);
  let bytes;
  try {
    const size = fs.fstatSync(fd).size;
    if (size < 2 || size > MAX_CATALOG_BYTES) throw new PreflightError('catalog_size');
    bytes = Buffer.alloc(size);
    if (fs.readSync(fd, bytes, 0, size, 0) !== size) throw new PreflightError('catalog_read');
  } finally {
    fs.closeSync(fd);
  }
  let catalog;
  try { catalog = JSON.parse(bytes.toString('utf8')); }
  catch { throw new PreflightError('catalog_json'); }
  const items = catalog?.items;
  if (!items || typeof items !== 'object' || Array.isArray(items)
      || Object.keys(items).length > MAX_GAMES) throw new PreflightError('catalog_shape');
  return items;
}

function sourcePath(root, source) {
  if (typeof source !== 'string' || !SAFE_SOURCE.test(source) || source === '.' || source === '..'
      || path.basename(source) !== source) throw new PreflightError('source_name');
  return path.join(root, source);
}

class Reader {
  constructor(file) {
    this.fd = openRegular(file);
    this.before = fs.fstatSync(this.fd);
    this.size = this.before.size;
    this.bytesRead = 0;
  }
  read(offset, length) {
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0
        || length < 0 || offset + length > this.size) throw new PreflightError('container_bounds');
    if (this.bytesRead + length > MAX_IMAGE_READ) throw new PreflightError('image_read_cap');
    const bytes = Buffer.alloc(length);
    if (fs.readSync(this.fd, bytes, 0, length, offset) !== length) throw new PreflightError('short_read');
    this.bytesRead += length;
    return bytes;
  }
  unchanged() {
    const after = fs.fstatSync(this.fd);
    if (after.size !== this.before.size || after.mtimeMs !== this.before.mtimeMs
        || after.ino !== this.before.ino) throw new PreflightError('source_changed');
  }
  close() { fs.closeSync(this.fd); }
}

function table(reader, base, magic, limit) {
  const header = reader.read(base, 16);
  if (header.toString('ascii', 0, 4) !== magic) throw new PreflightError('container_magic');
  const count = header.readUInt32LE(4);
  const stringBytes = header.readUInt32LE(8);
  const entryBytes = magic === 'HFS0' ? 64 : 24;
  const tableBytes = count * entryBytes + stringBytes;
  if (count < 1 || count > MAX_NCAS || tableBytes > MAX_TABLE_BYTES) throw new PreflightError('container_table_cap');
  const data = reader.read(base + 16, tableBytes);
  const strings = data.subarray(count * entryBytes);
  const dataStart = base + 16 + tableBytes;
  if (dataStart > limit) throw new PreflightError('container_table_bounds');
  const entries = [];
  for (let index = 0; index < count; index++) {
    const at = index * entryBytes;
    const offset = Number(data.readBigUInt64LE(at));
    const size = Number(data.readBigUInt64LE(at + 8));
    const nameOffset = data.readUInt32LE(at + 16);
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || nameOffset >= strings.length) {
      throw new PreflightError('container_entry_bounds');
    }
    const nameEnd = strings.indexOf(0, nameOffset);
    if (nameEnd < 0) throw new PreflightError('container_name');
    const name = strings.toString('ascii', nameOffset, nameEnd);
    const absolute = dataStart + offset;
    if (absolute > limit || size > limit - absolute) throw new PreflightError('container_entry_bounds');
    entries.push({ name, offset: absolute, size });
  }
  return entries;
}

function contentEntries(reader, extension) {
  let entries;
  if (extension === '.nsp') {
    entries = table(reader, 0, 'PFS0', reader.size);
  } else {
    const header = reader.read(0, 0x138);
    if (header.toString('ascii', 0x100, 0x104) !== 'HEAD') throw new PreflightError('xci_magic');
    const rootOffset = Number(header.readBigUInt64LE(0x130));
    if (!Number.isSafeInteger(rootOffset)) throw new PreflightError('container_bounds');
    const secure = table(reader, rootOffset, 'HFS0', reader.size).filter(entry => entry.name === 'secure');
    if (secure.length !== 1) throw new PreflightError('xci_secure_partition');
    entries = table(reader, secure[0].offset, 'HFS0', secure[0].offset + secure[0].size);
  }
  const ncas = entries.filter(entry => entry.name.toLowerCase().endsWith('.nca'));
  if (!ncas.length || ncas.length > MAX_NCAS) throw new PreflightError('nca_count');
  return { ncas, tickets: entries.filter(entry => entry.name.toLowerCase().endsWith('.tik')) };
}

// Eden imports common NSP tickets, including those in XCI secure partitions.
// Inspect only the
// fixed ticket fields needed for rights coverage; never return ticket bytes.
function commonTicketRights(reader, entries) {
  const rights = new Set();
  const ambiguous = new Set();
  for (const entry of entries) {
    if (entry.size < 0x1f0 || entry.size > MAX_TABLE_BYTES) continue;
    const signature = reader.read(entry.offset, 4).readUInt32LE(0);
    const dataOffset = signature === 0x10000 || signature === 0x10003 ? 0x240
      : signature === 0x10001 || signature === 0x10004 ? 0x140
      : signature === 0x10002 || signature === 0x10005 ? 0x80 : 0;
    // Eden accepts tickets whose trailing bytes were omitted by dump tools.
    if (!dataOffset || entry.size < dataOffset + 0x170) continue;
    const data = reader.read(entry.offset + dataOffset, 0x170);
    try {
      const id = data.toString('hex', 0x160, 0x170);
      if (data[0x141] !== 0 || /^0+$/.test(id)
          || data.subarray(0, 0x40).every(byte => byte === 0)
          || data.subarray(0x40, 0x50).every(byte => byte === 0)) continue;
      if (rights.has(id)) { rights.delete(id); ambiguous.add(id); }
      else if (!ambiguous.has(id)) rights.add(id);
    } finally {
      data.fill(0);
    }
  }
  return rights;
}

function inspectNca(reader, nca, headerKey) {
  if (nca.size < 0x400) throw new PreflightError('nca_size');
  const encrypted = reader.read(nca.offset, 0x400);
  const plain = Buffer.alloc(0x400);
  try {
    for (let sector = 0; sector < 2; sector++) {
      const tweak = Buffer.alloc(16);
      tweak[15] = sector;
      const decipher = crypto.createDecipheriv('aes-128-xts', headerKey, tweak);
      const chunk = Buffer.concat([decipher.update(encrypted.subarray(sector * 0x200, (sector + 1) * 0x200)), decipher.final()]);
      chunk.copy(plain, sector * 0x200);
      chunk.fill(0);
    }
    const magic = plain.toString('ascii', 0x200, 0x204);
    if (magic !== 'NCA2' && magic !== 'NCA3') throw new PreflightError('nca_header_magic');
    const declared = Number(plain.readBigUInt64LE(0x208));
    if (!Number.isSafeInteger(declared) || declared < 0x400 || declared > nca.size) throw new PreflightError('nca_declared_size');
    const area = AREAS[plain[0x207]];
    if (!area) throw new PreflightError('nca_key_area');
    const revision = (Math.max(plain[0x206], plain[0x220], 1) - 1).toString(16).padStart(2, '0');
    const rightsId = plain.toString('hex', 0x230, 0x240);
    const titleSuffix = plain.readBigUInt64LE(0x210) & 0xfffn;
    return { area, revision, rightsId: /^0+$/.test(rightsId) ? null : rightsId,
      base: titleSuffix === 0n };
  } finally {
    encrypted.fill(0);
    plain.fill(0);
  }
}

function inspectGame(root, gameKey, item, keys) {
  const sourceFile = item?.source_file;
  const game = { gameKey, title: String(item?.title || gameKey), sourceFile: String(sourceFile || '') };
  let reader;
  try {
    const file = sourcePath(root, sourceFile);
    reader = new Reader(file);
    if (reader.size < 0x400) throw new PreflightError('source_size');
    const requirements = new Set();
    const rights = new Set();
    let baseNcas = 0;
    const { ncas, tickets } = contentEntries(reader, path.extname(file).toLowerCase());
    for (const nca of ncas) {
      const info = inspectNca(reader, nca, keys.headerKey);
      requirements.add(info.area + '_' + info.revision);
      if (info.rightsId) rights.add(info.rightsId);
      if (info.base) baseNcas++;
    }
    const ticketRights = commonTicketRights(reader, tickets);
    reader.unchanged();
    let missingKeyAreaNames = 0;
    let derivationUnverified = 0;
    for (const requirement of requirements) {
      const direct = 'key_area_key_' + requirement;
      if (keys.names.has(direct)) continue;
      const [area, revision] = requirement.split('_');
      if (keys.names.has('master_key_' + revision) && keys.names.has('aes_kek_generation_source')
          && keys.names.has('key_area_key_' + area + '_source')) derivationUnverified++;
      else missingKeyAreaNames++;
    }
    const matchedTitleKeyNames = keys.titleNames
      ? [...rights].filter(id => keys.titleNames.has(id)).length : 0;
    const ambiguousTitleKeyNames = [...rights].filter(id => keys.ambiguousTitleNames.has(id)).length;
    const embeddedTicketRights = [...rights].filter(id => !keys.titleNames?.has(id)
      && !keys.ambiguousTitleNames.has(id) && ticketRights.has(id)).length;
    const uncoveredRights = rights.size - matchedTitleKeyNames - ambiguousTitleKeyNames - embeddedTicketRights;
    const missingTitleKeyNames = keys.titleNames ? uncoveredRights : uncoveredRights ? null : 0;
    const status = missingKeyAreaNames ? 'MISSING_KEY_AREA_NAMES'
      : ambiguousTitleKeyNames ? 'AMBIGUOUS_TITLE_KEYS'
      : !keys.titleNames && uncoveredRights ? 'TITLE_KEYS_UNKNOWN'
      : missingTitleKeyNames ? 'MISSING_TITLE_KEYS'
      : derivationUnverified ? 'DERIVATION_UNVERIFIED'
      : embeddedTicketRights ? 'IMAGE_TICKET_PRESENT' : 'NAS_NAMES_PRESENT';
    return { ...game, status, bytes: reader.size, ncaHeaders: ncas.length, baseNcaHeaders: baseNcas,
      keyAreaRequirements: requirements.size, missingKeyAreaNames, derivationUnverified,
      rightsIdCount: rights.size, matchedTitleKeyNames, embeddedTicketRights,
      missingTitleKeyNames, ambiguousTitleKeyNames, bytesRead: reader.bytesRead, sourceMtimeMs: reader.before.mtimeMs };
  } catch (error) {
    return { ...game, status: 'UNCLASSIFIED', reason: error instanceof PreflightError
      ? error.code : 'source_unavailable' };
  } finally {
    reader?.close();
  }
}

function safeError(error) {
  return error instanceof PreflightError ? error.code : 'preflight_unavailable';
}

function createSwitchPs5Preflight({ configDir, romRoot }) {
  const inspectionCache = new Map();
  const snapshotDir = path.join(configDir, 'switch-preflight');
  const snapshotFile = path.join(snapshotDir, 'inventory.json');

  function savedInventory() {
    try {
      const fd = fs.openSync(snapshotFile, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      try {
        const stat = fs.fstatSync(fd);
        if (!stat.isFile() || stat.size > 2 * 1024 * 1024) return null;
        const saved = JSON.parse(fs.readFileSync(fd, 'utf8'));
        if (saved.version !== 2 || !saved.result || !Array.isArray(saved.result.games)) return null;
        return { ...saved.result, checkedAt: saved.checkedAt, retained: true };
      } finally { fs.closeSync(fd); }
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      return null;
    }
  }

  function saveInventory(result) {
    fs.mkdirSync(snapshotDir, { recursive: true, mode: 0o700 });
    const directoryStat = fs.lstatSync(snapshotDir);
    if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink()) throw new PreflightError('snapshot_dir_unsafe');
    fs.chmodSync(snapshotDir, 0o700);
    const checkedAt = new Date().toISOString();
    const temporary = path.join(snapshotDir, `.inventory.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
    try {
      fs.writeFileSync(temporary, JSON.stringify({ version: 2, checkedAt, result }), { flag: 'wx', mode: 0o600 });
      fs.renameSync(temporary, snapshotFile);
      fs.chmodSync(snapshotFile, 0o600);
    } finally {
      try { fs.unlinkSync(temporary); } catch {}
    }
    return { ...result, checkedAt, retained: false };
  }
  async function inventory(onProgress = () => {}) {
    const items = loadCatalog(configDir);
    const games = [];
    let keys;
    let truncated = false;
    let reusedRows = 0;
    try {
      try { keys = keyInventory(configDir); }
      catch (error) {
        const keyIssue = error?.code === 'ENOENT' ? 'prod_keys_missing' : safeError(error);
        return { catalogRows: Object.keys(items).length, inspectedRows: 0, truncated: false,
          keyReady: false, keyIssue, summary: {}, games: [] };
      }
      const deadline = Date.now() + MAX_AUDIT_MS;
      const keyFingerprint = crypto.createHash('sha256')
        .update(keys.headerKey)
        .update([...keys.names].sort().join('\n'))
        .update([...(keys.titleNames || [])].sort().join('\n'))
        .update([...keys.ambiguousTitleNames].sort().join('\n'))
        .digest('hex');
      const catalogRows = Object.keys(items).length;
      onProgress({ inspectedRows: 0, catalogRows });
      for (const [gameKey, item] of Object.entries(items)) {
        if (Date.now() > deadline) { truncated = true; break; }
        let game;
        let fingerprint;
        try {
          const file = sourcePath(romRoot, item?.source_file);
          const stat = fs.lstatSync(file);
          if (stat.isFile()) {
            fingerprint = `${keyFingerprint}:${gameKey}:${item?.title || ''}:${item.source_file}:${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
            const cached = inspectionCache.get(gameKey);
            if (cached?.fingerprint === fingerprint) {
              game = cached.game;
              reusedRows++;
            }
          }
        } catch {}
        if (!game) {
          game = inspectGame(romRoot, gameKey, item, keys);
          if (fingerprint && game.status !== 'UNCLASSIFIED') inspectionCache.set(gameKey, { fingerprint, game });
          else inspectionCache.delete(gameKey);
        }
        games.push(game);
        onProgress({ inspectedRows: games.length, catalogRows,
          gameTitle: String(item?.title || gameKey).slice(0, 200) });
        await new Promise(resolve => setImmediate(resolve));
      }
      const summary = {};
      for (const game of games) summary[game.status] = (summary[game.status] || 0) + 1;
      for (const key of inspectionCache.keys()) if (!Object.hasOwn(items, key)) inspectionCache.delete(key);
      return { catalogRows, inspectedRows: games.length, reusedRows, truncated, summary,
        keyReady: true, keyIssue: null,
        keySource: 'EmuHub private Switch keys; client installation unverified', games };
    } finally {
      keys?.headerKey.fill(0);
    }
  }

  function prepareSelected(gameKey) {
    if (typeof gameKey !== 'string' || !gameKey || gameKey.length > 300) throw new PreflightError('selection_shape');
    const items = loadCatalog(configDir);
    if (!Object.hasOwn(items, gameKey)) throw new PreflightError('selection_missing');
    const keys = keyInventory(configDir);
    let game;
    try { game = inspectGame(romRoot, gameKey, items[gameKey], keys); }
    finally { keys.headerKey.fill(0); }
    if (!['NAS_NAMES_PRESENT', 'IMAGE_TICKET_PRESENT'].includes(game.status)) return { prepared: false, game };
    const report = { version: 2, preparedAt: new Date().toISOString(), status: game.status,
      qualification: 'preflight_only_not_transfer_or_gameplay',
      gameKey, sourceFile: game.sourceFile, bytes: game.bytes, sourceMtimeMs: game.sourceMtimeMs,
      ncaHeaders: game.ncaHeaders, keyAreaRequirements: game.keyAreaRequirements,
      rightsIdCount: game.rightsIdCount, matchedTitleKeyNames: game.matchedTitleKeyNames,
      embeddedTicketRights: game.embeddedTicketRights };
    const directory = path.join(configDir, 'switch-ps5-preflight');
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    fs.chmodSync(directory, 0o700);
    const name = crypto.createHash('sha256').update(gameKey).digest('hex') + '.json';
    const target = path.join(directory, name);
    const temporary = path.join(directory, '.' + name + '.' + process.pid + '.' + crypto.randomBytes(6).toString('hex') + '.tmp');
    try {
      fs.writeFileSync(temporary, JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      fs.renameSync(temporary, target);
      fs.chmodSync(target, 0o600);
    } finally {
      try { fs.unlinkSync(temporary); } catch {}
    }
    return { prepared: true, game, reportId: name, report };
  }

  return { inventory, prepareSelected, savedInventory, saveInventory };
}

function mountSwitchPs5Preflight(mgmt, options) {
  const service = createSwitchPs5Preflight(options);
  let activeInventory = null;
  const inventoryHandler = async (req, res) => {
    if (!options.requireAdminAccount(req, res)) return;
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const retained = req.query?.refresh === '1' ? null : service.savedInventory();
      if (req.query?.cached === '1') return res.json({ success: true, cached: !!retained,
        ...(retained || {}) });
      if (retained) return res.json({ success: true, ...retained });
      if (!activeInventory) {
        const scan = { listeners: new Set(), progress: { inspectedRows: 0, catalogRows: 0 } };
        scan.promise = service.inventory(progress => {
          scan.progress = progress;
          for (const listener of scan.listeners) listener(progress);
        }).then(result => service.saveInventory(result)).finally(() => { if (activeInventory === scan) activeInventory = null; });
        activeInventory = scan;
      }
      const scan = activeInventory;
      if (req.query?.stream === '1') {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
        const send = progress => { if (!res.writableEnded && !res.destroyed) res.write(`event: progress\ndata: ${JSON.stringify(progress)}\n\n`); };
        scan.listeners.add(send);
        res.on?.('close', () => scan.listeners.delete(send));
        send(scan.progress);
        try {
          const result = await scan.promise;
          if (!res.writableEnded && !res.destroyed) res.write(`event: result\ndata: ${JSON.stringify({ success: true, ...result })}\n\n`);
        } catch (error) {
          if (!res.writableEnded && !res.destroyed) res.write(`event: error\ndata: ${JSON.stringify({ message: safeError(error) })}\n\n`);
        } finally {
          scan.listeners.delete(send);
          res.end();
        }
        return;
      }
      return res.json({ success: true, ...(await scan.promise) });
    } catch (error) {
      return res.status(503).json({ success: false, message: safeError(error) });
    }
  };
  mgmt.get('/api/admin/switch-preflight', inventoryHandler);
  mgmt.get('/api/admin/switch-ps5-preflight', inventoryHandler);
  const selectedHandler = (req, res) => {
    if (!options.requireAdminAccount(req, res)) return;
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)
          || Object.keys(body).length !== 1) throw new PreflightError('selection_shape');
      const result = service.prepareSelected(body.gameKey);
      return res.status(result.prepared ? 200 : 409).json({ success: result.prepared, ...result });
    } catch (error) {
      const code = safeError(error);
      return res.status(code.startsWith('selection_') ? 400 : 503).json({ success: false, message: code });
    }
  };
  mgmt.post('/api/admin/switch-preflight/selected', selectedHandler);
  mgmt.post('/api/admin/switch-ps5-preflight/selected', selectedHandler);
  return service;
}

module.exports = { createSwitchPs5Preflight, mountSwitchPs5Preflight };
