const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const remoteCheats = require('./remote-cheats');

test('exports the GameHacking search and game-detail helpers used by server routes', () => {
  assert.equal(typeof remoteCheats.searchGameHackingCheatGames, 'function');
  assert.equal(typeof remoteCheats.fetchGameHackingCheatsForGameId, 'function');
  assert.equal(typeof remoteCheats.deleteRemoteCheatForGame, 'function');
});

test('reports unsupported systems without making a provider request', async () => {
  const result = await remoteCheats.searchGameHackingCheatGames({
    systemId: 'unsupported-test-system',
    title: 'Test Game',
    gameKey: 'test-game',
  });

  assert.deepEqual(result, {
    provider: 'gamehacking',
    query: 'Test Game',
    supported: false,
    results: [],
  });
});

test('uses exact Libretro folders for systems with otherwise ambiguous or missing matches', () => {
  const folders = Object.fromEntries([
    'NEC - PC Engine - TurboGrafx 16',
    'NEC - PC Engine CD - TurboGrafx-CD',
    'NEC - PC Engine SuperGrafx',
    'Microsoft - MSX',
    'Microsoft - MSX2',
    'Mattel - Intellivision',
    'FBNeo - Arcade Games',
    'Sinclair - ZX Spectrum +3',
    'TIC-80',
    'Wolfenstein 3D',
  ].map((name) => [name, []]));
  const candidates = remoteCheats.__test.buildFolderCandidates;
  assert.deepEqual(candidates({ folders }, 'pcecd'), ['NEC - PC Engine CD - TurboGrafx-CD']);
  assert.deepEqual(candidates({ folders }, 'supergrafx'), ['NEC - PC Engine SuperGrafx']);
  assert.deepEqual(candidates({ folders }, 'msx'), ['Microsoft - MSX']);
  assert.deepEqual(candidates({ folders }, 'msx2'), ['Microsoft - MSX2']);
  assert.deepEqual(candidates({ folders }, 'intv'), ['Mattel - Intellivision']);
  assert.deepEqual(candidates({ folders }, 'arcade'), ['FBNeo - Arcade Games']);
  assert.deepEqual(candidates({ folders }, 'zxspectrum'), ['Sinclair - ZX Spectrum +3']);
  assert.deepEqual(candidates({ folders }, 'tic80'), ['TIC-80']);
  assert.deepEqual(candidates({ folders }, 'wolf3d'), ['Wolfenstein 3D']);
});

test('maps the current Jaguar and Lynx system IDs to their GameHacking codes', () => {
  assert.equal(remoteCheats.__test.getGameHackingSystemCode('atarijaguar'), 'jag');
  assert.equal(remoteCheats.__test.getGameHackingSystemCode('atarilynx'), 'lnx');
  assert.equal(remoteCheats.__test.getGameHackingSystemCode('switch2'), null);
});

test('matches provider titles when only word boundaries differ', () => {
  const variant = {
    label: 'Act Raiser',
    fullKey: 'act raiser',
    baseKey: 'act raiser',
  };

  assert.equal(remoteCheats.__test.scoreGameHackingResult(variant, 'ActRaiser'), 100);
});

test('keeps curated Zelda fallback cheats attributed to GameHacking', async (t) => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-cheats-'));
  t.after(() => fs.rmSync(configDir, { recursive: true, force: true }));

  const result = await remoteCheats.fetchRemoteCheatsForGame(configDir, {
    systemId: 'nes',
    gameKey: 'Legend of Zelda, The (USA) (Rev A)',
    title: 'The Legend of Zelda',
    slug: 'legend-of-zelda',
  }, { bootstrapCatalog: false });

  const curatedCheats = result.cheats.filter((cheat) => String(cheat.id || '').startsWith('curated-'));
  assert.equal(curatedCheats.length, 9);
  assert.equal(curatedCheats.every((cheat) => cheat.source === 'gamehacking'), true);
  assert.equal(curatedCheats.every((cheat) => cheat.deletable === true), true);
  assert.equal(curatedCheats.some((cheat) => cheat.code === 'AVVLAUSZ'), true);
});

test('administrator deletion permanently suppresses one legacy GameHacking fallback row', async (t) => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-cheats-legacy-delete-'));
  t.after(() => fs.rmSync(configDir, { recursive: true, force: true }));
  const game = {
    systemId: 'nes',
    gameKey: 'Legend of Zelda, The (USA) (Rev A)',
    title: 'The Legend of Zelda',
    slug: 'legend-of-zelda',
  };
  const before = await remoteCheats.fetchRemoteCheatsForGame(configDir, game, { bootstrapCatalog: false });
  const target = before.cheats.find((cheat) => cheat.code === 'AVVLAUSZ');
  assert.equal(target?.id, 'curated-nes-legend-of-zelda-1');
  assert.equal(target?.deletable, true);

  const removed = remoteCheats.deleteRemoteCheatForGame(configDir, game, target.id);
  assert.equal(removed?.id, target.id);
  assert.equal(remoteCheats.deleteRemoteCheatForGame(configDir, game, target.id), null);

  const after = await remoteCheats.fetchRemoteCheatsForGame(configDir, game, { bootstrapCatalog: false });
  assert.equal(after.cheats.some((cheat) => cheat.id === target.id), false);
  assert.equal(after.cheats.filter((cheat) => String(cheat.id || '').startsWith('curated-')).length, 8);
  const persisted = JSON.parse(fs.readFileSync(path.join(configDir, 'remote-cheats', 'custom-cheats.json'), 'utf8'));
  assert.deepEqual(persisted.hiddenCheatIds['nes:Legend of Zelda, The (USA) (Rev A)'], [target.id]);
});

test('deletes only the exact administrator-added cheat for the exact game', async (t) => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-cheats-delete-'));
  t.after(() => fs.rmSync(configDir, { recursive: true, force: true }));

  const first = remoteCheats.addRemoteCheatForGame(configDir, {
    systemId: 'nes',
    gameKey: 'Game A (USA)',
  }, {
    title: 'First custom cheat',
    code: 'FIRST',
    source: 'custom',
  });
  const second = remoteCheats.addRemoteCheatForGame(configDir, {
    systemId: 'nes',
    gameKey: 'Game A (USA)',
  }, {
    title: 'Imported cheat',
    code: 'SECOND',
    source: 'gamehacking',
  });
  const otherGame = remoteCheats.addRemoteCheatForGame(configDir, {
    systemId: 'nes',
    gameKey: 'Game B (USA)',
  }, {
    title: 'Other game cheat',
    code: 'OTHER',
    source: 'custom',
  });

  assert.equal(remoteCheats.deleteRemoteCheatForGame(configDir, {
    systemId: 'nes',
    gameKey: 'Game A (USA)',
  }, first.id)?.id, first.id);
  assert.equal(remoteCheats.deleteRemoteCheatForGame(configDir, {
    systemId: 'nes',
    gameKey: 'Game A (USA)',
  }, first.id), null);

  const gameA = await remoteCheats.fetchRemoteCheatsForGame(configDir, {
    systemId: 'nes',
    gameKey: 'Game A (USA)',
    title: 'Game A',
  }, { bootstrapCatalog: false });
  const gameB = await remoteCheats.fetchRemoteCheatsForGame(configDir, {
    systemId: 'nes',
    gameKey: 'Game B (USA)',
    title: 'Game B',
  }, { bootstrapCatalog: false });
  assert.deepEqual(gameA.cheats.map((cheat) => cheat.id), [second.id]);
  assert.equal(gameA.cheats.every((cheat) => cheat.deletable === true), true);
  assert.deepEqual(gameB.cheats.map((cheat) => cheat.id), [otherGame.id]);
  assert.throws(
    () => remoteCheats.deleteRemoteCheatForGame(configDir, {
      systemId: 'nes',
      gameKey: 'Game A (USA)',
    }, 'libretro-0'),
    /Only administrator-added or legacy GameHacking cheats can be deleted/,
  );
});
