const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');

const { SaveSyncError, SaveSyncStore } = require('./save-sync');
const { checkPs3SaveTicketAccess } = require('./ps3-save-auth');

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

function bundle(files) {
  const header = Buffer.from('EMUHUB-PS3-SAVE-1\n');
  const count = Buffer.alloc(4);
  count.writeUInt32LE(files.length);
  const entries = files.map(([name, content]) => {
    const nameBytes = Buffer.from(name, 'utf8');
    const data = Buffer.from(content);
    const nameLength = Buffer.alloc(2);
    const dataLength = Buffer.alloc(4);
    nameLength.writeUInt16LE(nameBytes.length);
    dataLength.writeUInt32LE(data.length);
    return Buffer.concat([nameLength, nameBytes, dataLength, data]);
  });
  return Buffer.concat([header, count, ...entries]);
}

function createHarness() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ps3-saves-'));
  const store = new SaveSyncStore({
    dataDir: path.join(root, 'data'),
    configDir: path.join(root, 'config'),
  });
  return {
    store,
    close() {
      store.close();
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

function issue(store, userId = USER_A, gameKey = 'Red Dead Redemption') {
  return store.issueTicket({ userId, systemId: 'ps3', gameKey, title: gameKey, coreId: 'rpcs3' });
}

test('RPCS3 savedata bundle is account/game scoped and versioned', () => {
  const harness = createHarness();
  try {
    const firstTicket = issue(harness.store);
    assert.deepEqual(firstTicket.target, {
      systemId: 'ps3', coreId: 'rpcs3', kind: 'native-bundle',
      extension: '.ps3save', maxBytes: 64 * 1024 * 1024,
    });
    const firstBundle = bundle([
      ['savedata/BLUS30418SAVE1/PARAM.SFO', 'metadata'],
      ['savedata/BLUS30418SAVE1/DATA.BIN', 'first-save'],
    ]);
    const first = harness.store.syncForTicket(firstTicket.token, USER_A, firstBundle, { baseRevision: 0 });
    assert.equal(first.version.revision, 1);
    assert.equal(first.version.sizeBytes, firstBundle.length);
    assert.match(first.version.sha256, /^[0-9a-f]{64}$/);
    assert.deepEqual(harness.store.readCurrentForTicket(firstTicket.token, USER_A).buffer, firstBundle);
    assert.equal(harness.store.verifyTicket(firstTicket.token, USER_B), null);
    assert.equal(issue(harness.store, USER_B).latest, null);
    assert.equal(issue(harness.store, USER_A, 'Another PS3 Game').latest, null);

    const staleTicket = issue(harness.store);
    const nextBundle = bundle([
      ['savedata/BLUS30418SAVE1/PARAM.SFO', 'metadata'],
      ['savedata/BLUS30418SAVE1/DATA.BIN', 'second-save'],
    ]);
    const next = harness.store.syncForTicket(firstTicket.token, USER_A, nextBundle, { baseRevision: 1 });
    assert.equal(next.version.revision, 2);
    const conflict = harness.store.syncForTicket(staleTicket.token, USER_A, firstBundle, { baseRevision: 1 });
    assert.equal(conflict.conflict, true);
    assert.equal(conflict.current.revision, 2);
    assert.deepEqual(harness.store.readCurrentForTicket(staleTicket.token, USER_A).buffer, nextBundle);
  } finally {
    harness.close();
  }
});

test('RPCS3 bundle rejects non-savedata paths and incomplete save directories', () => {
  const harness = createHarness();
  try {
    const ticket = issue(harness.store);
    const invalid = [
      [['game/BLUS30418/USRDIR/EBOOT.BIN', 'installed-game']],
      [['savedata/../cache/file', 'cache']],
      [['savedata/BLUS30418SAVE1/DATA.BIN', 'missing-metadata']],
      [['savedata/BLUS30418SAVE1/PARAM.SFO', 'a'], ['savedata/BLUS30418SAVE1/param.sfo', 'b']],
      [['savedata/BLUS30418SAVE1/PARAM.SFO', 'a'], ['savedata/BLUS30418SAVE2/DATA.BIN', 'b']],
    ];
    for (const files of invalid) {
      assert.throws(
        () => harness.store.syncForTicket(ticket.token, USER_A, bundle(files), { baseRevision: 0 }),
        (error) => error instanceof SaveSyncError && error.code === 'SAVE_SYNC_FORMAT_INVALID',
      );
    }
    assert.equal(harness.store.readCurrentForTicket(ticket.token, USER_A), null);
    assert.throws(
      () => harness.store.issueTicket({ userId: USER_A, systemId: 'ps3', gameKey: 'Game', coreId: 'other-core' }),
      (error) => error instanceof SaveSyncError && error.code === 'SAVE_SYNC_UNSUPPORTED_TARGET',
    );
  } finally {
    harness.close();
  }
});

test('PS3 runtime tickets require a native account launch, not a client header', () => {
  const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  assert.match(source, /game\.systemId === 'ps3' && \(/);
  assert.match(source, /req\.automaticSaveLaunch\?\.clientId/);
  assert.match(source, /SAVE_SYNC_CORE_MISMATCH/);
  assert.match(source, /identity: \{/);
  assert.match(source, /function authorizePs3SaveTicket\(req, res\)/);
  assert.match(source, /if \(!authorizePs3SaveTicket\(req, res\)\) return;/);
});

test('PS3 transfer checks revoke suspended accounts and disabled cloud saves', () => {
  const ticket = { systemId: 'ps3', userId: USER_A };
  const active = { id: USER_A, status: 'active', mustChangePassword: false };
  assert.equal(checkPs3SaveTicketAccess(ticket, active, { enabled: true }), null);
  assert.equal(checkPs3SaveTicketAccess({ systemId: 'snes', userId: USER_A }, null, null), null);
  assert.equal(checkPs3SaveTicketAccess(ticket, null, null)?.status, 401);
  assert.equal(checkPs3SaveTicketAccess(ticket, { ...active, id: USER_B }, { enabled: true })?.status, 401);
  assert.equal(checkPs3SaveTicketAccess(ticket, { ...active, status: 'suspended' }, { enabled: true })?.status, 401);
  assert.equal(checkPs3SaveTicketAccess(ticket, { ...active, mustChangePassword: true }, { enabled: true })?.status, 401);
  assert.equal(checkPs3SaveTicketAccess(ticket, active, { enabled: false })?.code, 'SAVE_SYNC_DISABLED');
});
