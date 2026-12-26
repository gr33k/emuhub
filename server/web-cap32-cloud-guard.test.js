const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash, webcrypto } = require('node:crypto');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(process.env.BRIDGE_FILE || require.resolve('../public/emuhub-save-sync.js'), 'utf8');

function harness(fetchImpl) {
  const status = {};
  const pill = {
    dataset: {}, setAttribute() {}, addEventListener() {},
    querySelector: () => status,
  };
  const handlers = {};
  const windowHandlers = {};
  const documentHandlers = {};
  const loaded = [];
  let captures = 0;
  let interval;
  class HTMLElement { click() {} }
  const window = {
    location: { search: '' },
    addEventListener(name, handler) { windowHandlers[name] = handler; },
    setTimeout() { return 1; }, clearTimeout() {},
    setInterval(handler) { interval = handler; return 1; }, clearInterval() { interval = null; },
    EJS_emulator: {
      started: true,
      on(name, handler) { handlers[name] = handler; },
      gameManager: {
        loadState(bytes) { loaded.push([...bytes]); },
        getState() { captures++; return new Uint8Array([4, 5]); },
      },
    },
  };
  const document = {
    head: { appendChild() {} }, body: { appendChild() {} },
    getElementById() { return null; },
    createElement() { return pill; },
    addEventListener(name, handler) { documentHandlers[name] = handler; },
    querySelector() { return new HTMLElement(); },
  };
  vm.runInNewContext(source, {
    window, document, HTMLElement, URLSearchParams, AbortController, Uint8Array,
    URL, Blob, crypto: webcrypto,
    console: { warn() {} }, fetch: fetchImpl,
  });
  return { window, document, pill, status, handlers, windowHandlers, documentHandlers, loaded,
    get captures() { return captures; }, get interval() { return interval; } };
}

test('cap32 refuses legacy hydration and every automatic upload before any network request', async () => {
  let requests = 0;
  const h = harness(async () => { requests++; throw new Error('cap32 must not request a save session'); });
  const result = await h.window.EmuHubSaveSync.prepare({
    systemId: 'amstradcpc', gameKey: 'Batman The Movie', coreId: 'cap32',
  });
  assert.equal(result.enabled, false);
  assert.equal(result.blocked, true);
  assert.equal(result.reason, 'CAP32_CLOUD_UNQUALIFIED');
  assert.equal(h.status.textContent, 'Cloud saves temporarily unavailable for Amstrad CPC');
  assert.equal(h.pill.dataset.state, 'error');
  assert.match(h.pill.title, /Existing Amstrad CPC cloud revisions are preserved/);
  assert.equal(h.window.EJS_ready, undefined);
  assert.equal(h.window.EJS_onGameStart, undefined);
  assert.equal(h.handlers.saveState, undefined);
  assert.equal(h.handlers.exit, undefined);
  assert.equal(h.documentHandlers.visibilitychange, undefined);
  assert.equal(h.windowHandlers.pagehide, undefined);
  assert.equal(h.interval, undefined);
  assert.deepEqual(h.loaded, []);
  assert.equal(h.captures, 0);
  assert.equal(requests, 0);
});

const archiveHash = '1994bc5fafdd7722a2b98efa7c7e0868deb02b51be42d72317f76d1d0851014a';
const archiveUrl = `/emulatorjs/cores/cap32-web-plus-${archiveHash}.data`;
const offer = overrides => ({
  ticket: 'a'.repeat(43), expiresAt: new Date(Date.now() + 3600000).toISOString(),
  target: { kind: 'state', maxBytes: 256000 },
  cap32Plus: { format: 'cap32-web-plus-v1', archiveUrl }, ...overrides,
});
const cap32Context = { systemId: 'amstradcpc', gameKey: 'Batman The Movie', coreId: 'cap32' };

test('legacy refusal keeps the old revision and does not select another runtime or attach upload hooks', async () => {
  const requested = [];
  const h = harness(async (url, init) => {
    requested.push(url);
    if (url.endsWith('/session')) {
      assert.equal(JSON.parse(init.body).cap32Plus, true);
      return { ok: true, json: async () => offer({ latest: { revision: 1 } }) };
    }
    assert.ok(url.endsWith('/latest'));
    return { ok: false, status: 409, json: async () => ({ code: 'SAVE_SYNC_CAP32_LEGACY_PROTECTED' }) };
  });
  const result = await h.window.EmuHubSaveSync.prepare({ ...cap32Context,
    selectCap32PlusArchive: () => assert.fail('legacy save must not replace the core'),
  });
  assert.equal(result.enabled, false);
  assert.equal(requested.length, 2);
  assert.equal(h.status.textContent, 'Older cloud save kept');
  assert.match(h.pill.title, /preserved in Profile/);
  assert.equal(h.window.EJS_onGameStart, undefined);
  assert.equal(h.handlers.saveState, undefined);
});

test('a wrong archive digest fails closed before setting runtime hooks', async () => {
  const h = harness(async url => url.endsWith('/session')
    ? { ok: true, json: async () => offer({}) }
    : { ok: true, arrayBuffer: async () => new ArrayBuffer(4146304) });
  const result = await h.window.EmuHubSaveSync.prepare({ ...cap32Context,
    selectCap32PlusArchive: () => assert.fail('wrong archive must not be selected'),
  });
  assert.equal(result.enabled, false);
  assert.equal(h.status.textContent, 'Cloud saves temporarily unavailable for Amstrad CPC');
  assert.equal(h.window.EJS_onGameStart, undefined);
});

test('the bridge selects the exact fetched archive before registering automatic save hooks', {
  skip: !process.env.CAP32_TEST_ARCHIVE,
}, async () => {
  const bytes = fs.readFileSync(process.env.CAP32_TEST_ARCHIVE);
  const h = harness(async url => {
    if (url.endsWith('/session')) return { ok: true, json: async () => offer({}) };
    assert.equal(url, archiveUrl);
    return { ok: true, arrayBuffer: async () => Uint8Array.from(bytes).buffer };
  });
  let chosen;
  try {
    const result = await h.window.EmuHubSaveSync.prepare({ ...cap32Context,
      selectCap32PlusArchive: url => { assert.equal(h.window.EJS_onGameStart, undefined); chosen = url; },
    });
    assert.equal(result.enabled, true);
    assert.match(chosen, /^blob:/);
    const response = await fetch(chosen);
    assert.equal(createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex'), archiveHash);
    assert.ok(h.window.EJS_onGameStart);
  } finally {
    if (chosen) URL.revokeObjectURL(chosen);
  }
});

test('Coleco state still hydrates and uploads with its original base revision', async () => {
  const requests = [];
  const saved = new Uint8Array([1, 2, 3]);
  const h = harness(async (url, init) => {
    requests.push({ url, ...init });
    if (url.endsWith('/session')) return {
      ok: true,
      json: async () => ({
        ticket: 'a'.repeat(43), expiresAt: new Date(Date.now() + 3600000).toISOString(),
        target: { kind: 'state', maxBytes: 1024 },
        latest: { revision: 1, sha256: 'prior' },
      }),
    };
    if (url.endsWith('/latest')) return { ok: true, arrayBuffer: async () => saved.buffer };
    return { ok: true, status: 200, json: async () => ({ version: { revision: 2, sha256: 'next' } }) };
  });
  const result = await h.window.EmuHubSaveSync.prepare({
    systemId: 'colecovision', gameKey: 'Alcazar', coreId: 'bluemsx',
  });
  assert.equal(result.enabled, true);
  assert.equal(result.latestRevision, 1);
  h.window.EJS_ready();
  h.window.EJS_onGameStart();
  assert.deepEqual(h.loaded, [[1, 2, 3]]);
  assert.equal(h.status.textContent, 'Restored');
  assert.equal(typeof h.handlers.saveState, 'function');
  assert.equal(typeof h.interval, 'function');
  h.handlers.saveState({ state: new Uint8Array([4, 5]) });
  await new Promise(setImmediate);
  const puts = requests.filter((request) => request.method === 'PUT');
  assert.equal(puts.length, 1);
  assert.equal(puts[0].headers['X-EmuHub-Base-Revision'], '1');
  assert.deepEqual([...puts[0].body], [4, 5]);
  assert.equal(h.captures, 0);
  assert.equal(requests.filter((request) => request.url.endsWith('/session')).length, 1);
  assert.equal(requests.filter((request) => request.url.endsWith('/latest')).length, 1);
});
