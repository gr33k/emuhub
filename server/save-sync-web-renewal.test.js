'use strict';

const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { SaveSyncStore } = require('./save-sync');

const bridge = fs.readFileSync(path.join(__dirname, '../public/emuhub-save-sync.js'), 'utf8');
const owner = '11111111-1111-4111-8111-111111111111';
const context = { systemId: 'snes', gameKey: 'Chrono Trigger (USA)', title: 'Chrono Trigger', coreId: 'snes9x' };
const ticketHeader = 'X-EmuHub-Save-Ticket';
const baseHeader = 'X-EmuHub-Base-Revision';

async function setup(t, { initiallySaved = true, choice, fail = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-web-save-renew-'));
  let now = Date.now();
  const store = new SaveSyncStore({
    dataDir: path.join(root, 'data'), configDir: path.join(root, 'config'),
    now: () => now, ticketTtlMs: 180_000,
  });
  t.after(() => { store.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const issue = () => store.issueTicket({ userId: owner, ...context });
  const writeOtherDevice = (value, baseRevision) =>
    store.syncForTicket(issue().token, owner, Buffer.from(value), { baseRevision }).version;
  if (initiallySaved) writeOtherDevice('initial fixture', 0);
  const pending = choice !== undefined && writeOtherDevice('other progress', null);

  class Element {
    dataset = {};
    isConnected = true;
    innerStatus = {};
    addEventListener() {}
    appendChild() {}
    click() {}
    querySelector() { return this.innerStatus; }
    setAttribute() {}
  }
  const runtimeHandlers = new Map();
  let restored = null;
  let pill;
  const document = {
    body: new Element(),
    head: new Element(),
    addEventListener() {},
    getElementById() { return null; },
    createElement(tag) {
      const element = new Element();
      if (tag === 'button') pill = element;
      return element;
    },
    querySelector(selector) {
      assert.equal(selector, '.ejs_start_button');
      return new Element();
    },
  };
  const window = {
    frameElement: {
      isConnected: true,
      dispatchEvent(event) {
        assert.equal(event.type, 'emuhub-save-choice');
        assert.equal(event.detail.conflict.id, pending.id);
        assert.equal(event.detail.current.revision, 1);
        event.detail.answer(choice);
        return false;
      },
    },
    location: { search: '' }, addEventListener() {}, clearInterval() {},
    setInterval: () => 1, setTimeout, clearTimeout,
    EJS_emulator: {
      on(name, callback) { runtimeHandlers.set(name, callback); },
      gameManager: {
        getSaveFilePath: () => '/data/saves/fixture.srm',
        FS: {
          analyzePath: name => ({exists: name !== '/data/saves/fixture.srm'}),
          writeFile(name, bytes) { restored = Buffer.from(bytes).toString(); },
        },
        loadSaveFiles() {},
      },
    },
  };
  let sessionRequests = 0;
  let forcedUnauthorized = false;
  let uploadDone;
  const putBases = [];
  const fetch = async (url, options) => {
    if (url.endsWith('/session')) {
      assert.deepEqual(JSON.parse(options.body), context);
      sessionRequests++;
      const {token, ...payload} = issue();
      return Response.json({...payload,ticket:token});
    }
    const ticket = options.headers[ticketHeader];
    if (url.endsWith('/resolve')) {
      assert.equal(url, '/api/remote/saves/versions/' + pending.id + '/resolve');
      if (fail) return Response.json({}, {status:409});
      const result = store.resolveConflictForUser(owner, pending.id, {...JSON.parse(options.body), ticket});
      return Response.json(result);
    }
    if (url.endsWith('/latest')) {
      const latest = store.readCurrentForTicket(ticket, owner);
      return new Response(latest.buffer, {headers:{'X-EmuHub-Save-SHA256':latest.version.sha256}});
    }
    assert.equal(url, '/api/remote/saves/runtime');
    assert.equal(options.method, 'PUT');
    const baseRevision = Number(options.headers[baseHeader]);
    putBases.push(baseRevision);
    if (forcedUnauthorized) {
      forcedUnauthorized = false;
      store.revokeTicket(ticket);
      return Response.json({code:'SAVE_SYNC_TICKET_INVALID'}, {status:401});
    }
    const result = store.syncForTicket(ticket, owner, options.body, {baseRevision});
    uploadDone(result);
    return Response.json(result.conflict ? {...result,code:'SAVE_SYNC_CONFLICT'} : result,
      {status:result.conflict ? 409 : 200});
  };
  vm.runInNewContext(bridge, {
    window, document, fetch, crypto: webcrypto, HTMLElement: Element, AbortController, CustomEvent,
    URLSearchParams, Uint8Array, Date: class extends Date { static now() { return now; } },
    console: {warn() {}},
  });
  const ready = await window.EmuHubSaveSync.prepare(context);
  if (choice === null || fail) {
    assert.equal(ready.stopLaunch, true);
    assert.equal(ready.cancelled, !fail);
    assert.equal(restored, null);
    assert.equal(issue().conflicts.length, 1);
    assert.equal(issue().latest.revision, 1);
    assert.equal(putBases.length, 0);
    return;
  }
  assert.equal(ready.enabled, true);
  window.EJS_ready();
  window.EJS_onGameStart();
  assert.equal(restored, choice === 'conflict' ? 'other progress' : initiallySaved ? 'initial fixture' : null);
  assert.equal(issue().conflicts.length, 0);
  return {
    putBases, writeOtherDevice,
    expireSoon() { now += 125_000; },
    revokeNextUpload() { forcedUnauthorized = true; },
    get sessionRequests() { return sessionRequests; },
    get pillState() { return pill.dataset.state; },
    get followsControls() { return pill.dataset.routine; },
    attemptSave(value) { runtimeHandlers.get('saveSaveFiles')(Buffer.from(value)); },
    async upload(value) {
      const result = await new Promise(resolve => {
        uploadDone = resolve;
        runtimeHandlers.get('saveSaveFiles')(Buffer.from(value));
      });
      await new Promise(setImmediate);
      return result;
    },
    readCurrent() { return store.readCurrentForTicket(issue().token, owner); },
    readVersion(id) { return store.getVersionForUser(owner, id); },
  };
}

for (const choice of ['conflict', 'current', null]) {
  test('before first frame: ' + (choice ?? 'cancel') + ' preserves both copies', t => setup(t, {choice}));
}
test('a failed choice aborts launch rather than starting with empty saves', t => setup(t, {choice:'conflict', fail:true}));

test('proactive ticket renewal preserves the last hydrated save as the upload base', { timeout: 4000 }, async t => {
  const client = await setup(t);
  const newer = client.writeOtherDevice('newer device save', 1);
  client.expireSoon();
  const result = await client.upload('older device progress');
  assert.deepEqual(client.putBases, [1]);
  assert.equal(client.sessionRequests, 2);
  assert.equal(result.conflict, true);
  assert.equal(client.pillState, 'ready');
  assert.equal(client.followsControls, 'false', 'the sync-paused notice must stay visible');
  client.attemptSave('another stale upload');
  await new Promise(setImmediate);
  assert.deepEqual(client.putBases, [1]);
  const current = client.readCurrent();
  assert.equal(current.version.id, newer.id);
  assert.equal(current.buffer.toString(), 'newer device save');
  const recovery = client.readVersion(result.version.id);
  assert.equal(recovery.version.status, 'history');
  assert.equal(recovery.buffer.toString(), 'older device progress');
});

test('401 retry keeps revision zero if the session began before the first remote save', { timeout: 4000 }, async t => {
  const client = await setup(t, {initiallySaved:false});
  const newer = client.writeOtherDevice('first remote save', 0);
  client.revokeNextUpload();
  const result = await client.upload('other session started without a cloud save');
  assert.deepEqual(client.putBases, [0,0]);
  assert.equal(result.version.status, 'history');
  assert.equal(client.sessionRequests, 2);
  assert.equal(result.conflict, true);
  assert.equal(client.readCurrent().version.id, newer.id);
  assert.equal(client.readVersion(result.version.id).buffer.toString(),
    'other session started without a cloud save');
});

test('when no other session has saved, renewal can write the next revision normally', { timeout: 4000 }, async t => {
  const client = await setup(t);
  client.expireSoon();
  assert.equal(client.followsControls, 'true', 'restored');
  const first = await client.upload('next save');
  const second = await client.upload('next save again');
  assert.deepEqual(client.putBases, [1,2]);
  assert.equal(client.sessionRequests, 2);
  assert.equal(first.conflict, false);
  assert.equal(second.conflict, false);
  assert.equal(client.readCurrent().buffer.toString(), 'next save again');
  assert.equal(client.pillState, 'synced');
  assert.equal(client.followsControls, 'true', 'synced');
});
