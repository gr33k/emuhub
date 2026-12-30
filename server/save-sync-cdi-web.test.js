'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const test = require('node:test');
const { createHash, webcrypto } = require('node:crypto');
const script = require('node:fs').readFileSync(require.resolve('../public/emuhub-save-sync.js'), 'utf8');
const slot = 'f'.repeat(32);
const target = '/data/saves/SAME_CDI/same_cdi/nvram/eh-' + slot + '/cdimono1/mk48t08';
const bytes = value => new Uint8Array(8192).fill(value);
const hash = data => createHash('sha256').update(data).digest('hex');

async function launch({ remote = bytes(1), local, previous, changed, offline, conflict, mismatch, renew, saved = bytes(3) } = {}) {
  const files = new Map([['/game.chd', bytes(0)]]);
  if (local) files.set(target, local);
  if (previous) files.set(target + '.synced', previous);
  const FS = {
    analyzePath: key => ({ exists: files.has(key) }),
    mkdir: key => files.set(key, null),
    rename(from, to) { assert.ok(files.has(from)); files.set(to, files.get(from)); files.delete(from); },
    readFile: key => files.get(key)?.slice(),
    writeFile: (key, data) => files.set(key, data.slice()),
  };
  const puts = [], loaded = [];
  let count = 0, stopped = '';
  const emulator = {
    getCore: () => 'same_cdi', fileName: 'game.chd',
    gameManager: { FS, Module: { _eh_nvram() { FS.writeFile(target, saved); } } },
    on() {},
    startGameError(message) { stopped = message; },
    startGame() { loaded.push(FS.readFile(target)); this.started = true; },
  };
  class Element {
    dataset = {};
    isConnected = true;
    setAttribute() {}
    addEventListener() {}
    appendChild() {}
    click() {}
    querySelector() { return new Element(); }
  }
  const window = {
    location: { search: '' }, EJS_emulator: emulator,
    setTimeout, clearTimeout, setInterval() {}, clearInterval() {}, addEventListener() {},
  };
  const document = {
    createElement: () => new Element(), getElementById: () => null,
    querySelector: () => new Element(), body: new Element(), head: new Element(), addEventListener() {},
  };
  async function fetch(url, init) {
    if (url.endsWith('/session')) {
      count++;
      return Response.json({
        ticket: 'x'.repeat(43), expiresAt: new Date(Date.now() + (renew ? 100 : 360000)).toISOString(),
        cdiSlot: count === 1 ? slot : 'e'.repeat(32),
        target: { kind: 'battery', coreId: 'same_cdi', maxBytes: 8192 },
        latest: remote ? { revision: 4, sha256: hash(remote), id: 'a' } : null,
        conflicts: conflict ? [{ id: 'b' }] : [],
      });
    }
    if (url.endsWith('/latest')) return new Response(mismatch ? bytes(2) : remote, {
      headers: { 'X-EmuHub-Save-Revision': changed ? '5' : '4', 'X-EmuHub-Save-SHA256': hash(remote) },
    });
    puts.push(init);
    return offline ? new Response(null, { status: 503 }) :
      Response.json({ version: { revision: 5, sha256: hash(init.body) } });
  }
  vm.runInNewContext(script, { window, document, HTMLElement: Element,
    crypto: webcrypto, fetch, URLSearchParams, AbortController, Uint8Array });
  const sync = window.EmuHubSaveSync;
  const result = await sync.prepare({ systemId: 'cdi', gameKey: 'A', coreId: 'same_cdi' });
  if (result.enabled) {
    window.EJS_ready();
    emulator.startGame();
    if (emulator.started) window.EJS_onGameStart();
  }
  return { files, puts, loaded, result, stopped, sync };
}

test('restores NVRAM before boot and waits for the exact Web write on exit', async () => {
  const r = await launch({ local: bytes(2), previous: bytes(2) });
  assert.deepEqual(r.loaded, [bytes(1)]);
  assert.equal(await r.sync.flushCdi(), true);
  assert.equal(r.puts.length, 1);
  assert.equal(r.puts[0].headers['X-EmuHub-Base-Revision'], '4');
  assert.deepEqual(r.puts[0].body, bytes(3));
  assert.deepEqual(r.files.get(target + '.synced'), bytes(3));
});

test('first play without a cloud save starts at revision zero', async () => {
  const r = await launch({ remote: null });
  assert.deepEqual(r.loaded, [undefined]);
  assert.equal(await r.sync.flushCdi(), true);
  assert.equal(r.puts[0].headers['X-EmuHub-Base-Revision'], '0');
});

test('clock ticks do not churn history, adjacent bytes still upload the complete chip', async () => {
  const saved = bytes(1);
  saved.fill(7, 0x1ff9);
  const idle = await launch({ saved });
  assert.equal(await idle.sync.flushCdi(), true);
  assert.equal(idle.puts.length, 0);
  saved[0x1ff8] = 9;
  const played = await launch({ saved });
  assert.equal(await played.sync.flushCdi(), true);
  assert.deepEqual(played.puts[0].body, saved);
});

test('stops on changed head, corrupt content, unresolved choice or unknown local copy', async () => {
  for (const opt of [{ changed: true }, { mismatch: true }, { conflict: true }, { remote: bytes(2).slice(1) }]) {
    const r = await launch(opt);
    assert.ok(r.result.stopLaunch);
    assert.equal(r.loaded.length, 0);
    assert.equal(r.puts.length, 0);
  }
  const r = await launch({ local: bytes(8), previous: bytes(7) });
  assert.match(r.stopped, /Unsynced/);
  assert.deepEqual(r.files.get(target), bytes(8));
  assert.equal(r.loaded.length, 0);
});

test('does not acknowledge failed uploads or write under a renewed different profile', async () => {
  for (const opt of [{ offline: true }, { renew: true }]) {
    const r = await launch(opt);
    assert.equal(await r.sync.flushCdi(), false);
    assert.equal(r.puts.length, opt.offline ? 1 : 0);
    assert.deepEqual(r.files.get(target + '.synced'), bytes(1));
  }
});
