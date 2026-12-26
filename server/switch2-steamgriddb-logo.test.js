'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSteamGridDBLogo, exactGame, selectLogo, foldTitle } =
  require('./switch2-steamgriddb-logo');

test('title matching is exact after punctuation folding, not a fuzzy edition substitute', () => {
  assert.equal(foldTitle('Splatoon Raiders'), 'splatoon raiders');
  assert.equal(exactGame([{ id: 4, name: 'Splatoon Raiders' }], 'Splatoon Raiders').id, 4);
  assert.equal(exactGame([{ id: 4, name: 'Super Mario Bros. Wonder' }],
    'Super Mario Bros. Wonder Nintendo Switch 2 Edition'), null);
});

test('same-name editions cannot be silently selected', () => {
  assert.equal(exactGame([{ id: 1, name: 'Star Fox' }, { id: 2, name: 'Star Fox' }],
    'Star Fox'), null);
  assert.equal(exactGame([{ id: 1, name: 'Star Fox', release_date: 730252800 },
    { id: 2, name: 'Star Fox', release_date: 1782345600 }], 'Star Fox', 2026).id, 2);
});

test('only an official English PNG from the expected CDN is a wheel candidate', () => {
  const good = { id: 8, style: 'official', language: 'en', mime: 'image/png',
    width: 958, height: 459, url: 'https://cdn2.steamgriddb.com/logo/example.png' };
  assert.equal(selectLogo([{ ...good, id: 1, style: 'custom' }, good]).id, 8);
  assert.equal(selectLogo([{ ...good, url: 'https://cdn2.steamgriddb.com.evil.test/logo.png' }]), null);
  assert.equal(selectLogo([{ ...good, mime: 'image/jpeg' }]), null);
});

test('private key stays on API requests and never accompanies the logo download', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sgdb-logo-'));
  const key = 'test_key_123456789012345678901234';
  fs.writeFileSync(path.join(dir, 'steamgriddb-api-key.txt'), key, { mode: 0o600 });
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), authorization: options.headers.Authorization });
    const data = String(url).includes('/search/')
      ? { success: true, data: [{ id: 5, name: 'Splatoon Raiders' }] }
      : { success: true, data: [{ id: 8, style: 'official', language: 'en',
        mime: 'image/png', width: 958, height: 459,
        url: 'https://cdn2.steamgriddb.com/logo/asset.png' }] };
    const bytes = String(url).includes('/logo/asset.png')
      ? Buffer.from('fixture image') : Buffer.from(JSON.stringify(data));
    return { ok: true, headers: new Map([['content-length', String(bytes.length)]]),
      arrayBuffer: async () => bytes };
  };
  try {
    const provider = createSteamGridDBLogo({ configDir: dir, fetchImpl });
    const result = await provider.exactLogo('Splatoon Raiders');
    assert.equal(result.status, 'logo-candidate');
    await result.fetchLogo();
    assert.equal(calls.length, 3);
    assert.equal(calls[0].authorization, `Bearer ${key}`);
    assert.equal(calls[1].authorization, `Bearer ${key}`);
    assert.equal(calls[2].authorization, undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
