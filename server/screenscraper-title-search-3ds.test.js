'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const pick = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const context = vm.createContext({ path, getOptionalSystemRegistry: () => null, ssApiRequest: () => { throw new Error('Unexpected live request'); } });
vm.runInContext([
  pick('function normalizeGameTitle(', 'function getPrettySystemTitle('),
  pick('function getPrettySystemTitle(', 'function normalizeAmigaScrapeTitle('),
  pick('function normalize3dsSceneScrapeTitle(', 'function ensureDirectory('),
  pick('function normalizeScreenScraperSearchKey(', 'function persistMediaScrapeResults('),
].join('\n'), context);

test('native library names use Nintendo branding without changing IDs', () => {
  assert.equal(vm.runInContext('getPrettySystemTitle("3ds", "3ds")', context), 'Nintendo 3DS');
  assert.equal(vm.runInContext('getPrettySystemTitle("nds", "nds")', context), 'Nintendo DS');
});

test('3DS fallback strips platform suffix and finds an exact game after a broad provider search', async () => {
  const query = vm.runInContext(
    'buildMediaScrapeFallbackQuery("3ds", { title: "Harvest Moon The Lost Valley 3DS" }, "Harvest Moon The Lost Valley (US) 3DS", "Harvest Moon The Lost Valley (US) 3DS.3ds")',
    context,
  );
  assert.equal(query, 'Harvest Moon The Lost Valley');

  const requests = [];
  context.mockRequest = async (_endpoint, { extra }) => {
    requests.push(extra.recherche);
    if (extra.recherche !== 'harvest moon') return { response: { jeux: [] } };
    return { response: { jeux: [
      { id: 'wrong', nom: 'Harvest Moon - The Tale Of Two Towns' },
      { id: 'right', nom: 'Harvest Moon - The Lost Valley' },
    ] } };
  };
  context.query = query;
  const match = await vm.runInContext(
    'findScreenScraperGameByTitle({}, 17, query, mockRequest, { strictMatch: true })',
    context,
  );
  assert.equal(match.id, 'right');
  assert.ok(requests.includes('harvest moon'));
});

test('3DS title search does not mistake the remake for the original Mario game', async () => {
  context.mockRequest = async () => ({ response: { jeux: [
    { id: 'remake', nom: "Mario And Luigi - Superstar Saga Bowser's Minions" },
  ] } });
  const match = await vm.runInContext(
    'findScreenScraperGameByTitle({}, 17, "Mario & Luigi Superstar Saga", mockRequest, { strictMatch: true })',
    context,
  );
  assert.equal(match, null);
});

test('Wii U fallback rejects a merely related title', async () => {
  context.mockRequest = async () => ({ response: { jeux: [
    { id: 'different', nom: 'Blackjack 21' },
  ] } });
  const match = await vm.runInContext(
    'findScreenScraperGameByTitle({}, 18, "Blackjack", mockRequest, { strictMatch: true })',
    context,
  );
  assert.equal(match, null);
  assert.match(source, /strictMatch: sysId === '3ds' \|\| sysId === 'wiiu' \|\| sysId === 'switch'/);
});

test('3DS scene releases use the game title rather than release-group labels', () => {
  const cases = [
    ['Mega_Man_Legacy_Collection_3DS-VENOM', 'v-mmlgc.3ds', 'Mega Man Legacy Collection'],
    ['Pokemon_Alpha_Sapphire_3DS-VENOM', 'v-pkmas.3ds', 'Pokemon Alpha Sapphire'],
    ['Pokemon_Omega_Ruby_3DS-VENOM', 'v-pkmor.3ds', 'Pokemon Omega Ruby'],
    ['Pokemon_Rumble_World_USA_3DS-SUXXORS', 'sxs-pmrw.3ds', 'Pokemon Rumble World'],
    ['Pokemon.X.3DS-CONTRAST', 'ctr-ekja.3ds', 'Pokemon X'],
    ['Pokemon.Y.3DS-CONTRAST', 'ctr-ek2a.3ds', 'Pokemon Y'],
    ['SEGA_3D_Classics_Collection_3DS-VENOM', 'v-s3dcc.3ds', 'SEGA 3D Classics Collection'],
    ['The_Legend_of_Legacy_3DS-VENOM', 'v-lolgc.3ds', 'The Legend of Legacy'],
  ];
  for (const [key, rom, expected] of cases) {
    const sourceFile = `${key}/${rom}`;
    context.game = { title: key.replace(/[_-]/g, ' '), source_file: sourceFile };
    context.key = key;
    context.sourceFile = sourceFile;
    assert.equal(vm.runInContext('buildMediaScrapeFallbackQuery("3ds", game, key, sourceFile)', context), expected);
  }
});

test('3DS provider spellings recover accented Pokemon titles without accepting related games', async () => {
  const requests = [];
  context.mockRequest = async (_endpoint, { extra }) => {
    requests.push(extra.recherche);
    if (extra.recherche !== 'Pok\u00e9mon X') return { response: { jeux: [] } };
    return { response: { jeux: [
      { id: 'wrong', nom: 'Pok\u00e9mon Y' },
      { id: 'right', nom: 'Pok\u00e9mon X' },
    ] } };
  };
  const match = await vm.runInContext(
    'findScreenScraperGameByTitle({}, 17, "Pokemon X", mockRequest, { strictMatch: true })',
    context,
  );
  assert.equal(match?.id, 'right');
  assert.equal(requests[0], 'Pok\u00e9mon X');
  assert.equal(vm.runInContext('scoreScreenScraperGameMatch({ nom: "Pok\u00e9mon Y" }, "Pokemon X", true).score', context), 0);
  assert.equal(vm.runInContext('scoreScreenScraperGameMatch({ nom: "Pok\u00e9mon X" }, "Pokemon X").score', context), 0);
});

test('3DS Luigi possessive spelling finds the exact sequel, not the original', async () => {
  const requests = [];
  context.mockRequest = async (_endpoint, { extra }) => {
    requests.push(extra.recherche);
    if (extra.recherche !== "Luigi's Mansion 2") return { response: { jeux: [] } };
    return { response: { jeux: [
      { id: 'original', nom: "Luigi's Mansion" },
      { id: 'sequel', nom: "Luigi's Mansion 2" },
    ] } };
  };
  const match = await vm.runInContext(
    'findScreenScraperGameByTitle({}, 17, "Luigis Mansion 2", mockRequest, { strictMatch: true })',
    context,
  );
  assert.equal(match?.id, 'sequel');
  assert.equal(requests[0], "Luigi's Mansion 2");
});

test('3DS shared release folders resolve only their named game variants', () => {
  for (const leaf of ['Moon', 'Sun']) {
    context.game = { title: `${leaf} (USA)` };
    context.key = `${leaf} (USA)`;
    context.sourceFile = `Pokemon Sun and Moon Retail/${leaf} (USA).3ds`;
    assert.equal(vm.runInContext('buildMediaScrapeFallbackQuery("3ds", game, key, sourceFile)', context), `Pokemon ${leaf}`);
  }
  context.game = { title: 'Moon (USA)' };
  context.key = 'Moon (USA)';
  context.sourceFile = 'Unrelated Collection/Moon (USA).3ds';
  assert.equal(vm.runInContext('buildMediaScrapeFallbackQuery("3ds", game, key, sourceFile)', context), 'Moon');
});

test('3DS renamed releases use exact ScreenScraper titles for all media types', async () => {
  const cases = [
    ['Luigis_Mansion_Dark_Moon', "Luigi's Mansion 2", "Luigi's Mansion"],
    ['Mario_and_Luigi_Bowsers_Inside_Story_Plus_Bowser_Jrs_Journey', "Mario And Luigi - Bowser's Inside Story Bowser Jr.'s Journey", 'Mario And Luigi - Bowser\'s Inside Story'],
    ['Mario_and_Luigi_Superstar_Saga_and_Bowsers_Minions_USA_3DS', "Mario And Luigi - Superstar Saga Bowser's Minions", 'Mario And Luigi - Superstar Saga'],
    ['Pokemon_Rumble_World_USA_3DS', 'Pokémon Rumble World', 'Pokémon Rumble Blast'],
  ];
  for (const [key, expected, unrelated] of cases) {
    context.game = { title: key.replace(/_/g, ' ') };
    context.key = key;
    const query = vm.runInContext('buildMediaScrapeFallbackQuery("3ds", game, key, "")', context);
    assert.equal(query, expected);
    context.mockRequest = async () => ({ response: { jeux: [
      { id: 'unrelated', nom: unrelated },
      { id: 'expected', nom: expected },
    ] } });
    context.query = query;
    const match = await vm.runInContext('findScreenScraperGameByTitle({}, 17, query, mockRequest, { strictMatch: true })', context);
    assert.equal(match?.id, 'expected');
  }
});



test('Switch Twin Pack retail XCI uses the exact provider bundle identity', async () => {
  const key = 'Final Fantasy VII Final Fantasy VIII Remastered Twin Pack (retail)';
  const query = vm.runInContext('buildMediaScrapeFallbackQuery("switch", {}, ' + JSON.stringify(key) + ', "")', context);
  assert.equal(query, 'Final Fantasy 7 and Final Fantasy 8 Remastered Twin Pack');
  context.mockRequest = async (_endpoint, { extra }) => extra.recherche === query
    ? { response: { jeux: [
      { id: 'single', nom: 'Final Fantasy 7' },
      { id: 'bundle', nom: 'Final Fantasy 7 and Final Fantasy 8 Remastered Twin Pack' },
    ] } }
    : { response: { jeux: [{}] } };
  context.query = query;
  const match = await vm.runInContext('findScreenScraperGameByTitle({}, 225, query, mockRequest, { strictMatch: true })', context);
  assert.equal(match?.id, 'bundle');
});

test('Switch keeps provider-significant title spelling and drops release suffixes', () => {
  for (const [key, expected] of [
    ['Borderlands The Pre-Sequel Ultimate Edition', 'Borderlands The Pre-Sequel Ultimate Edition'],
    ['SpongeBob SquarePants Battle for Bikini Bottom Rehydrated', 'SpongeBob SquarePants Battle for Bikini Bottom Rehydrated'],
    ['Sonic Colors Ultimate MULTI', 'Sonic Colors Ultimate'],
    ['Pokemon Sword (retail)', 'Pokemon Sword'],
  ]) {
    context.key = key;
    assert.equal(vm.runInContext('buildMediaScrapeFallbackQuery("switch", {}, key, "")', context), expected);
  }
});

test('Switch exact Pre-Sequel and SpongeBob results survive title search', async () => {
  for (const [query, wanted, result] of [
    ['Borderlands The Pre-Sequel Ultimate Edition', 'presequel', 'Borderlands The Pre-Sequel Ultimate Edition'],
    ['SpongeBob SquarePants Battle for Bikini Bottom Rehydrated', 'spongebob', 'SpongeBob SquarePants - Battle for Bikini Bottom - Rehydrated'],
  ]) {
    const requests = [];
    context.mockRequest = async (_endpoint, { extra }) => {
      requests.push(extra.recherche);
      if (extra.recherche !== query && extra.recherche !== 'spongebob squarepants') return { response: { jeux: [{}] } };
      return { response: { jeux: [
        { id: 'wrong', nom: 'SpongeBob Squarepants - The Cosmic Shake' },
        { id: wanted, nom: result },
      ] } };
    };
    context.query = query;
    const match = await vm.runInContext('findScreenScraperGameByTitle({}, 225, query, mockRequest, { strictMatch: true })', context);
    assert.equal(match?.id, wanted);
    assert.equal(requests[0], query);
  }
});

test('Switch folds Diablo II to 2 without accepting Diablo III', async () => {
  context.mockRequest = async (_endpoint, { extra }) => extra.recherche.toLowerCase() === 'diablo ii'
    ? { response: { jeux: [
      { id: 'wrong', nom: 'Diablo 3 Eternal Collection' },
      { id: 'right', nom: 'Diablo 2 Resurrected' },
    ] } }
    : { response: { jeux: [{}] } };
  const match = await vm.runInContext('findScreenScraperGameByTitle({}, 225, "Diablo II Resurrected", mockRequest, { strictMatch: true })', context);
  assert.equal(match?.id, 'right');
});

test('Switch retries a short provider query and accepts only the exact game', async () => {
  const requests = [];
  context.mockRequest = async (_endpoint, { extra }) => {
    requests.push(extra.recherche);
    if (extra.recherche !== 'animal crossing') return { response: { jeux: [{}] } };
    return { response: { jeux: [
      { id: 'related', nom: 'Animal Crossing New Leaf' },
      { id: 'switch', nom: 'Animal Crossing - New Horizons' },
    ] } };
  };
  const match = await vm.runInContext(
    'findScreenScraperGameByTitle({}, 225, "Animal Crossing New Horizons", mockRequest, { strictMatch: true })',
    context,
  );
  assert.equal(match?.id, 'switch');
  assert.ok(requests.includes('animal crossing'));
  assert.match(source, /strictMatch: sysId === '3ds' \|\| sysId === 'wiiu' \|\| sysId === 'switch'/);
});

test('Switch provider accented spelling finds Pokemon Scarlet exactly', async () => {
  const requests = [];
  context.mockRequest = async (_endpoint, { extra }) => {
    requests.push(extra.recherche);
    if (extra.recherche !== 'Pokémon Scarlet') return { response: { jeux: [{}] } };
    return { response: { jeux: [
      { id: 'wrong', nom: 'Pokémon Violet' },
      { id: 'right', nom: 'Pokémon Scarlet' },
    ] } };
  };
  const match = await vm.runInContext(
    'findScreenScraperGameByTitle({}, 225, "Pokemon Scarlet", mockRequest, { strictMatch: true })',
    context,
  );
  assert.equal(requests[0], 'Pokémon Scarlet');
  assert.equal(match?.id, 'right');
});

test("Switch possessive spelling finds only Assassin's Creed III", async () => {
  const requests = [];
  context.mockRequest = async (_endpoint, { extra }) => {
    requests.push(extra.recherche);
    if (extra.recherche !== "Assassin's Creed III Remastered") return { response: { jeux: [{}] } };
    return { response: { jeux: [
      { id: 'wrong', nom: "Assassin's Creed IV Remastered" },
      { id: 'right', nom: "Assassin's Creed III - Remastered" },
    ] } };
  };
  const match = await vm.runInContext(
    'findScreenScraperGameByTitle({}, 225, "Assassins Creed III Remastered", mockRequest, { strictMatch: true })',
    context,
  );
  assert.equal(requests[0], "Assassin's Creed III Remastered");
  assert.equal(match?.id, 'right');
});

test('Switch search uses scanned game key before a stale DLC or bundle title', () => {
  context.game = { title: 'Zzz(Notgame):Pokemon Scarlet The Hidden Treasue Of Area Zero Dlc' };
  context.key = 'Pokemon Scarlet';
  context.sourceFile = 'Pokemon_Scarlet_NSW/game.xci';
  assert.equal(vm.runInContext('buildMediaScrapeFallbackQuery("switch", game, key, sourceFile)', context), 'Pokemon Scarlet');
  context.game = { title: 'Pokemon Sword Plus Pokemon Sword Expansion Pass' };
  context.key = 'Pokemon Sword (retail)';
  assert.equal(vm.runInContext('buildMediaScrapeFallbackQuery("switch", game, key, sourceFile)', context), 'Pokemon Sword');
});

test("Switch finds the exact Assassin's Creed 3 entry through the short provider query", async () => {
  const requests = [];
  context.mockRequest = async (_endpoint, { extra }) => {
    requests.push(extra.recherche);
    if (extra.recherche !== "Assassin's Creed") return { response: { jeux: [{}] } };
    return { response: { jeux: [
      { id: 'wrong', nom: "Assassin's Creed 4 Remastered" },
      { id: 'right', nom: "Assassin's Creed 3 Remastered" },
    ] } };
  };
  const match = await vm.runInContext(
    'findScreenScraperGameByTitle({}, 225, "Assassins Creed III Remastered", mockRequest, { strictMatch: true })',
    context,
  );
  assert.equal(match?.id, 'right');
  assert.ok(requests.includes("Assassin's Creed"));
});

test('Switch searches the Zelda subtitle while verifying the full game title', async () => {
  const requests = [];
  context.mockRequest = async (_endpoint, { extra }) => {
    requests.push(extra.recherche);
    if (extra.recherche !== 'Tears Of The Kingdom') return { response: { jeux: [{}] } };
    return { response: { jeux: [
      { id: 'wrong', nom: 'Legend of Zelda The - Breath of the Wild' },
      { id: 'right', nom: 'Legend of Zelda The - Tears of the Kingdom' },
    ] } };
  };
  const match = await vm.runInContext(
    'findScreenScraperGameByTitle({}, 225, "The Legend Of Zelda Tears Of The Kingdom", mockRequest, { strictMatch: true })',
    context,
  );
  assert.equal(match?.id, 'right');
  assert.ok(requests.includes('Tears Of The Kingdom'));
});
