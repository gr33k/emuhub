'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createIgdbCredentialStore } = require('./igdb-admin-credentials');

const ID = 'example_client_id_123456789';
const SECRET = 'example_client_secret_123456789';
const ID2 = 'replacement_client_id_12345';
const SECRET2 = 'replacement_client_secret_12345';

function fixture(callback, fetchImpl) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-igdb-test-'));
  fs.chmodSync(directory, 0o700);
  const store = createIgdbCredentialStore({ directory, fetchImpl });
  const cleanup = () => fs.rmSync(directory, { recursive: true, force: true });
  try {
    const result = callback({ store, directory });
    if (result && typeof result.then === 'function') return result.finally(cleanup);
    cleanup();
    return result;
  } catch (error) { cleanup(); throw error; }
}

test('save, keep, update, clear, and status never return values', () => fixture(({ store, directory }) => {
  assert.deepEqual(store.status(), { clientIdConfigured: false, clientSecretConfigured: false, ready: false });
  assert.deepEqual(store.save({ clientId: ID, clientSecret: SECRET }),
    { clientIdConfigured: true, clientSecretConfigured: true, ready: true });
  assert.equal(fs.readFileSync(path.join(directory, 'igdb-client-id.txt'), 'utf8').trim(), ID);
  assert.equal(fs.readFileSync(path.join(directory, 'igdb-client-secret.txt'), 'utf8').trim(), SECRET);
  for (const name of ['igdb-client-id.txt', 'igdb-client-secret.txt']) {
    const stat = fs.statSync(path.join(directory, name));
    assert.equal(stat.uid, 0);
    assert.equal(stat.mode & 0o777, 0o600);
  }
  assert.deepEqual(store.save({ clientId: ID2, clientSecret: '' }),
    { clientIdConfigured: true, clientSecretConfigured: true, ready: true });
  assert.equal(fs.readFileSync(path.join(directory, 'igdb-client-secret.txt'), 'utf8').trim(), SECRET);
  assert.deepEqual(store.save({ clientSecret: SECRET2 }),
    { clientIdConfigured: true, clientSecretConfigured: true, ready: true });
  assert.deepEqual(store.clear(), { clientIdConfigured: false, clientSecretConfigured: false, ready: false });
  assert.equal(fs.readFileSync(path.join(directory, 'igdb-client-id.txt'), 'utf8'), '');
  assert.equal(fs.readFileSync(path.join(directory, 'igdb-client-secret.txt'), 'utf8'), '');
  assert.deepEqual(fs.readdirSync(directory).sort(), ['igdb-client-id.txt', 'igdb-client-secret.txt']);
}));

test('rejects partial pair, invalid fields, symlinks, and broad permissions', () => fixture(({ store, directory }) => {
  assert.throws(() => store.save({ clientId: ID }), { code: 'CREDENTIAL_PAIR_REQUIRED' });
  assert.throws(() => store.save({ clientId: 'bad id', clientSecret: SECRET }), { code: 'INVALID_CLIENTID' });
  assert.throws(() => store.save({ clientId: ID, clientSecret: SECRET, apiToken: SECRET }), { code: 'INVALID_REQUEST' });
  fs.symlinkSync('/etc/passwd', path.join(directory, 'igdb-client-secret.txt'));
  assert.throws(() => store.status(), { code: 'CREDENTIAL_STORAGE_UNSAFE' });
  fs.unlinkSync(path.join(directory, 'igdb-client-secret.txt'));
  fs.writeFileSync(path.join(directory, 'igdb-client-secret.txt'), SECRET, { mode: 0o644 });
  assert.throws(() => store.status(), { code: 'CREDENTIAL_STORAGE_UNSAFE' });
  assert.throws(() => store.clear(), { code: 'CREDENTIAL_STORAGE_UNSAFE' });
}));

test('restores both existing files if the second replacement fails', () => fixture(({ store, directory }) => {
  store.save({ clientId: ID, clientSecret: SECRET });
  const originalRename = fs.renameSync;
  let replacements = 0;
  fs.renameSync = (from, to) => {
    if (String(from).endsWith('.tmp') && ++replacements === 2) throw new Error('injected rename failure');
    return originalRename(from, to);
  };
  try {
    assert.throws(() => store.save({ clientId: ID2, clientSecret: SECRET2 }),
      { code: 'CREDENTIAL_STORAGE_UNAVAILABLE' });
  } finally { fs.renameSync = originalRename; }
  assert.equal(fs.readFileSync(path.join(directory, 'igdb-client-id.txt'), 'utf8').trim(), ID);
  assert.equal(fs.readFileSync(path.join(directory, 'igdb-client-secret.txt'), 'utf8').trim(), SECRET);
  assert.deepEqual(fs.readdirSync(directory).sort(), ['igdb-client-id.txt', 'igdb-client-secret.txt']);
}));

test('connection uses OAuth and IGDB without exposing token or credentials', async () => {
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url, options });
    return url.includes('twitch.tv')
      ? { ok: true, json: async () => ({ access_token: 'test_access_token_12345' }) }
      : { ok: true, json: async () => [{ id: 1 }] };
  };
  await fixture(async ({ store }) => {
    store.save({ clientId: ID, clientSecret: SECRET });
    assert.deepEqual(await store.testConnection({}), { ok: true });
    assert.equal(requests.length, 2);
    assert.equal(requests[0].url, 'https://id.twitch.tv/oauth2/token');
    assert.equal(requests[1].url, 'https://api.igdb.com/v4/games');
    assert.equal(requests[1].options.headers['Client-ID'], ID);
    assert.equal(requests[1].options.headers.Authorization, 'Bearer test_access_token_12345');
  }, fetchImpl);
});

test('connection failures return only a generic code', async () => {
  await fixture(async ({ store }) => {
    store.save({ clientId: ID, clientSecret: SECRET });
    await assert.rejects(store.testConnection({}), { code: 'IGDB_CONNECTION_FAILED', status: 502 });
  }, async () => { throw new Error(`private ${SECRET}`); });
});
