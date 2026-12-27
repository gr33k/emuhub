'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { mountPs5SwitchCatalog } = require('./ps5-switch-catalog.cjs');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let handler;
  const server = { get(route, fn) {
    assert.equal(route, '/api/remote/ps5/switch/catalog');
    handler = fn;
  } };
  mountPs5SwitchCatalog(server, {
    configDir: dir,
    authenticatePaired: (_, token) => token === 'fixture' && {
      device: { platform: 'ps5', clientId: 'ps5-native' },
      user: { status: 'active', role: 'player' },
    },
  });
  function request(token = 'fixture') {
    const headers = { Authorization: 'Bearer ' + token, 'X-EmuHub-Client': 'ps5-native' };
    const result = { code: 200, headers: {} };
    handler({ get: key => headers[key] }, {
      set(key, value) { result.headers[key] = value; },
      status(code) { result.code = code; return this; },
      end() {},
      send(body) { result.body = body; },
    });
    return result;
  }
  return { dir, file: path.join(dir, 'switch.json'), request };
}

test('a paired client can refresh before and after the first Switch scan', t => {
  const { file, request } = fixture(t);
  assert.equal(request('other').code, 403);
  const empty = request();
  assert.equal(empty.code, 200);
  assert.equal(empty.body, '\n');
  assert.equal(empty.headers['Cache-Control'], 'private, no-store');
  assert.equal(empty.headers['X-EmuHub-Catalog-SHA256'], crypto.createHash('sha256').update('\n').digest('hex'));
  assert.equal(fs.existsSync(file), false);
  fs.writeFileSync(file, JSON.stringify({ items: { sample: { title: 'Demo', source_file: 'Demo.xci' } } }));
  assert.equal(request().body, 'sample\tDemo\tDemo.xci\t\tsample\n');
});

test('invalid or unavailable storage does not clear a paired library', t => {
  const { dir, file, request } = fixture(t);
  for (const data of ['{', '{}', '{"items":[]}', ' '.repeat(1024 * 1024 + 1)]) {
    fs.writeFileSync(file, data);
    assert.equal(request().code, 503);
  }
  fs.unlinkSync(file);
  if (process.platform !== 'win32') {
    fs.symlinkSync('missing.json', file);
    assert.equal(request().code, 503);
    fs.unlinkSync(file);
  }
  fs.rmdirSync(dir);
  assert.equal(request().code, 503);
});
