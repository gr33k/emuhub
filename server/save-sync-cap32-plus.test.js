'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { CAP32_WEB_PLUS_FORMAT, SaveSyncStore } = require('./save-sync');

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const ramEnd = 256 + 128 * 1024;
const continuation = ramEnd + 8 + 0x8f8;

function envelope(sna) {
  const length = Math.ceil(sna.length / 8) * 8;
  const state = Buffer.alloc(16 + length + 8);
  state.write('RASTATE');
  state[7] = 1;
  state.write('MEM ', 8);
  state.writeUInt32LE(sna.length, 12);
  sna.copy(state, 16);
  state.write('END ', 16 + length);
  return state;
}

function plusFixture() {
  if (process.env.CAP32_TEST_NATIVE_SNAPSHOT) return envelope(fs.readFileSync(process.env.CAP32_TEST_NATIVE_SNAPSHOT));
  const sna = Buffer.alloc(continuation + 8 + 16);
  sna.write('MV - SNA');
  sna[0x10] = 3;
  sna.writeUInt16LE(128, 0x6b);
  sna[0x6d] = 4;
  sna.write('CPC+', ramEnd);
  sna.writeUInt32LE(0x8f8, ramEnd + 4);
  sna.write('C32+', continuation);
  sna.writeUInt32LE(16, continuation + 4);
  sna[continuation + 8] = 1;
  return envelope(sna);
}

function harness(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-cap32-store-'));
  const store = new SaveSyncStore({ dataDir: path.join(root, 'data'), configDir: path.join(root, 'config') });
  t.after(() => { store.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const slot = { userId: USER, systemId: 'amstradcpc', gameKey: 'Fixture.CPR', coreId: 'cap32' };
  const ticket = (snapshotFormat = CAP32_WEB_PLUS_FORMAT, overrides = {}) => store.issueTicket({ ...slot, snapshotFormat, ...overrides });
  return { store, slot, ticket };
}

test('reviewed cap32 Plus ticket reads and writes a fresh snapshot without changing another profile', t => {
  const { store, slot, ticket } = harness(t);
  const capture = ticket();
  const raw = plusFixture();
  const saved = store.syncForTicket(capture.token, USER, raw, { baseRevision: 0 });
  assert.equal(saved.version.revision, 1);
  assert.deepEqual(store.readCurrentForTicket(ticket().token, USER).buffer, raw);
  assert.throws(() => store.readCurrentForTicket(capture.token, OTHER), { code: 'SAVE_SYNC_TICKET_INVALID' });
  assert.equal(store.getCurrent(OTHER, slot.systemId, slot.gameKey, slot.coreId), null);
});

test('legacy model-3 state cannot hydrate or be replaced through a strict ticket', t => {
  const { store, slot, ticket } = harness(t);
  const oldSna = Buffer.from(plusFixture().subarray(16, 16 + ramEnd));
  oldSna[0x6d] = 3;
  const old = envelope(oldSna);
  const saved = store.syncForTicket(ticket('').token, USER, old, { baseRevision: 0 }).version;
  const reviewed = ticket();
  assert.equal(reviewed.latest.id, saved.id);
  assert.throws(() => store.readCurrentForTicket(reviewed.token, USER), { code: 'SAVE_SYNC_CAP32_LEGACY_PROTECTED', statusCode: 409 });
  assert.throws(() => store.syncForTicket(reviewed.token, USER, plusFixture(), { baseRevision: 1 }), { code: 'SAVE_SYNC_CAP32_LEGACY_PROTECTED', statusCode: 409 });
  assert.equal(store.getCurrent(USER, slot.systemId, slot.gameKey, slot.coreId).id, saved.id);
  assert.deepEqual(store.getVersionForUser(USER, saved.id).buffer, old);
});

test('malformed snapshots never create automatic versions; other core tickets cannot opt in', t => {
  const { store, slot, ticket } = harness(t);
  const { token } = ticket();
  const base = plusFixture();
  const cases = [base.subarray(0, base.length - 1), Buffer.alloc(base.length)];
  for (const offset of [7, 12, 16 + 0x6b, 16 + 0x6d, 16 + ramEnd + 4, 16 + continuation + 8, base.length - 4]) {
    const bad = Buffer.from(base);
    bad[offset] ^= 0xff;
    cases.push(bad);
  }
  for (const raw of cases) {
    assert.throws(() => store.syncForTicket(token, USER, raw, { baseRevision: 0 }), { code: 'SAVE_SYNC_CAP32_SNAPSHOT_INVALID', statusCode: 422 });
  }
  assert.equal(store.getCurrent(USER, slot.systemId, slot.gameKey, slot.coreId), null);
  assert.throws(() => ticket('unsupported'), { code: 'SAVE_SYNC_SNAPSHOT_FORMAT' });
  assert.throws(() => ticket(CAP32_WEB_PLUS_FORMAT, { systemId: 'snes', coreId: 'snes9x' }), { code: 'SAVE_SYNC_SNAPSHOT_FORMAT' });
  assert.throws(() => ticket(CAP32_WEB_PLUS_FORMAT, { coreId: 'cap32-ra-casual' }), { code: 'SAVE_SYNC_SNAPSHOT_FORMAT' });
});
