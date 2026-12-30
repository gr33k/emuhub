const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');

const {
  DEFAULT_QUOTA_BYTES,
  SaveSyncError,
  SaveSyncStore,
} = require('./save-sync');

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

test('default account quota is one GiB', () => {
  assert.equal(DEFAULT_QUOTA_BYTES, 1024 * 1024 * 1024);
});

function createHarness(options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-save-sync-'));
  const dataDir = path.join(root, 'data');
  const configDir = path.join(root, 'config');
  const store = new SaveSyncStore({ dataDir, configDir, ...options });
  return {
    root,
    dataDir,
    configDir,
    store,
    close() {
      store.close();
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

test('Windows SAME mk48t08 exact size, new ticket, user and disc isolation', t => {
  const h = createHarness();
  t.after(() => h.close());
  const issue = (gameKey = 'A', userId = USER_A, coreId = 'same_cdi') =>
    h.store.issueTicket({ userId, gameKey, coreId, systemId: 'cdi' });
  assert.throws(() => issue('A', USER_A, 'zcdi'), { code: 'SAVE_SYNC_UNSUPPORTED_TARGET' });
  const first = issue();
  assert.equal(first.latest, null);
  assert.equal(first.target.kind, 'battery');
  assert.equal(first.target.maxBytes, 8192);
  for (const n of [0, 8191, 8193]) {
    assert.throws(() => h.store.syncForTicket(first.token, USER_A, Buffer.alloc(n), { baseRevision: 0 }),
      { code: 'SAVE_SYNC_SIZE_INVALID' });
  }
  const bytes = Buffer.alloc(8192, 0x51);
  const saved = h.store.syncForTicket(first.token, USER_A, bytes, { baseRevision: 0 });
  assert.equal(saved.version.revision, 1);
  assert.deepEqual(h.store.readCurrentForTicket(issue().token, USER_A).buffer, bytes);
  assert.equal(issue('B').latest, null);
  assert.equal(issue('A', USER_B).latest, null);
});

function issueSnesTicket(store, userId = USER_A) {
  return store.issueTicket({
    userId,
    systemId: 'snes',
    gameKey: 'Chrono Trigger (USA)',
    title: 'Chrono Trigger',
    coreId: 'snes9x',
  });
}

test('paired native and Web battery aliases round-trip in the same revision chain', t => {
  const h = createHarness();
  t.after(() => h.close());
  const cases = [
    ['gba', 'mgba', 'gba', 'mgba-ra-casual'],
    ['snes', 'snes9x', 'snes', 'snes9x-ra-casual'],
    ['nes', 'fceumm', 'nes', 'fceumm-ra-casual'],
    ['segaGG', 'genesis_plus_gx', 'segaGG', 'genesis-plus-gx-ra-casual'],
    ['segaMD', 'genesis_plus_gx', 'segaMD', 'genesis-plus-gx-ra-casual'],
    ['segaMS', 'genesis_plus_gx', 'genesis-plus-gx-ra-casual'],
    ['n64', 'mupen64plus_next', 'mupen64plus_next-ra-casual'],
    ['psx', 'mednafen_psx_hw', 'beetle-psx-ra-casual'],
    ['pce', 'mednafen_pce', 'pce'],
    ['neocd', 'neocd', 'neocd-ra-casual'],
    ['segaSaturn', 'mednafen_saturn', 'mednafen_saturn-ra-casual'],
    ['vb', 'mednafen_vb', 'vb', 'beetle_vb', 'beetle_vb-ra-casual'],
    ['ws', 'mednafen_wswan', 'ws', 'mednafen_wswan-ra-casual'],
    ['jaguar', 'virtualjaguar', 'jaguar', 'virtualjaguar-ra-casual'],
  ];
  for (const [systemId, native, ...aliases] of cases) {
    const issue = (coreId, userId = USER_A) =>
      h.store.issueTicket({ userId, systemId, gameKey: 'Fixture', coreId });
    let revision = 0;
    for (const coreId of [native, ...aliases, native]) {
      const session = issue(coreId);
      assert.equal(session.target.coreId, coreId);
      assert.equal(session.latest?.revision ?? 0, revision);
      if (revision) {
        assert.deepEqual(h.store.readCurrentForTicket(session.token, USER_A).buffer, Buffer.alloc(8192, revision));
      }
      const result = h.store.syncForTicket(session.token, USER_A, Buffer.alloc(8192, revision + 1), { baseRevision: revision });
      assert.equal(result.version.coreId, coreId);
      assert.equal(result.version.revision, ++revision);
      assert.equal(result.conflict, false);
      assert.equal(issue(coreId, USER_B).latest, null);
    }
  }
});

test('separate engines, state formats and ambiguous histories are not combined', t => {
  const h = createHarness();
  t.after(() => h.close());
  const issue = (systemId, coreId) =>
    h.store.issueTicket({ userId: USER_A, systemId, gameKey: 'Fixture', coreId });
  for (const [system, first, other] of [
    ['nes', 'nestopia', 'fceumm'], ['segaMS', 'smsplus', 'genesis_plus_gx'],
    ['n64', 'parallel_n64', 'mupen64plus_next'], ['psx', 'psx', 'mednafen_psx_hw'],
    ['segaSaturn', 'yabause', 'mednafen_saturn'], ['pce', 'mednafen_pce', 'mednafen_pce_fast'],
    ['neogeoaes', 'fbneo', 'fbalpha2012_neogeo'],
  ]) {
    h.store.syncForTicket(issue(system, first).token, USER_A, Buffer.alloc(512, 1), { baseRevision: 0 });
    assert.equal(issue(system, other).latest, null);
  }
  // Model two pre-upgrade Web histories, without copying one over the other.
  const original = h.store._storageCore;
  h.store._storageCore = (_, __, target) => target.coreId;
  for (const [core, size] of [['gba', 8192], ['mgba-ra-casual', 65536]]) {
    h.store.syncForTicket(issue('gba', core).token, USER_A, Buffer.alloc(size, 1), { baseRevision: 0 });
  }
  h.store._storageCore = original;
  assert.throws(() => issue('gba', 'mgba'), { code: 'SAVE_SYNC_AMBIGUOUS_SLOT' });
  assert.equal(issue('gba', 'gba').latest.size, 8192);
  assert.equal(issue('gba', 'mgba-ra-casual').latest.size, 65536);
});

test('Web-first saves reject size changes and preserve late native progress in History', t => {
  const h = createHarness();
  t.after(() => h.close());
  const issue = coreId => h.store.issueTicket({ userId: USER_A, gameKey: 'Fixture', systemId: 'gba', coreId });
  const put = (session, value, baseRevision, size = 8192) =>
    h.store.syncForTicket(session.token, USER_A, Buffer.alloc(size, value), { baseRevision });
  const web = issue('gba');
  const native = issue('mgba');
  put(web, 1, 0);
  assert.throws(() => put(native, 2, 1, 131072), { code: 'SAVE_SYNC_INCOMPATIBLE_SIZE' });
  assert.equal(issue('mgba').latest.revision, 1);
  for (const retry of [false, true]) {
    const late = put(native, 2, 0);
    assert.equal(late.conflict, true);
    assert.equal(late.deduplicated, retry);
    assert.equal(late.version.status, 'history');
    assert.equal(late.version.coreId, 'mgba');
    assert.equal(late.current.coreId, 'mgba');
    assert.equal(late.current.revision, 1);
  }
});

test('tickets are bound to a supported owner/system/game/core tuple', () => {
  const harness = createHarness();
  try {
    const ticket = issueSnesTicket(harness.store);
    assert.equal(ticket.target.systemId, 'snes');
    assert.equal(ticket.target.coreId, 'snes9x');
    assert.equal(ticket.target.kind, 'battery');
    assert.equal(ticket.latest, null);
    assert.equal(harness.store.verifyTicket(ticket.token, USER_A)?.gameKey, 'Chrono Trigger (USA)');
    assert.equal(harness.store.verifyTicket(ticket.token, USER_B), null);
    assert.equal(harness.store.describeTarget('nes', 'nes').coreId, 'nes');
    assert.deepEqual(harness.store.describeTarget('neocd', 'neocd'), {
      systemId: 'neocd',
      coreId: 'neocd',
      kind: 'battery',
      extension: '.srm',
      maxBytes: 2 * 1024 * 1024,
    });
    assert.deepEqual(harness.store.describeTarget('scummvm', 'scummvm'), {
      systemId: 'scummvm',
      coreId: 'scummvm',
      kind: 'native-bundle',
      extension: '.scummvmsaves',
      maxBytes: 1900 * 1024,
    });
    assert.deepEqual(harness.store.describeTarget('ps2', 'play'), {
      systemId: 'ps2',
      coreId: 'play',
      kind: 'memory-card',
      extension: '.ps2',
      maxBytes: 16 * 1024 * 1024,
    });
    assert.deepEqual(harness.store.describeTarget('ps2', 'pcsx2'), {
      systemId: 'ps2',
      coreId: 'pcsx2',
      kind: 'memory-card',
      extension: '.ps2',
      maxBytes: 16 * 1024 * 1024,
    });
    assert.deepEqual(harness.store.describeTarget('pc88', 'quasi88'), {
      systemId: 'pc88',
      coreId: 'quasi88',
      kind: 'state',
      extension: '.state',
      maxBytes: 8 * 1024 * 1024,
    });
    assert.deepEqual(harness.store.describeTarget('p2000', 'm2000'), {
      systemId: 'p2000',
      coreId: 'm2000',
      kind: 'state',
      extension: '.state',
      maxBytes: 8 * 1024 * 1024,
    });
    const p2000Ticket = harness.store.issueTicket({
      userId: USER_A,
      systemId: 'p2000',
      gameKey: 'Doolhof',
      title: 'Doolhof',
      coreId: 'm2000',
    });
    assert.equal(p2000Ticket.target.kind, 'state');
    assert.equal(p2000Ticket.target.extension, '.state');
    assert.equal(harness.store.verifyTicket(p2000Ticket.token, USER_A)?.systemId, 'p2000');
    assert.deepEqual(harness.store.describeTarget('c64', 'vice_x64sc'), {
      systemId: 'c64',
      coreId: 'vice_x64sc',
      kind: 'state',
      extension: '.state',
      maxBytes: 8 * 1024 * 1024,
    });
    const c64Ticket = harness.store.issueTicket({
      userId: USER_A,
      systemId: 'c64',
      gameKey: '1943',
      title: '1943',
      coreId: 'vice_x64sc',
    });
    assert.equal(c64Ticket.target.kind, 'state');
    assert.equal(harness.store.verifyTicket(c64Ticket.token, USER_A)?.systemId, 'c64');
    assert.deepEqual(harness.store.describeTarget('c128', 'vice_x128'), {
      systemId: 'c128',
      coreId: 'vice_x128',
      kind: 'state',
      extension: '.state',
      maxBytes: 8 * 1024 * 1024,
    });
    const c128Ticket = harness.store.issueTicket({
      userId: USER_A,
      systemId: 'c128',
      gameKey: 'Beyond Zork - The Coconut of Quendor (1987)',
      title: 'Beyond Zork - The Coconut of Quendor',
      coreId: 'vice_x128',
    });
    assert.equal(c128Ticket.target.kind, 'state');
    assert.equal(c128Ticket.target.extension, '.state');
    assert.equal(harness.store.verifyTicket(c128Ticket.token, USER_A)?.systemId, 'c128');
    assert.deepEqual(harness.store.describeTarget('vic20', 'vice_xvic'), {
      systemId: 'vic20',
      coreId: 'vice_xvic',
      kind: 'state',
      extension: '.state',
      maxBytes: 8 * 1024 * 1024,
    });
    const vic20Ticket = harness.store.issueTicket({
      userId: USER_A,
      systemId: 'vic20',
      gameKey: 'Aggressor',
      title: 'Aggressor',
      coreId: 'vice_xvic',
    });
    assert.equal(vic20Ticket.target.kind, 'state');
    assert.equal(harness.store.verifyTicket(vic20Ticket.token, USER_A)?.systemId, 'vic20');
    assert.deepEqual(harness.store.describeTarget('pet', 'vice_xpet'), {
      systemId: 'pet',
      coreId: 'vice_xpet',
      kind: 'state',
      extension: '.state',
      maxBytes: 8 * 1024 * 1024,
    });
    const petTicket = harness.store.issueTicket({
      userId: USER_A,
      systemId: 'pet',
      gameKey: 'Bomber',
      title: 'Bomber',
      coreId: 'vice_xpet',
    });
    assert.equal(petTicket.target.kind, 'state');
    assert.equal(harness.store.verifyTicket(petTicket.token, USER_A)?.systemId, 'pet');
    assert.deepEqual(harness.store.describeTarget('plus4', 'vice_xplus4'), {
      systemId: 'plus4',
      coreId: 'vice_xplus4',
      kind: 'state',
      extension: '.state',
      maxBytes: 8 * 1024 * 1024,
    });
    const plus4Ticket = harness.store.issueTicket({
      userId: USER_A,
      systemId: 'plus4',
      gameKey: '007',
      title: '007',
      coreId: 'vice_xplus4',
    });
    assert.equal(plus4Ticket.target.kind, 'state');
    assert.equal(harness.store.verifyTicket(plus4Ticket.token, USER_A)?.systemId, 'plus4');
    assert.deepEqual(harness.store.describeTarget('zx81', '81'), {
      systemId: 'zx81',
      coreId: '81',
      kind: 'state',
      extension: '.state',
      maxBytes: 8 * 1024 * 1024,
    });
    const zx81Ticket = harness.store.issueTicket({
      userId: USER_A,
      systemId: 'zx81',
      gameKey: '3D 3D! (1981)',
      title: '3D 3D!',
      coreId: '81',
    });
    assert.equal(zx81Ticket.target.kind, 'state');
    assert.equal(zx81Ticket.target.extension, '.state');
    assert.equal(harness.store.verifyTicket(zx81Ticket.token, USER_A)?.systemId, 'zx81');
    assert.deepEqual(harness.store.describeTarget('zxspectrum', 'fuse'), {
      systemId: 'zxspectrum',
      coreId: 'fuse',
      kind: 'state',
      extension: '.state',
      maxBytes: 8 * 1024 * 1024,
    });
    for (const coreId of [
      'mame2003_plus',
      'mame2003',
      'fbneo',
      'fbalpha2012',
      'fbalpha2012_neogeo',
      'fbalpha2012_cps1',
      'fbalpha2012_cps2',
      'mame2000',
    ]) {
      assert.deepEqual(harness.store.describeTarget('arcade', coreId), {
        systemId: 'arcade',
        coreId,
        kind: 'state',
        extension: '.state',
        maxBytes: 16 * 1024 * 1024,
      });
    }
    assert.throws(
      () => harness.store.issueTicket({
        userId: USER_A,
        systemId: 'psx',
        gameKey: 'Game',
        title: 'Game',
        coreId: 'pcsx_rearmed',
      }),
      (error) => error instanceof SaveSyncError && error.code === 'SAVE_SYNC_UNSUPPORTED_TARGET',
    );
  } finally {
    harness.close();
  }
});

test('Vita3K title-save bundles are versioned and reject traversal without replacing a save', () => {
  const harness = createHarness();
  const bundle = (name, data) => {
    const pathBytes = Buffer.from(name);
    const value = Buffer.from(data);
    const header = Buffer.from('EMUHUB-VITA-SAVE-1\n');
    const count = Buffer.alloc(4);
    const pathLength = Buffer.alloc(2);
    const dataLength = Buffer.alloc(4);
    count.writeUInt32LE(1);
    pathLength.writeUInt16LE(pathBytes.length);
    dataLength.writeUInt32LE(value.length);
    return Buffer.concat([header, count, pathLength, pathBytes, dataLength, value]);
  };
  try {
    const ticket = harness.store.issueTicket({
      userId: USER_A, systemId: 'vita', gameKey: 'Adventure Time',
      title: 'Adventure Time', coreId: 'vita3k',
    });
    assert.equal(ticket.target.kind, 'native-bundle');
    assert.equal(ticket.target.extension, '.vitasave');
    const valid = bundle('slot0/data.bin', 'local-vita-save');
    const first = harness.store.syncForTicket(ticket.token, USER_A, valid, { baseRevision: 0 });
    assert.equal(first.version.revision, 1);
    assert.deepEqual(harness.store.readCurrentForTicket(ticket.token, USER_A)?.buffer, valid);
    assert.throws(
      () => harness.store.syncForTicket(ticket.token, USER_A, bundle('../other-title/save.bin', 'bad'), { baseRevision: 1 }),
      (error) => error instanceof SaveSyncError && error.code === 'SAVE_SYNC_FORMAT_INVALID',
    );
    assert.deepEqual(harness.store.readCurrentForTicket(ticket.token, USER_A)?.buffer, valid);
  } finally {
    harness.close();
  }
});

test('Arcade score reset removes every player slot and blocks stale sessions only', () => {
  const harness = createHarness();
  try {
    const arcadeA = harness.store.issueTicket({
      userId: USER_A,
      systemId: 'arcade',
      gameKey: '1941',
      title: '1941',
      coreId: 'mame2003_plus',
    });
    const arcadeB = harness.store.issueTicket({
      userId: USER_B,
      systemId: 'arcade',
      gameKey: '19XX',
      title: '19XX',
      coreId: 'fbalpha2012_cps2',
    });
    const snes = issueSnesTicket(harness.store);
    harness.store.syncForTicket(arcadeA.token, USER_A, Buffer.from('arcade-a'), { baseRevision: 0 });
    harness.store.syncForTicket(arcadeB.token, USER_B, Buffer.from('arcade-b'), { baseRevision: 0 });
    harness.store.syncForTicket(snes.token, USER_A, Buffer.from('snes-save'), { baseRevision: 0 });

    const reset = harness.store.deleteSystemData('arcade');
    assert.deepEqual(reset, {
      systemId: 'arcade',
      deletedSlots: 2,
      deletedVersions: 2,
      invalidatedSessions: 2,
    });
    assert.equal(harness.store.listInventory(USER_A).some((save) => save.systemId === 'arcade'), false);
    assert.equal(harness.store.listInventory(USER_B).length, 0);
    assert.equal(harness.store.listInventory(USER_A).some((save) => save.systemId === 'snes'), true);
    assert.throws(
      () => harness.store.syncForTicket(arcadeA.token, USER_A, Buffer.from('stale-score'), { baseRevision: 1 }),
      (error) => error instanceof SaveSyncError && error.code === 'SAVE_SYNC_RESET' && error.statusCode === 410,
    );
    assert.doesNotThrow(
      () => harness.store.syncForTicket(snes.token, USER_A, Buffer.from('new-snes-save'), { baseRevision: 1 }),
    );

    const freshArcade = harness.store.issueTicket({
      userId: USER_A,
      systemId: 'arcade',
      gameKey: '1941',
      title: '1941',
      coreId: 'mame2003_plus',
    });
    assert.equal(freshArcade.latest, null);
    assert.doesNotThrow(
      () => harness.store.syncForTicket(freshArcade.token, USER_A, Buffer.from('factory-new-score'), { baseRevision: 0 }),
    );
  } finally {
    harness.close();
  }
});

test('second-wave RetroAchievements lanes retain automatic cloud-save targets', () => {
  const harness = createHarness();
  try {
    const expectedTargets = [
      ['sega32x', 'picodrive-ra-casual', 'battery', '.srm'],
      ['3do', 'opera-ra-casual', 'battery', '.srm'],
      ['amstradcpc', 'cap32-ra-casual', 'state', '.state'],
      ['arduboy', 'arduous-ra-casual', 'battery', '.srm'],
      ['jaguar', 'virtualjaguar-ra-casual', 'battery', '.srm'],
      ['colecovision', 'bluemsx-ra-casual', 'state', '.state'],
      ['msx', 'bluemsx-ra-casual', 'state', '.state'],
      ['msx2', 'bluemsx-ra-casual', 'state', '.state'],
      ['pokemini', 'pokemini-ra-casual', 'battery', '.srm'],
    ];
    for (const [systemId, coreId, kind, extension] of expectedTargets) {
      const target = harness.store.describeTarget(systemId, coreId);
      assert.equal(target.systemId, systemId);
      assert.equal(target.coreId, coreId);
      assert.equal(target.kind, kind);
      assert.equal(target.extension, extension);
    }
  } finally {
    harness.close();
  }
});

test('Famicom Disk System uses the Mesen battery-save contract', () => {
  const harness = createHarness();
  try {
    for (const coreId of ['mesen', 'mesen-ra-casual']) {
      assert.deepEqual(harness.store.describeTarget('fds', coreId), {
        systemId: 'fds',
        coreId,
        kind: 'battery',
        extension: '.srm',
        maxBytes: 512 * 1024,
      });
    }
  } finally {
    harness.close();
  }
});

test('stock-core RetroAchievements lanes retain automatic cloud-save targets', () => {
  const harness = createHarness();
  try {
    const expectedTargets = [
      ['arcade', 'fbneo', 'state', '.state', 16 * 1024 * 1024],
      ['neogeoaes', 'fbneo', 'state', '.state', 16 * 1024 * 1024],
      ['neogeoaes', 'fbalpha2012_neogeo', 'state', '.state', 16 * 1024 * 1024],
      ['n64', 'mupen64plus_next', 'battery', '.srm', 4 * 1024 * 1024],
      ['n64', 'mupen64plus_next-ra-casual', 'battery', '.srm', 4 * 1024 * 1024],
      ['nds', 'melonds', 'battery', '.sav', 16 * 1024 * 1024],
      ['psx', 'mednafen_psx_hw', 'battery', '.srm', 4 * 1024 * 1024],
      ['psx', 'beetle-psx-ra-casual', 'battery', '.srm', 4 * 1024 * 1024],
      ['psp', 'ppsspp', 'state', '.state', 64 * 1024 * 1024],
      ['segaSaturn', 'yabause', 'battery', '.srm', 4 * 1024 * 1024],
      ['segaSaturn', 'mednafen_saturn-ra-casual', 'battery', '.srm', 4 * 1024 * 1024],
      ['dreamcast', 'flycast', 'battery', '.srm', 4 * 1024 * 1024],
    ];
    for (const [systemId, coreId, kind, extension, maxBytes] of expectedTargets) {
      assert.deepEqual(harness.store.describeTarget(systemId, coreId), {
        systemId,
        coreId,
        kind,
        extension,
        maxBytes,
      });
    }
  } finally {
    harness.close();
  }
});

test('third-wave NeoCD and PC-88 achievement lanes retain their existing cloud-save formats', () => {
  const harness = createHarness();
  try {
    for (const [systemId, coreId, kind, extension] of [
      ['neocd', 'neocd-ra-casual', 'battery', '.srm'],
      ['pc88', 'quasi88-ra-casual', 'state', '.state'],
    ]) {
      const target = harness.store.describeTarget(systemId, coreId);
      assert.equal(target.systemId, systemId);
      assert.equal(target.coreId, coreId);
      assert.equal(target.kind, kind);
      assert.equal(target.extension, extension);
    }
  } finally {
    harness.close();
  }
});

test('NEC achievement companions use the same battery-save contract as their primary cores', () => {
  const harness = createHarness();
  try {
    for (const [systemId, coreId] of [
      ['pce', 'mednafen_pce_fast-ra-casual'],
      ['pcecd', 'mednafen_pce_fast-ra-casual'],
      ['pcfx', 'mednafen_pcfx-ra-casual'],
    ]) {
      const target = harness.store.describeTarget(systemId, coreId);
      assert.equal(target.systemId, systemId);
      assert.equal(target.coreId, coreId);
      assert.equal(target.kind, 'battery');
      assert.equal(target.extension, '.srm');
      assert.equal(target.maxBytes, 2 * 1024 * 1024);
    }
  } finally {
    harness.close();
  }
});

test('SuperGrafx primary and Geargrafx lanes use the isolated PCE battery-save namespace', () => {
  const harness = createHarness();
  try {
    for (const coreId of ['mednafen_pce', 'geargrafx']) {
      const target = harness.store.describeTarget('supergrafx', coreId);
      assert.equal(target.systemId, 'supergrafx');
      assert.equal(target.coreId, coreId);
      assert.equal(target.kind, 'battery');
      assert.equal(target.extension, '.srm');
      assert.equal(target.maxBytes, 2 * 1024 * 1024);
    }
  } finally {
    harness.close();
  }
});

test('ScummVM native save bundles remain private and versioned per user and game', () => {
  const harness = createHarness();
  try {
    const ticket = harness.store.issueTicket({
      userId: USER_A,
      systemId: 'scummvm',
      gameKey: 'Monkey Island 2',
      title: 'Monkey Island 2',
      coreId: 'scummvm',
    });
    const bundle = Buffer.from(JSON.stringify({
      format: 'emuhub-scummvm-native-saves-v1',
      files: [{ path: 'monkey2.s01', bytes: 'c2F2ZQ==' }],
    }));
    const first = harness.store.syncForTicket(ticket.token, USER_A, bundle, { baseRevision: 0 });
    assert.equal(first.version.kind, 'native-bundle');
    assert.equal(first.version.fileName.endsWith('.scummvmsaves'), true);
    assert.deepEqual(harness.store.readCurrentForTicket(ticket.token, USER_A).buffer, bundle);
    assert.equal(harness.store.verifyTicket(ticket.token, USER_B), null);
    for (const invalidBundle of [
      Buffer.from('not-json'),
      Buffer.from(JSON.stringify({ format: 'wrong', files: [] })),
      Buffer.from(JSON.stringify({
        format: 'emuhub-scummvm-native-saves-v1',
        files: [{ path: '../escape.s01', bytes: 'c2F2ZQ==' }],
      })),
      Buffer.from(JSON.stringify({
        format: 'emuhub-scummvm-native-saves-v1',
        files: [{ path: 'monkey2.s02', bytes: 'not base64!' }],
      })),
    ]) {
      assert.throws(
        () => harness.store.syncForTicket(ticket.token, USER_A, invalidBundle, { baseRevision: 1 }),
        (error) => error instanceof SaveSyncError && error.code === 'SAVE_SYNC_FORMAT_INVALID',
      );
    }
    assert.equal(harness.store.listInventory(USER_A)[0].versionCount, 1);
  } finally {
    harness.close();
  }
});

test('required roots and symlinked storage parents fail closed', () => {
  assert.throws(() => new SaveSyncStore(), /dataDir and configDir are required/);
  const harness = createHarness();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-save-sync-outside-'));
  try {
    fs.symlinkSync(outside, path.join(harness.dataDir, 'users'));
    const ticket = issueSnesTicket(harness.store);
    assert.throws(
      () => harness.store.syncForTicket(ticket.token, USER_A, Buffer.from('blocked'), { baseRevision: 0 }),
      (error) => error instanceof SaveSyncError && error.code === 'SAVE_SYNC_STORAGE_PATH',
    );
    assert.deepEqual(fs.readdirSync(outside), []);
  } finally {
    harness.close();
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('runtime saves are versioned, deduplicated, integrity checked, and private', () => {
  const harness = createHarness();
  try {
    const ticket = issueSnesTicket(harness.store);
    const firstBytes = Buffer.from('first-runtime-save');
    const first = harness.store.syncForTicket(ticket.token, USER_A, firstBytes, { baseRevision: 0 });
    assert.equal(first.conflict, false);
    assert.equal(first.deduplicated, false);
    assert.equal(first.version.revision, 1);

    const duplicate = harness.store.syncForTicket(ticket.token, USER_A, firstBytes, { baseRevision: 1 });
    assert.equal(duplicate.deduplicated, true);
    assert.equal(duplicate.version.revision, 1);

    const secondBytes = Buffer.from('second-runtime-save');
    const second = harness.store.syncForTicket(ticket.token, USER_A, secondBytes, { baseRevision: 1 });
    assert.equal(second.conflict, false);
    assert.equal(second.version.revision, 2);

    const latest = harness.store.readCurrentForTicket(ticket.token, USER_A);
    assert.deepEqual(latest.buffer, secondBytes);
    assert.equal(latest.version.revision, 2);

    const storedRow = harness.store.db.prepare('SELECT * FROM save_versions WHERE id = ?').get(second.version.id);
    const storedPath = path.join(harness.dataDir, storedRow.relative_path);
    assert.equal(fs.statSync(storedPath).mode & 0o777, 0o600);
    assert.equal(storedPath.startsWith(`${path.resolve(harness.dataDir)}${path.sep}`), true);
  } finally {
    harness.close();
  }
});

test('stale writes preserve both versions and never replace the current save', () => {
  const harness = createHarness();
  try {
    const ticket = issueSnesTicket(harness.store);
    const first = harness.store.syncForTicket(ticket.token, USER_A, Buffer.from('first'), { baseRevision: 0 });
    const second = harness.store.syncForTicket(ticket.token, USER_A, Buffer.from('second'), {
      baseRevision: first.version.revision,
    });
    const conflictBytes = Buffer.from('stale-device-save');
    const conflict = harness.store.syncForTicket(ticket.token, USER_A, conflictBytes, {
      baseRevision: first.version.revision,
    });

    assert.equal(conflict.conflict, true);
    assert.equal(conflict.version.status, 'history');
    assert.equal(conflict.current.revision, second.version.revision);
    assert.deepEqual(harness.store.readCurrentForTicket(ticket.token, USER_A).buffer, Buffer.from('second'));
    assert.deepEqual(harness.store.getVersionForUser(USER_A, conflict.version.id).buffer, conflictBytes);

    const inventory = harness.store.listInventory(USER_A);
    assert.equal(inventory.length, 1);
    assert.equal(inventory[0].revision, second.version.revision);
    assert.equal(inventory[0].versionCount, 3);
    assert.deepEqual(harness.store.getVersionForUser(USER_A, first.version.id).buffer, Buffer.from('first'));
    assert.equal(inventory[0].conflictCount, 0);
    const replay = harness.store.syncForTicket(ticket.token, USER_A, conflictBytes, { baseRevision: 1 });
    assert.equal(replay.conflict, true);
    assert.equal(replay.deduplicated, true);
    assert.equal(replay.version.id, conflict.version.id);
    const versions = harness.store.listVersionsForUser(USER_A, second.version.id);
    assert.equal(versions.length, 3);
    assert.equal(versions[0].id, second.version.id);
    assert.equal(versions[1].id, conflict.version.id);
    const restored = harness.store.restoreVersionForUser(USER_A, conflict.version.id);
    assert.equal(restored.version.revision, 4);
    assert.deepEqual(harness.store.readCurrentForTicket(ticket.token, USER_A).buffer, conflictBytes);
  } finally {
    harness.close();
  }
});

for (const keep of ['current', 'conflict']) {
  test('shared Web/PS5 concurrent progress: choose ' + keep + ', retain other even at current only', t => {
    const h = createHarness({ retentionPerGame: 1 });
    t.after(() => h.close());
    const s = h.store;
    const issue = (sourceClient, gameKey = 'Fixture') => s.issueTicket({
      userId: USER_A, systemId: 'gba', coreId: sourceClient === 'web' ? 'gba' : 'mgba', gameKey, sourceClient,
    });
    const put = (ticket, value, baseRevision) =>
      s.syncForTicket(ticket.token, USER_A, Buffer.alloc(8192, value), { baseRevision });
    put(issue('web'), 1, 0);
    const consoleSession = issue('ps5-native');
    const web = issue('web');
    for (const session of [consoleSession, web]) s.readCurrentForTicket(session.token, USER_A);
    const head = put(consoleSession, 2, 1).version;
    const other = put(web, 3, 1).version;
    assert.equal(put(web, 3, 1).version.id, other.id);
    s.setRetentionPerGame(1, {prune:true});
    const review = issue('ps5-native');
    assert.equal(review.latest.sourceClient, 'ps5-native');
    assert.equal(review.conflicts.length, 1);
    assert.equal(review.conflicts[0].sourceClient, 'web');
    assert.equal(review.conflicts[0].coreId, review.latest.coreId);
    assert.equal(issue('web','Another').conflicts.length, 0);
    const opts = {keep, expectedCurrentId:head.id, ticket: review.token};
    assert.equal(s.resolveConflictForUser(USER_B, other.id, opts), null);
    assert.throws(() => s.resolveConflictForUser(USER_A, other.id, {...opts, ticket:issue('web','Another').token}), {statusCode:403});
    assert.throws(() => s.restoreVersionForUser(USER_A, other.id), {code:'SAVE_SYNC_CHOICE_CHANGED'});
    const result = s.resolveConflictForUser(USER_A, other.id, opts);
    const next = issue('desktop-windows');
    assert.equal(next.latest.id, result.version.id);
    assert.deepEqual(next.conflicts, []);
    assert.equal(next.latest.sha256, keep === 'current' ? head.sha256 : other.sha256);
    assert.equal(next.latest.sourceClient, keep === 'current' ? 'ps5-native' : 'web');
    assert.equal(next.latest.id === head.id, keep === 'current');
    assert.notEqual(next.latest.id, other.id);
    const history = s.listVersionsForUser(USER_A, next.latest.id);
    assert.equal(history.length, 2);
    assert.equal(history[1].status, 'history');
    assert.deepEqual(s.getVersionForUser(USER_A, history[1].id).buffer, Buffer.alloc(8192, keep === 'current' ? 3 : 2));
    if (keep === 'current') {
      assert.throws(() => s.resolveConflictForUser(USER_A, other.id, opts), {code:'SAVE_SYNC_CHOICE_CHANGED'});
    } else {
      // Current-only retention pruned the redundant original, not the unchosen save.
      assert.equal(s.resolveConflictForUser(USER_A, other.id, opts), null);
    }
    put(next, 4, next.latest.revision);
    assert.equal(s.listInventory(USER_A)[0].versionCount, 1);
  });
}

test('upgrade preserves pre-client saves and does not guess a device for old versions', t => {
  const h = createHarness();
  const slot = issueSnesTicket(h.store);
  h.store.syncForTicket(slot.token, USER_A, Buffer.from('fixture'), { baseRevision: 0 });
  h.store.db.exec('ALTER TABLE save_versions DROP COLUMN history_order; ALTER TABLE save_versions DROP COLUMN source_client;');
  h.store.close();
  const reopened = new SaveSyncStore({dataDir:h.dataDir, configDir:h.configDir});
  t.after(() => { reopened.close(); fs.rmSync(h.root,{recursive:true,force:true}); });
  const existing = issueSnesTicket(reopened);
  assert.equal(existing.latest.sourceClient,'unknown');
  assert.deepEqual(existing.conflicts,[]);
  assert.equal(reopened.readCurrentForTicket(existing.token, USER_A).buffer.toString(),'fixture');
  const fresh = issueSnesTicket(reopened, USER_B);
  assert.equal(fresh.latest,null);
  assert.deepEqual(fresh.conflicts,[]);
  assert.equal(reopened.syncForTicket(fresh.token,USER_B,Buffer.from('first'),{baseRevision:0}).version.revision,1);
});

test('a quota failure rolls back the choice without dismissing the pending copy', t => {
  const h = createHarness({quotaBytes:1024});
  t.after(() => h.close());
  const t1 = issueSnesTicket(h.store);
  const active = h.store.syncForTicket(t1.token,USER_A,Buffer.alloc(512,1),{baseRevision:0}).version;
  const other = h.store.syncForTicket(t1.token,USER_A,Buffer.alloc(512,2)).version;
  assert.throws(() => h.store.resolveConflictForUser(USER_A,other.id,{keep:'conflict',expectedCurrentId:active.id}),
    {code:'SAVE_SYNC_QUOTA_EXCEEDED'});
  const check = issueSnesTicket(h.store);
  assert.equal(check.latest.id,active.id);
  assert.equal(check.conflicts[0].id,other.id);
  assert.equal(h.store.getVersionForUser(USER_A,other.id).buffer[0],2);
});

test('a stale decision never changes the new head or discards another pending save', t => {
  const h = createHarness({ retentionPerGame: 2 });
  t.after(() => h.close());
  const s = h.store;
  const t1 = issueSnesTicket(s);
  const put = (text, baseRevision) => s.syncForTicket(t1.token, USER_A, Buffer.from(text), {baseRevision}).version;
  assert.throws(() => put('orphan', 31), {code:'SAVE_SYNC_BASE_MISSING'});
  const old = put('a',0);
  const b = put('b');
  const c = put('c',99);
  const head = put('d',old.revision);
  assert.throws(() => s.resolveConflictForUser(USER_A, b.id, {keep:'conflict', expectedCurrentId:old.id}), {code:'SAVE_SYNC_CHOICE_CHANGED'});
  assert.equal(issueSnesTicket(s).conflicts.length, 2);
  s.resolveConflictForUser(USER_A, b.id, {keep:'current', expectedCurrentId:head.id});
  assert.deepEqual(issueSnesTicket(s).conflicts.map(v=>v.id), [c.id]);
  assert.equal(put('b').id, b.id);
  assert.equal(issueSnesTicket(s).latest.id,head.id);
});

test('unknown and future save bases still require review', () => {
  const harness = createHarness();
  try {
    const ticket = issueSnesTicket(harness.store);
    const current = harness.store.syncForTicket(ticket.token, USER_A, Buffer.from('current'), { baseRevision: 0 });
    for (const baseRevision of [undefined, 99]) {
      const response = harness.store.syncForTicket(ticket.token, USER_A, Buffer.from('unconfirmed'), { baseRevision });
      assert.equal(response.version.status, 'conflict');
      assert.equal(response.current.id, current.version.id);
    }
    assert.equal(harness.store.listInventory(USER_A)[0].conflictCount, 2);
  } finally {
    harness.close();
  }
});

test('keeps two previous saves plus the current save by default', () => {
  const harness = createHarness();
  try {
    const { store } = harness;
    const ticket = issueSnesTicket(store);
    let current;
    for (let revision = 0; revision < 5; revision++) {
      current = store.syncForTicket(ticket.token, USER_A, Buffer.from(String(revision)), { baseRevision: revision });
    }
    const versions = store.listVersionsForUser(USER_A, current.version.id);
    assert.deepEqual(versions.map(v => v.revision), [5, 4, 3]);
    assert.equal(versions[0].current, true);
  } finally {
    harness.close();
  }
});

test('lists bounded save history and restores an older revision as the new current save', () => {
  const harness = createHarness({ retentionPerGame: 2 });
  try {
    const ticket = issueSnesTicket(harness.store);
    const first = harness.store.syncForTicket(ticket.token, USER_A, Buffer.from('first'), { baseRevision: 0 });
    const second = harness.store.syncForTicket(ticket.token, USER_A, Buffer.from('second'), { baseRevision: first.version.revision });
    const versions = harness.store.listVersionsForUser(USER_A, second.version.id);
    assert.equal(versions.length, 2);
    assert.equal(versions[0].current, true);
    assert.equal(versions[1].revision, first.version.revision);

    const restored = harness.store.restoreVersionForUser(USER_A, first.version.id);
    assert.equal(restored.deduplicated, false);
    assert.equal(restored.version.revision, 3);
    assert.deepEqual(harness.store.readCurrentForTicket(ticket.token, USER_A).buffer, Buffer.from('first'));
    assert.equal(harness.store.listInventory(USER_A)[0].versionCount, 2);
  } finally {
    harness.close();
  }
});

test('deleting a save slot removes every retained version and revokes active runtime tickets', () => {
  const harness = createHarness({ retentionPerGame: 3 });
  try {
    const ticket = issueSnesTicket(harness.store);
    const first = harness.store.syncForTicket(ticket.token, USER_A, Buffer.from('first'), { baseRevision: 0 });
    const second = harness.store.syncForTicket(ticket.token, USER_A, Buffer.from('second'), { baseRevision: first.version.revision });
    const storedPaths = harness.store.db.prepare(`
      SELECT relative_path FROM save_versions WHERE user_id = ? ORDER BY revision
    `).all(USER_A).map((row) => path.join(harness.dataDir, row.relative_path));
    assert.equal(storedPaths.length, 2);
    assert.equal(storedPaths.every((storedPath) => fs.existsSync(storedPath)), true);

    assert.equal(harness.store.deleteSlotForUser(USER_B, second.version.id), null);
    const deleted = harness.store.deleteSlotForUser(USER_A, second.version.id);
    assert.equal(deleted.deletedVersions, 2);
    assert.equal(deleted.systemId, 'snes');
    assert.equal(harness.store.listInventory(USER_A).length, 0);
    assert.equal(harness.store.listVersionsForUser(USER_A, second.version.id).length, 0);
    assert.equal(harness.store.verifyTicket(ticket.token, USER_A), null);
    assert.equal(storedPaths.every((storedPath) => !fs.existsSync(storedPath)), true);
  } finally {
    harness.close();
  }
});

test('deleting user save data removes only that account files, rows, and tickets', () => {
  const harness = createHarness({ retentionPerGame: 3 });
  try {
    const aliceTicket = issueSnesTicket(harness.store, USER_A);
    const bobTicket = issueSnesTicket(harness.store, USER_B);
    harness.store.syncForTicket(aliceTicket.token, USER_A, Buffer.from('alice'), { baseRevision: 0 });
    harness.store.syncForTicket(bobTicket.token, USER_B, Buffer.from('bob'), { baseRevision: 0 });
    const aliceRoot = path.join(harness.dataDir, 'users', USER_A);
    const bobRoot = path.join(harness.dataDir, 'users', USER_B);

    assert.deepEqual(harness.store.deleteUserData(USER_A), { deletedVersions: 1 });
    assert.equal(fs.existsSync(aliceRoot), false);
    assert.equal(fs.existsSync(bobRoot), true);
    assert.equal(harness.store.listInventory(USER_A).length, 0);
    assert.equal(harness.store.listInventory(USER_B).length, 1);
    assert.equal(harness.store.verifyTicket(aliceTicket.token, USER_A), null);
    assert.notEqual(harness.store.verifyTicket(bobTicket.token, USER_B), null);
  } finally {
    harness.close();
  }
});

test('deleting by a pruned inventory revision safely resolves the current owner-bound slot', () => {
  const harness = createHarness({ retentionPerGame: 2 });
  try {
    const ticket = issueSnesTicket(harness.store);
    const first = harness.store.syncForTicket(ticket.token, USER_A, Buffer.from('first'), { baseRevision: 0 });
    const second = harness.store.syncForTicket(ticket.token, USER_A, Buffer.from('second'), { baseRevision: first.version.revision });
    harness.store.syncForTicket(ticket.token, USER_A, Buffer.from('third'), { baseRevision: second.version.revision });
    assert.equal(harness.store.getVersionForUser(USER_A, first.version.id), null);

    const slotHint = {
      systemId: 'snes',
      gameKey: 'Chrono Trigger (USA)',
      coreId: 'snes9x',
    };
    assert.equal(harness.store.deleteSlotForUser(USER_B, first.version.id, slotHint), null);
    const deleted = harness.store.deleteSlotForUser(USER_A, first.version.id, slotHint);
    assert.equal(deleted.deletedVersions, 2);
    assert.equal(harness.store.listInventory(USER_A).length, 0);
    assert.equal(harness.store.verifyTicket(ticket.token, USER_A), null);
  } finally {
    harness.close();
  }
});

test('size limits, quota, and ticket expiration fail closed', () => {
  let now = 1_000_000;
  const harness = createHarness({ quotaBytes: 1024, ticketTtlMs: 60_000, now: () => now });
  try {
    const ticket = issueSnesTicket(harness.store);
    assert.throws(
      () => harness.store.syncForTicket(ticket.token, USER_A, Buffer.alloc(0), { baseRevision: 0 }),
      (error) => error.code === 'SAVE_SYNC_SIZE_INVALID' && error.statusCode === 413,
    );
    const first = harness.store.syncForTicket(ticket.token, USER_A, Buffer.alloc(700, 1), { baseRevision: 0 });
    assert.equal(first.version.revision, 1);
    assert.throws(
      () => harness.store.syncForTicket(ticket.token, USER_A, Buffer.alloc(700, 2), { baseRevision: 1 }),
      (error) => error.code === 'SAVE_SYNC_QUOTA_EXCEEDED' && error.statusCode === 507,
    );
    now += 60_001;
    assert.equal(harness.store.verifyTicket(ticket.token, USER_A), null);
    assert.throws(
      () => harness.store.readCurrentForTicket(ticket.token, USER_A),
      (error) => error.code === 'SAVE_SYNC_TICKET_INVALID' && error.statusCode === 401,
    );
  } finally {
    harness.close();
  }
});

test('retention removes old non-current files while preserving the newest revisions', () => {
  const harness = createHarness({ retentionPerGame: 3 });
  try {
    const ticket = issueSnesTicket(harness.store);
    let baseRevision = 0;
    for (let index = 1; index <= 5; index += 1) {
      const result = harness.store.syncForTicket(
        ticket.token,
        USER_A,
        Buffer.from(`save-${index}`),
        { baseRevision },
      );
      baseRevision = result.version.revision;
    }
    const rows = harness.store.db.prepare(`
      SELECT revision, is_current FROM save_versions
      WHERE user_id = ? ORDER BY revision ASC
    `).all(USER_A);
    assert.deepEqual(rows.map((row) => Number(row.revision)), [3, 4, 5]);
    assert.deepEqual(rows.map((row) => Number(row.is_current)), [0, 0, 1]);
    assert.equal(harness.store.listInventory(USER_A)[0].versionCount, 3);
  } finally {
    harness.close();
  }
});
