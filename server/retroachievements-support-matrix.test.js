const assert = require('node:assert/strict');
const test = require('node:test');

const {
  SUPPORT_ENTRIES,
  buildRetroAchievementsSupportMatrix,
  isRetroAchievementsCanaryLaunchAllowed,
  isRetroAchievementsRuntimeQualified,
} = require('./retroachievements-support-matrix');

test('publishes one unique provider-supported EmuHub system row', () => {
  const ids = SUPPORT_ENTRIES.map((entry) => entry.systemId);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('snes'));
  assert.ok(ids.includes('fds'));
  assert.ok(ids.includes('gamecube'));
  assert.ok(ids.includes('wii'));
  assert.ok(ids.includes('ps2'));
  assert.ok(ids.includes('supergrafx'));
  assert.ok(ids.includes('neogeoaes'));
  assert.ok(ids.includes('pc88'));
  assert.ok(ids.includes('colecovision'));
  assert.ok(ids.includes('msx'));
  assert.ok(ids.includes('msx2'));
  assert.ok(!ids.includes('c64'));
});

test('qualified Neo Geo and SuperGrafx keep their exact-game player gates', () => {
  for (const systemId of ['neogeoaes', 'supergrafx']) {
    assert.equal(isRetroAchievementsCanaryLaunchAllowed({ systemId }), false);
    assert.equal(isRetroAchievementsCanaryLaunchAllowed({ systemId, canaryOptIn: true, role: 'player' }), false);
    assert.equal(isRetroAchievementsCanaryLaunchAllowed({ systemId, canaryOptIn: true, role: 'admin' }), true);
  }
  assert.equal(isRetroAchievementsCanaryLaunchAllowed({
    systemId: 'neogeoaes', canaryOptIn: true, role: 'player', gameKey: 'mslug',
    neoGeoCookieAuth: true, neoGeoOrdinaryMslugEnabled: true,
  }), true);
  assert.equal(isRetroAchievementsCanaryLaunchAllowed({
    systemId: 'neogeoaes', canaryOptIn: true, role: 'player', gameKey: 'other',
    neoGeoCookieAuth: true, neoGeoOrdinaryMslugEnabled: true,
  }), false);
  assert.equal(isRetroAchievementsCanaryLaunchAllowed({
    systemId: 'supergrafx', canaryOptIn: true, role: 'player', superGrafxPlayerEnabled: '1',
  }), true);
  for (const systemId of ['ps2', 'gamecube', 'wii']) {
    assert.equal(isRetroAchievementsCanaryLaunchAllowed({ systemId, canaryOptIn: true, role: 'admin' }), false);
  }
  assert.equal(isRetroAchievementsCanaryLaunchAllowed({ systemId: 'snes' }), true);
});

test('marks only installed qualified lanes runtime-ready', () => {
  const matrix = buildRetroAchievementsSupportMatrix({
    snes: { ready: true, status: 'RA_CORE_READY' },
    segaMD: { ready: true, status: 'RA_CORE_READY' },
    segaCD: { ready: false, status: 'RA_CORE_MISSING' },
    gb: { ready: true, status: 'RA_CORE_READY' },
    gbc: { ready: true, status: 'RA_CORE_READY' },
    gba: { ready: true, status: 'RA_CORE_READY' },
    nes: { ready: true, status: 'RA_CORE_READY' },
  });
  assert.equal(matrix.summary.ready, 6);
  assert.equal(matrix.summary.artifactReady, 6);
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'snes').runtimeReady, true);
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'snes').artifactReady, true);
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'segaCD').runtimeReady, false);
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'segaCD').artifactReady, false);
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'segaGG').runtimeReady, false);
  assert.ok(matrix.summary.providerSupported > matrix.summary.ready);
});

test('publishes verified browser lanes while keeping standalone gaps explicit', () => {
  const matrix = buildRetroAchievementsSupportMatrix({});
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'psx').qualification, 'qualified');
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'segaSaturn').qualification, 'qualified');
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'arcade').qualification, 'qualified');
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'gamecube').qualification, 'standalone_gap');
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'wii').qualification, 'standalone_gap');
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'ps2').qualification, 'standalone_gap');
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'supergrafx').qualification, 'qualified');
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'neogeoaes').qualification, 'qualified');
  assert.equal(matrix.systems.find((entry) => entry.systemId === 'colecovision').qualification, 'qualified');
  for (const systemId of ['gamecube', 'wii', 'ps2']) {
    assert.equal(matrix.systems.find((entry) => entry.systemId === systemId).runtimeReady, false);
    assert.equal(isRetroAchievementsRuntimeQualified(systemId), false);
  }
  assert.equal(isRetroAchievementsRuntimeQualified('neogeoaes'), true);
  assert.equal(isRetroAchievementsRuntimeQualified('supergrafx'), true);
  assert.ok(matrix.providerUnsupported.includes('Commodore 64'));
  assert.ok(!matrix.notInEmuHub.includes('Famicom Disk System'));
  assert.ok(!matrix.notInEmuHub.includes('PlayStation 2'));
});

test('qualified Coleco, Neo Geo and SuperGrafx still require installed cores', () => {
  const matrix = buildRetroAchievementsSupportMatrix({
    colecovision: { ready: true, status: 'RA_CORE_READY' },
    neogeoaes: { ready: true, status: 'RA_CORE_READY' },
    supergrafx: { ready: true, status: 'RA_CORE_READY' },
  });
  for (const systemId of ['colecovision', 'neogeoaes', 'supergrafx']) {
    const system = matrix.systems.find((entry) => entry.systemId === systemId);
    assert.equal(system.artifactReady, true);
    assert.equal(system.runtimeReady, true);
  }
  assert.equal(matrix.summary.qualifying, 0);
});

test('reports Web readiness separately without changing provider scope or qualification', () => {
  const installed = Object.fromEntries(SUPPORT_ENTRIES.map(({ systemId }) => [systemId, { ready: true }]));
  const matrix = buildRetroAchievementsSupportMatrix(installed);
  assert.equal(matrix.schema, 2);
  assert.equal(matrix.systems.length, 47);
  assert.deepEqual(matrix.summary, {
    providerSupported: 47, artifactReady: 47, ready: 44,
    qualifying: 0, replacementRequired: 0, standaloneGap: 3,
  });
  assert.deepEqual(matrix.webSummary, { supported: 44, ready: 44, pending: 0, nativeFuture: 3 });
  assert.deepEqual(matrix.systems.filter((item) => !item.runtimeReady).map((item) => item.systemId),
    ['ps2', 'gamecube', 'wii']);

  installed.snes.ready = false;
  assert.deepEqual(buildRetroAchievementsSupportMatrix(installed).webSummary,
    { supported: 44, ready: 43, pending: 1, nativeFuture: 3 });
  assert.deepEqual(buildRetroAchievementsSupportMatrix().webSummary,
    { supported: 44, ready: 0, pending: 44, nativeFuture: 3 });
});

test('reports installed qualified PlayStation and Saturn artifacts as runtime-ready', () => {
  const matrix = buildRetroAchievementsSupportMatrix({
    psx: { ready: true, status: 'RA_STOCK_CORE_READY' },
    segaSaturn: { ready: true, status: 'RA_CORE_READY' },
  });
  const psx = matrix.systems.find((entry) => entry.systemId === 'psx');
  const saturn = matrix.systems.find((entry) => entry.systemId === 'segaSaturn');
  assert.equal(psx.artifactReady, true);
  assert.equal(psx.artifactStatus, 'RA_STOCK_CORE_READY');
  assert.equal(psx.runtimeReady, true);
  assert.equal(saturn.artifactReady, true);
  assert.equal(saturn.runtimeReady, true);
  assert.equal(matrix.summary.artifactReady, 2);
  assert.equal(matrix.summary.ready, 2);
  assert.equal(matrix.summary.qualifying, 0);
  assert.equal(matrix.summary.standaloneGap, 3);
});

test('qualifies PlayStation and Saturn while unknown systems still fail closed', () => {
  assert.equal(isRetroAchievementsRuntimeQualified('snes'), true);
  assert.equal(isRetroAchievementsRuntimeQualified('psx'), true);
  assert.equal(isRetroAchievementsRuntimeQualified('segaSaturn'), true);
  assert.equal(isRetroAchievementsRuntimeQualified('colecovision'), true);
  assert.equal(isRetroAchievementsRuntimeQualified('unknown'), false);
});

test('publishes all qualified Sega lanes on their isolated Genesis Plus GX companion', () => {
  for (const systemId of ['segaMD', 'segaCD', 'segaGG', 'segaMS', 'segaSG']) {
    const entry = SUPPORT_ENTRIES.find((candidate) => candidate.systemId === systemId);
    assert.equal(entry?.qualification, 'qualified', systemId);
    assert.equal(entry?.coreId, 'genesis-plus-gx-ra-casual', systemId);
  }
});

test('publishes the three live-qualified Game Boy family lanes', () => {
  const expected = {
    gb: 'gambatte-ra-casual',
    gbc: 'gambatte-ra-casual',
    gba: 'mgba-ra-casual',
  };
  for (const [systemId, coreId] of Object.entries(expected)) {
    const entry = SUPPORT_ENTRIES.find((candidate) => candidate.systemId === systemId);
    assert.equal(entry?.qualification, 'qualified', systemId);
    assert.equal(entry?.coreId, coreId, systemId);
  }
});

test('publishes the live-qualified NES cartridge lane and isolated FDS qualification lane', () => {
  const entry = SUPPORT_ENTRIES.find((candidate) => candidate.systemId === 'nes');
  assert.equal(entry?.qualification, 'qualified');
  assert.equal(entry?.coreId, 'fceumm-ra-casual');
  assert.match(entry?.note || '', /cartridge media only/i);
  assert.match(entry?.note || '', /FDS is isolated in its own Mesen lane/i);
  const fds = SUPPORT_ENTRIES.find((candidate) => candidate.systemId === 'fds');
  assert.equal(fds?.qualification, 'qualified');
  assert.equal(fds?.coreId, 'mesen-ra-casual');
  assert.match(fds?.note || '', /disksys\.rom BIOS is verified/i);
  assert.match(fds?.note || '', /local FDS media is mounted/i);
});

test('publishes isolated NeoCD and PC-88 companions without replacing their normal cores', () => {
  const neocd = SUPPORT_ENTRIES.find((candidate) => candidate.systemId === 'neocd');
  assert.equal(neocd?.qualification, 'qualified');
  assert.equal(neocd?.coreId, 'neocd-ra-casual');
  const pc88 = SUPPORT_ENTRIES.find((candidate) => candidate.systemId === 'pc88');
  assert.equal(pc88?.qualification, 'qualified');
  assert.equal(pc88?.coreId, 'quasi88-ra-casual');
});
