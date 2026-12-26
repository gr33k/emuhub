'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createHash } = require('node:crypto');
const { ARCHIVE_URL, loadCap32WebPlusArchive, selectCap32WebPlus } = require('./web-cap32-plus-launch');

const descriptor = { format: 'cap32-web-plus-v1', archiveUrl: ARCHIVE_URL };
const launch = {
  archive: { descriptor }, webListener: true, requested: true, coreId: 'cap32',
  auth: { authSource: 'cookie', device: { clientId: 'web' }, user: { status: 'active' } },
  runtimeGame: { systemId: 'amstradcpc', gameKey: 'Batman The Movie', game: { source_file: 'Batman The Movie.zip' } },
};

test('only the active Web account and exact Batman lane receive the server-owned format and URL', () => {
  assert.equal(selectCap32WebPlus(launch), descriptor);
  for (const patch of [
    { requested: false }, { requested: 'true' }, { webListener: false }, { archive: null },
    { auth: null }, { auth: { ...launch.auth, authSource: 'bearer' } },
    { auth: { ...launch.auth, device: { clientId: 'ps5-native' } } },
    { auth: { ...launch.auth, user: { status: 'active', mustChangePassword: true } } },
    { auth: { ...launch.auth, user: { status: 'disabled' } } },
    { runtimeGame: { ...launch.runtimeGame, gameKey: 'Another Game' } },
    { runtimeGame: { ...launch.runtimeGame, game: { source_file: 'Batman The Movie.dsk' } } },
    { coreId: 'cap32-ra-casual' },
  ]) assert.equal(selectCap32WebPlus({ ...launch, ...patch }), null);
});

test('manifest path fails closed for a missing, symlinked or wrong archive', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-cap32-archive-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(loadCap32WebPlusArchive(undefined), null);
  const fake = path.join(dir, 'wrong.data');
  fs.writeFileSync(fake, Buffer.alloc(4146304));
  assert.equal(loadCap32WebPlusArchive(fake), null);
  const link = path.join(dir, 'link.data');
  fs.symlinkSync(fake, link);
  assert.equal(loadCap32WebPlusArchive(link), null);
  assert.equal(loadCap32WebPlusArchive(dir), null);
});

test('the real release candidate is served from verified bytes even after its path changes', {
  skip: !process.env.CAP32_TEST_ARCHIVE,
}, t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-cap32-verified-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'candidate.data');
  fs.copyFileSync(process.env.CAP32_TEST_ARCHIVE, file);
  const archive = loadCap32WebPlusArchive(file);
  assert.deepEqual(archive.descriptor, descriptor);
  fs.writeFileSync(file, 'overwritten path');
  let body;
  archive.serve({ set() { return this; }, type() { return this; }, send(bytes) { body = bytes; } });
  assert.equal(body.length, 4146304);
  assert.match(ARCHIVE_URL, new RegExp(createHash('sha256').update(body).digest('hex')));
});
