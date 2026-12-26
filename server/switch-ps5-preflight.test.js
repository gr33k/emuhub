'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createSwitchPs5Preflight, mountSwitchPs5Preflight } = require('./switch-ps5-preflight');

function nca(headerKey, rightsId = null) {
  const plain = Buffer.alloc(0x400);
  plain.write('NCA3', 0x200, 'ascii');
  plain[0x206] = 5; // revision 04
  plain[0x207] = 0; // application key area
  plain.writeBigUInt64LE(0x400n, 0x208);
  plain.writeBigUInt64LE(0x0100faa00b168000n, 0x210);
  if (rightsId) Buffer.from(rightsId, 'hex').copy(plain, 0x230);
  const encrypted = Buffer.alloc(0x400);
  for (let sector = 0; sector < 2; sector++) {
    const tweak = Buffer.alloc(16);
    tweak[15] = sector;
    const cipher = crypto.createCipheriv('aes-128-xts', headerKey, tweak);
    const chunk = Buffer.concat([cipher.update(plain.subarray(sector * 0x200, (sector + 1) * 0x200)), cipher.final()]);
    chunk.copy(encrypted, sector * 0x200);
  }
  plain.fill(0);
  return encrypted;
}

function table(magic, name, content) {
  const names = Buffer.from(name + '\0');
  const entrySize = magic === 'HFS0' ? 64 : 24;
  const head = Buffer.alloc(16 + entrySize);
  head.write(magic, 0, 'ascii');
  head.writeUInt32LE(1, 4);
  head.writeUInt32LE(names.length, 8);
  head.writeBigUInt64LE(BigInt(content.length), 16 + 8);
  return Buffer.concat([head, names, content]);
}

function nspWithTicket(data, { rightsId = data.rightsId, type = 0, signature = 0x10004, size = 0x400 } = {}) {
  const ticket = Buffer.alloc(size);
  if (size >= 0x2b0) {
    ticket.writeUInt32LE(signature, 0);
    ticket.write('Root-CA00000003-XS00000020', 0x140, 'ascii');
    crypto.randomBytes(16).copy(ticket, 0x180);
    ticket[0x281] = type;
    Buffer.from(rightsId, 'hex').copy(ticket, 0x2a0);
  }
  const content = nca(data.headerKey, data.rightsId);
  const names = Buffer.from('game.nca\0game.tik\0');
  const header = Buffer.alloc(16 + 2 * 24);
  header.write('PFS0', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(names.length, 8);
  header.writeBigUInt64LE(BigInt(content.length), 16 + 8);
  header.writeBigUInt64LE(BigInt(content.length), 16 + 24);
  header.writeBigUInt64LE(BigInt(ticket.length), 16 + 24 + 8);
  header.writeUInt32LE('game.nca\0'.length, 16 + 24 + 16);
  fs.writeFileSync(path.join(data.romRoot, data.sourceFile), Buffer.concat([header, names, content, ticket]));
}

function xciWithTicket(data) {
  nspWithTicket(data, { size: 0x2c0 });
  const pfs = fs.readFileSync(path.join(data.romRoot, data.sourceFile));
  const namesSize = pfs.readUInt32LE(8);
  const names = pfs.subarray(16 + 2 * 24, 16 + 2 * 24 + namesSize);
  const contents = pfs.subarray(16 + 2 * 24 + namesSize);
  const secureHead = Buffer.alloc(16 + 2 * 64);
  secureHead.write('HFS0', 0, 'ascii');
  secureHead.writeUInt32LE(2, 4);
  secureHead.writeUInt32LE(namesSize, 8);
  secureHead.writeBigUInt64LE(0x400n, 16 + 8);
  secureHead.writeBigUInt64LE(0x400n, 16 + 64);
  secureHead.writeBigUInt64LE(0x2c0n, 16 + 64 + 8);
  secureHead.writeUInt32LE('game.nca\0'.length, 16 + 64 + 16);
  const secure = Buffer.concat([secureHead, names, contents]);
  const xciHead = Buffer.alloc(0x200);
  xciHead.write('HEAD', 0x100, 'ascii');
  xciHead.writeBigUInt64LE(0x200n, 0x130);
  fs.writeFileSync(path.join(data.romRoot, data.sourceFile),
    Buffer.concat([xciHead, table('HFS0', 'secure', secure)]));
}

function fixture(extension = '.nsp', rights = true) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-switch-ps5-'));
  const configDir = path.join(root, 'config');
  const romRoot = path.join(root, 'roms');
  const keyDir = path.join(configDir, 'desktop-native', 'switch');
  fs.mkdirSync(keyDir, { recursive: true });
  fs.mkdirSync(romRoot);
  const headerKey = crypto.randomBytes(32);
  const keyValue = crypto.randomBytes(16).toString('hex');
  const rightsId = rights ? crypto.randomBytes(16).toString('hex') : null;
  fs.writeFileSync(path.join(keyDir, 'prod.keys'),
    'header_key = ' + headerKey.toString('hex') + '\nkey_area_key_application_04 = ' + keyValue + '\n', { mode: 0o600 });
  fs.writeFileSync(path.join(keyDir, 'title.keys'),
    (rightsId || crypto.randomBytes(16).toString('hex')) + ' = ' + keyValue + '\n', { mode: 0o600 });
  const image = table('PFS0', 'game.nca', nca(headerKey, rightsId));
  const xciHead = Buffer.alloc(0x200);
  xciHead.write('HEAD', 0x100, 'ascii');
  xciHead.writeBigUInt64LE(0x200n, 0x130);
  const imageBytes = extension === '.xci'
    ? Buffer.concat([xciHead, table('HFS0', 'secure', table('HFS0', 'game.nca', nca(headerKey, rightsId)))])
    : image;
  const sourceFile = 'Owner Game' + extension;
  fs.writeFileSync(path.join(romRoot, sourceFile), imageBytes);
  fs.writeFileSync(path.join(configDir, 'switch.json'),
    JSON.stringify({ items: { 'Owner Game': { title: 'Owner Game', source_file: sourceFile } } }));
  return { root, configDir, romRoot, sourceFile, headerKey, keyValue, rightsId,
    service: createSwitchPs5Preflight({ configDir, romRoot }) };
}

test('inventories NSP key and rights name coverage without exposing key material or rights IDs', async t => {
  const data = fixture();
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  const progress = [];
  const result = await data.service.inventory(event => progress.push(event));
  assert.equal(result.catalogRows, 1);
  assert.equal(result.inspectedRows, 1);
  assert.equal(result.truncated, false);
  assert.equal(result.games[0].status, 'NAS_NAMES_PRESENT');
  assert.equal(result.games[0].ncaHeaders, 1);
  assert.equal(result.games[0].rightsIdCount, 1);
  assert.equal(result.games[0].matchedTitleKeyNames, 1);
  assert.deepEqual(progress.at(-1), { inspectedRows: 1, catalogRows: 1, gameTitle: 'Owner Game' });
  const serialized = JSON.stringify(result);
  for (const secret of [data.headerKey.toString('hex'), data.keyValue, data.rightsId]) {
    assert.ok(!serialized.includes(secret));
  }
});

test('matching common NSP ticket permits a private preflight report without title.keys', async t => {
  const data = fixture();
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  fs.unlinkSync(path.join(data.configDir, 'desktop-native', 'switch', 'title.keys'));
  nspWithTicket(data, { size: 0x2c0 });
  const result = data.service.prepareSelected('Owner Game');
  assert.equal(result.prepared, true);
  assert.equal(result.game.status, 'IMAGE_TICKET_PRESENT');
  assert.equal(result.game.embeddedTicketRights, 1);
  assert.equal(result.game.missingTitleKeyNames, 0);
  assert.equal(result.report.status, 'IMAGE_TICKET_PRESENT');
  assert.equal(result.report.qualification, 'preflight_only_not_transfer_or_gameplay');
  const saved = fs.readFileSync(path.join(data.configDir, 'switch-ps5-preflight', result.reportId), 'utf8');
  for (const secret of [data.headerKey.toString('hex'), data.keyValue, data.rightsId]) {
    assert.ok(!saved.includes(secret));
  }
});

test('XCI secure-partition ticket covers rights through Eden NSP reader', async t => {
  const data = fixture('.xci');
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  fs.unlinkSync(path.join(data.configDir, 'desktop-native', 'switch', 'title.keys'));
  xciWithTicket(data);
  const result = data.service.prepareSelected('Owner Game');
  assert.equal(result.prepared, true);
  assert.equal(result.game.status, 'IMAGE_TICKET_PRESENT');
  assert.equal(result.game.embeddedTicketRights, 1);
});

test('running Admin snapshot v1 is invalidated when ticket coverage changes', async t => {
  const data = fixture();
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  const snapshotDir = path.join(data.configDir, 'switch-preflight');
  fs.mkdirSync(snapshotDir, { recursive: true });
  const snapshotFile = path.join(snapshotDir, 'inventory.json');
  fs.writeFileSync(snapshotFile, JSON.stringify({ version: 1, checkedAt: 'old',
    result: { games: [{ status: 'MISSING_TITLE_KEYS' }] } }));
  assert.equal(data.service.savedInventory(), null);
  const result = await data.service.inventory();
  const saved = data.service.saveInventory(result);
  assert.equal(saved.retained, false);
  assert.equal(data.service.savedInventory().games[0].status, 'NAS_NAMES_PRESENT');
  assert.equal(JSON.parse(fs.readFileSync(snapshotFile, 'utf8')).version, 2);
});

test('wrong, personalized, and truncated NSP tickets cannot satisfy missing rights coverage', async t => {
  const data = fixture();
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(data.configDir, 'desktop-native', 'switch', 'title.keys'),
    crypto.randomBytes(16).toString('hex') + ' = ' + data.keyValue + '\n');
  for (const options of [
    { rightsId: crypto.randomBytes(16).toString('hex') },
    { type: 1 },
    { size: 0x200 },
    { signature: 0x77777 },
  ]) {
    nspWithTicket(data, options);
    const result = data.service.prepareSelected('Owner Game');
    assert.equal(result.prepared, false);
    assert.equal(result.game.status, 'MISSING_TITLE_KEYS');
    assert.equal(result.game.embeddedTicketRights, 0);
  }
  assert.equal(fs.existsSync(path.join(data.configDir, 'switch-ps5-preflight')), false);
});

test('inspects XCI secure partition and prepares only one private report', async t => {
  const data = fixture('.xci');
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  const result = data.service.prepareSelected('Owner Game');
  assert.equal(result.prepared, true);
  assert.equal(result.game.status, 'NAS_NAMES_PRESENT');
  assert.equal(result.report.qualification, 'preflight_only_not_transfer_or_gameplay');
  const directory = path.join(data.configDir, 'switch-ps5-preflight');
  const report = path.join(directory, result.reportId);
  assert.equal(fs.statSync(directory).mode & 0o777, 0o700);
  assert.equal(fs.statSync(report).mode & 0o777, 0o600);
  const saved = fs.readFileSync(report, 'utf8');
  assert.deepEqual(JSON.parse(saved), result.report);
  for (const secret of [data.headerKey.toString('hex'), data.keyValue, data.rightsId]) {
    assert.ok(!saved.includes(secret));
  }
  assert.deepEqual(fs.readdirSync(data.romRoot), [data.sourceFile]);
});

test('missing title name or application key blocks selected preparation without writing a report', async t => {
  const data = fixture();
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  const titleFile = path.join(data.configDir, 'desktop-native', 'switch', 'title.keys');
  fs.writeFileSync(titleFile, crypto.randomBytes(16).toString('hex') + ' = ' + data.keyValue + '\n');
  let result = data.service.prepareSelected('Owner Game');
  assert.equal(result.prepared, false);
  assert.equal(result.game.status, 'MISSING_TITLE_KEYS');
  assert.equal(result.game.missingTitleKeyNames, 1);
  fs.writeFileSync(titleFile, data.rightsId + ' = ' + data.keyValue + '\n');
  const prodFile = path.join(data.configDir, 'desktop-native', 'switch', 'prod.keys');
  fs.writeFileSync(prodFile, 'header_key = ' + data.headerKey.toString('hex') + '\n');
  result = data.service.prepareSelected('Owner Game');
  assert.equal(result.prepared, false);
  assert.equal(result.game.status, 'MISSING_KEY_AREA_NAMES');
  assert.equal(result.game.missingKeyAreaNames, 1);
  fs.writeFileSync(prodFile, 'header_key = ' + data.headerKey.toString('hex')
    + '\nkey_area_key_application_04 = abcd\n');
  result = data.service.prepareSelected('Owner Game');
  assert.equal(result.prepared, false);
  assert.equal(result.game.status, 'MISSING_KEY_AREA_NAMES');
  assert.equal(fs.existsSync(path.join(data.configDir, 'switch-ps5-preflight')), false);
});

test('absent title.keys leaves rights coverage unknown', async t => {
  const data = fixture();
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  fs.unlinkSync(path.join(data.configDir, 'desktop-native', 'switch', 'title.keys'));
  const result = await data.service.inventory();
  assert.equal(result.games[0].status, 'TITLE_KEYS_UNKNOWN');
  assert.equal(result.games[0].missingTitleKeyNames, null);
});

test('missing prod.keys stops before scanning games and gives a safe prerequisite', async t => {
  const data = fixture();
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  fs.unlinkSync(path.join(data.configDir, 'desktop-native', 'switch', 'prod.keys'));
  const result = await data.service.inventory();
  assert.equal(result.catalogRows, 1);
  assert.equal(result.inspectedRows, 0);
  assert.equal(result.keyReady, false);
  assert.equal(result.keyIssue, 'prod_keys_missing');
  assert.deepEqual(result.games, []);
  assert.ok(!JSON.stringify(result).includes(data.keyValue));
});

test('duplicate title-key IDs are ambiguous for the affected game only', async t => {
  const data = fixture();
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  const titleFile = path.join(data.configDir, 'desktop-native', 'switch', 'title.keys');
  fs.appendFileSync(titleFile, data.rightsId + ' = ' + data.keyValue + '\n');
  const result = data.service.prepareSelected('Owner Game');
  assert.equal(result.prepared, false);
  assert.equal(result.game.status, 'AMBIGUOUS_TITLE_KEYS');
  assert.equal(result.game.ambiguousTitleKeyNames, 1);
  assert.equal(fs.existsSync(path.join(data.configDir, 'switch-ps5-preflight')), false);
});

test('rejects catalog traversal, source symlinks, malformed tables, and unknown selections', async t => {
  const data = fixture();
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  assert.throws(() => data.service.prepareSelected('../outside'), /selection_missing/);
  const catalog = path.join(data.configDir, 'switch.json');
  fs.writeFileSync(catalog, JSON.stringify({ items: { game: { source_file: '../outside.nsp' } } }));
  assert.equal((await data.service.inventory()).games[0].reason, 'source_name');
  fs.writeFileSync(catalog, JSON.stringify({ items: { game: { source_file: 'link.nsp' } } }));
  fs.symlinkSync(path.join(data.romRoot, data.sourceFile), path.join(data.romRoot, 'link.nsp'));
  assert.equal((await data.service.inventory()).games[0].status, 'UNCLASSIFIED');
  fs.writeFileSync(catalog, JSON.stringify({ items: { game: { source_file: data.sourceFile } } }));
  const image = Buffer.alloc(0x400);
  image.write('PFS0', 0);
  image.writeUInt32LE(129, 4);
  fs.writeFileSync(path.join(data.romRoot, data.sourceFile), image);
  assert.equal((await data.service.inventory()).games[0].reason, 'container_table_cap');
});

test('Admin routes require authorization, reject unsafe bodies, and return private responses', async t => {
  const data = fixture();
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  const routes = {};
  const mgmt = {
    get: (route, handler) => { routes['GET ' + route] = handler; },
    post: (route, handler) => { routes['POST ' + route] = handler; },
  };
  mountSwitchPs5Preflight(mgmt, {
    configDir: data.configDir, romRoot: data.romRoot,
    requireAdminAccount: req => req.authorized,
  });
  function response() {
    return {
      headers: {},
      setHeader(name, value) { this.headers[name] = value; return this; },
      status(value) { this.statusCode = value; return this; },
      json(value) { this.body = value; return this; },
    };
  }
  const get = routes['GET /api/admin/switch-ps5-preflight'];
  const post = routes['POST /api/admin/switch-ps5-preflight/selected'];
  const denied = response();
  await get({ authorized: false }, denied);
  assert.equal(denied.body, undefined);
  const uncached = response();
  await get({ authorized: true, query: { cached: '1' } }, uncached);
  assert.deepEqual(uncached.body, { success: true, cached: false });
  const listed = response();
  await get({ authorized: true }, listed);
  assert.equal(listed.headers['Cache-Control'], 'private, no-store');
  assert.equal(listed.body.games[0].status, 'NAS_NAMES_PRESENT');
  const cached = response();
  await get({ authorized: true, query: { cached: '1' } }, cached);
  assert.equal(cached.body.cached, true);
  assert.equal(cached.body.games[0].status, 'NAS_NAMES_PRESENT');
  const bad = response();
  post({ authorized: true, body: { gameKey: 'Owner Game', extra: true } }, bad);
  assert.equal(bad.statusCode, 400);
  const prepared = response();
  post({ authorized: true, body: { gameKey: 'Owner Game' } }, prepared);
  assert.equal(prepared.statusCode, 200);
  assert.equal(prepared.body.report.status, 'NAS_NAMES_PRESENT');
});
