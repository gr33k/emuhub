const assert = require('node:assert/strict');
const test = require('node:test');
const { RetroAchievementsProfileClient } = require('./retroachievements-profile');

function jsonResponse(payload) {
  return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

test('loads provider profile data in parallel, sanitizes it, and caches the result', async () => {
  const requests = [];
  const client = new RetroAchievementsProfileClient({
    fetchImpl: async (url) => {
      requests.push(String(url));
      const endpoint = new URL(url).pathname.split('/').pop();
      if (endpoint === 'API_GetUserProfile.php') return jsonResponse({ User: 'Player', TotalPoints: 120, TotalSoftcorePoints: 35, TotalTruePoints: 180, UserPic: '/UserPic/player.png' });
      if (endpoint === 'API_GetUserCompletionProgress.php') return jsonResponse({ Total: 1, Results: [{ GameID: 7, Title: 'Super Game', ConsoleName: 'SNES', NumAwarded: 2, MaxPossible: 10 }] });
      return jsonResponse([{ AchievementID: 3, GameID: 7, GameTitle: 'Super Game', Title: 'First trophy', Description: 'Win once', Points: 5 }]);
    },
  });

  const input = { apiUsername: 'api-owner', apiKey: 'secret-key', playerUsername: 'Player' };
  const first = await client.getProfile(input);
  const second = await client.getProfile(input);
  assert.equal(requests.length, 3);
  assert.deepEqual(second, first);
  assert.equal(first.points, 120);
  assert.equal(first.softcorePoints, 35);
  assert.equal(first.games[0].achievementsAwarded, 2);
  assert.equal(first.recent[0].title, 'First trophy');
  assert.equal(first.avatarUrl, '/api/remote/retroachievements/media?path=%2FUserPic%2Fplayer.png');
  assert.equal(JSON.stringify(first).includes('secret-key'), false);
});

test('loads the complete achievement target list for one provider game', async () => {
  const client = new RetroAchievementsProfileClient({
    fetchImpl: async () => jsonResponse({
      Title: 'Super Game',
      ConsoleName: 'SNES',
      Achievements: {
        1: { ID: 1, Title: 'Unlocked', Description: 'Done', Points: 5, DateEarned: '2026-07-15 10:00:00' },
        2: { ID: 2, Title: 'Still locked', Description: 'Keep going', Points: 10 },
      },
    }),
  });
  const game = await client.getGame({ apiUsername: 'api-owner', apiKey: 'secret-key', playerUsername: 'Player', gameId: 7 });
  assert.equal(game.total, 2);
  assert.equal(game.unlocked, 1);
  assert.equal(game.achievements[0].unlocked, true);
  assert.equal(game.achievements[1].unlocked, false);
});

test('searches cached provider catalogs for games without player progress', async () => {
  const requests = [];
  const client = new RetroAchievementsProfileClient({
    fetchImpl: async (url) => {
      requests.push(String(url));
      const endpoint = new URL(url).pathname.split('/').pop();
      if (endpoint === 'API_GetConsoleIDs.php') return jsonResponse([
        { ID: 1, Name: 'Mega Drive' },
        { ID: 3, Name: 'SNES/Super Famicom' },
      ]);
      if (endpoint === 'API_GetGameList.php') return jsonResponse([
        { ID: 228, Title: 'Super Mario World', ConsoleID: 3, ConsoleName: 'SNES/Super Famicom', ImageIcon: '/Images/1.png', NumAchievements: 89, Points: 711 },
        { ID: 558, Title: "Super Mario World 2: Yoshi's Island", ConsoleID: 3, ConsoleName: 'SNES/Super Famicom', NumAchievements: 63, Points: 548 },
        { ID: 9, Title: 'No targets', ConsoleID: 3, NumAchievements: 0 },
      ]);
      throw new Error(`Unexpected endpoint: ${endpoint}`);
    },
  });

  const input = { apiUsername: 'api-owner', apiKey: 'secret-key', consoleId: 3, query: 'Super Mario World' };
  const first = await client.searchGames(input);
  const second = await client.searchGames(input);
  assert.deepEqual(second, first);
  assert.equal(requests.length, 2);
  assert.equal(first.results.length, 2);
  assert.equal(first.results[0].gameId, 228);
  assert.equal(first.results[0].achievementsTotal, 89);
  assert.equal(first.results[0].imageIcon, '/api/remote/retroachievements/media?path=%2FImages%2F1.png');
  assert.equal(JSON.stringify(first).includes('secret-key'), false);
});

test('rejects invalid catalog search input before requesting the provider', async () => {
  const client = new RetroAchievementsProfileClient({ fetchImpl: async () => { throw new Error('must not request'); } });
  await assert.rejects(
    client.searchGames({ apiUsername: 'api-owner', apiKey: 'secret-key', consoleId: 3, query: 'x' }),
    (error) => error.code === 'RA_PROFILE_SEARCH_INVALID' && error.statusCode === 400,
  );
});
