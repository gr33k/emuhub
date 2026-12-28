const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');

const {
  MAX_CONNECT_BODY_BYTES,
  MAX_CONNECT_RESPONSE_BYTES,
  RetroAchievementsBroker,
  RetroAchievementsError,
} = require('./retroachievements');

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const DURABLE_TOKEN = 'real-provider-token';
const GAME_HASH_A = '0123456789abcdef0123456789abcdef';
const GAME_HASH_B = 'abcdef0123456789abcdef0123456789';

function requestSignature(operation, fields) {
  const parts = operation === 'awardachievement'
    ? [fields.a, fields.u, fields.h]
    : [fields.i, fields.u, fields.s];
  if (fields.o) {
    if (operation === 'awardachievement') parts.push(fields.a);
    parts.push(fields.o);
  }
  return crypto.createHash('md5').update(parts.join(''), 'utf8').digest('hex');
}

function runtimeForm(fields) {
  return new URLSearchParams(fields).toString();
}

class MockAccountStore {
  constructor() {
    this.connections = new Map();
  }

  setRetroAchievementsConnection(userId, connection) {
    const stored = {
      userId,
      username: connection.username,
      externalId: connection.externalId || '',
      token: connection.token,
      linkedAt: '2026-07-13T00:00:00.000Z',
      updatedAt: '2026-07-13T00:00:00.000Z',
    };
    this.connections.set(userId, stored);
    return {
      userId: stored.userId,
      username: stored.username,
      externalId: stored.externalId,
      linkedAt: stored.linkedAt,
      updatedAt: stored.updatedAt,
    };
  }

  getRetroAchievementsConnection(userId) {
    const stored = this.connections.get(userId);
    return stored ? { ...stored, token: undefined } : null;
  }

  getRetroAchievementsToken(userId) {
    return this.connections.get(userId)?.token || null;
  }
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('password login uses the official login2 exchange and stores only the returned token', async () => {
  const store = new MockAccountStore();
  const requests = [];
  const broker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      return jsonResponse({ Success: true, User: 'PlayerOne', Token: DURABLE_TOKEN });
    },
  });

  const connection = await broker.linkAccount(USER_A, {
    username: 'playerone',
    password: 'correct horse battery staple',
  });
  assert.equal(connection.username, 'PlayerOne');
  assert.equal(Object.hasOwn(connection, 'token'), false);
  assert.equal(store.getRetroAchievementsToken(USER_A), DURABLE_TOKEN);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://retroachievements.org/dorequest.php');
  const form = new URLSearchParams(requests[0].init.body);
  assert.equal(form.get('r'), 'login2');
  assert.equal(form.get('u'), 'playerone');
  assert.equal(form.get('p'), 'correct horse battery staple');
  assert.equal(form.has('t'), false);
});

test('linked usernames obey the 31-byte RetroArch config escaping contract', async () => {
  const invalidUsernames = [
    'A'.repeat(32),
    'é'.repeat(16),
    'Player"One',
    'Player\\One',
    'Player\nOne',
    `Player${String.fromCharCode(0)}One`,
  ];
  let fetchCount = 0;
  const store = new MockAccountStore();
  const broker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async (_url, init) => {
      fetchCount += 1;
      const requested = new URLSearchParams(init.body).get('u');
      return jsonResponse({ Success: true, User: requested, Token: DURABLE_TOKEN });
    },
  });
  for (const username of invalidUsernames) {
    await assert.rejects(
      broker.linkAccount(USER_A, { username, password: 'valid-password' }),
      (error) => error.code === 'RA_LOGIN_INVALID',
    );
  }
  assert.equal(fetchCount, 0);

  const exactly31Bytes = `${'é'.repeat(15)}A`;
  const linked = await broker.linkAccount(USER_A, { username: exactly31Bytes, password: 'valid-password' });
  assert.equal(Buffer.byteLength(linked.username, 'utf8'), 31);
  assert.equal(fetchCount, 1);

  const unsafeProviderStore = new MockAccountStore();
  const unsafeProviderBroker = new RetroAchievementsBroker({
    accountStore: unsafeProviderStore,
    fetchImpl: async () => jsonResponse({ Success: true, User: 'Provider"Name', Token: DURABLE_TOKEN }),
  });
  await assert.rejects(
    unsafeProviderBroker.linkAccount(USER_A, { username: 'PlayerOne', password: 'valid-password' }),
    (error) => error.code === 'RA_LOGIN_INVALID',
  );
  assert.equal(unsafeProviderStore.getRetroAchievementsConnection(USER_A), null);

  unsafeProviderStore.setRetroAchievementsConnection(USER_A, { username: 'Stored\\Name', token: DURABLE_TOKEN });
  assert.throws(
    () => unsafeProviderBroker.issueLaunchTicket(USER_A, {
      systemId: 'snes', gameKey: 'Chrono Trigger', coreId: 'snes9x-ra-casual', gameHash: GAME_HASH_A,
    }),
    (error) => error.code === 'RA_NOT_LINKED',
  );
});

test('launch proxy substitutes the encrypted durable token and never returns it to the browser', async () => {
  const store = new MockAccountStore();
  store.setRetroAchievementsConnection(USER_A, { username: 'PlayerOne', token: DURABLE_TOKEN });
  const upstreamBodies = [];
  const broker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async (_url, init) => {
      upstreamBodies.push(init.body);
      return jsonResponse({ Success: true, User: 'PlayerOne', Token: DURABLE_TOKEN });
    },
  });
  const launch = broker.issueLaunchTicket(USER_A, {
    systemId: 'snes',
    gameKey: 'Chrono Trigger (USA)',
    coreId: 'snes9x-ra-casual',
    gameHash: GAME_HASH_A,
  });
  assert.match(launch.ticket, /^[A-Za-z0-9_-]{22}$/);

  const result = await broker.proxyConnectRequest(
    USER_A,
    new URLSearchParams({ r: 'login2', u: 'PlayerOne', t: launch.ticket }).toString(),
  );
  const outbound = new URLSearchParams(upstreamBodies[0]);
  assert.equal(outbound.get('t'), DURABLE_TOKEN);
  assert.equal(outbound.get('u'), 'PlayerOne');
  assert.equal(outbound.has('p'), false);

  const browserPayload = JSON.parse(result.body.toString('utf8'));
  assert.equal(browserPayload.Token, launch.ticket);
  assert.equal(result.body.includes(DURABLE_TOKEN), false);
});

test('proxy rejects passwords, duplicate auth fields, unsupported operations, and cross-user tickets', async () => {
  const store = new MockAccountStore();
  store.setRetroAchievementsConnection(USER_A, { username: 'PlayerOne', token: DURABLE_TOKEN });
  const broker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async () => jsonResponse({ Success: true }),
  });
  const launch = broker.issueLaunchTicket(USER_A, {
    systemId: 'snes',
    gameKey: 'Chrono Trigger',
    coreId: 'snes9x-ra-casual',
    gameHash: GAME_HASH_A,
  });

  await assert.rejects(
    broker.proxyConnectRequest(USER_A, new URLSearchParams({ r: 'login2', u: 'PlayerOne', t: launch.ticket, p: 'secret' }).toString()),
    (error) => error instanceof RetroAchievementsError && error.code === 'RA_PROXY_PASSWORD_REJECTED',
  );
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, `r=login2&r=patch&u=PlayerOne&t=${launch.ticket}`),
    (error) => error.code === 'RA_PROXY_INVALID_BODY',
  );
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, new URLSearchParams({ r: 'submitcodenote', u: 'PlayerOne', t: launch.ticket }).toString()),
    (error) => error.code === 'RA_PROXY_OPERATION_REJECTED',
  );
  await assert.rejects(
    broker.proxyConnectRequest(USER_B, new URLSearchParams({ r: 'login2', u: 'PlayerOne', t: launch.ticket }).toString()),
    (error) => error.code === 'RA_TICKET_INVALID',
  );
});

test('tickets expire and oversized proxy bodies fail before any upstream request', async () => {
  const store = new MockAccountStore();
  store.setRetroAchievementsConnection(USER_A, { username: 'PlayerOne', token: DURABLE_TOKEN });
  let now = 1_000_000;
  let fetchCount = 0;
  const broker = new RetroAchievementsBroker({
    accountStore: store,
    ticketTtlMs: 5 * 60 * 1000,
    now: () => now,
    fetchImpl: async () => {
      fetchCount += 1;
      return jsonResponse({ Success: true });
    },
  });
  const launch = broker.issueLaunchTicket(USER_A, {
    systemId: 'snes',
    gameKey: 'Chrono Trigger',
    coreId: 'snes9x-ra-casual',
    gameHash: GAME_HASH_A,
  });
  now += 5 * 60 * 1000 + 1;
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, new URLSearchParams({ r: 'login2', u: 'PlayerOne', t: launch.ticket }).toString()),
    (error) => error.code === 'RA_TICKET_INVALID',
  );
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, Buffer.alloc(MAX_CONNECT_BODY_BYTES + 1, 65)),
    (error) => error.code === 'RA_PROXY_INVALID_BODY',
  );
  assert.equal(fetchCount, 0);
});

test('ticketless gameid resolution binds an authenticated ticket and definition IDs before runtime writes', async () => {
  const store = new MockAccountStore();
  store.setRetroAchievementsConnection(USER_A, { username: 'PlayerOne', token: DURABLE_TOKEN });
  const requests = [];
  const broker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async (_url, init) => {
      const form = new URLSearchParams(init.body);
      requests.push(form);
      switch (form.get('r')) {
        case 'gameid':
          return jsonResponse({ Success: true, GameID: 42 });
        case 'achievementsets':
          return jsonResponse({
            Success: true,
            GameId: 42,
            Title: 'Chrono Trigger',
            Sets: [{
              Achievements: [
                { ID: 101, Title: 'First Steps', Description: 'Start the adventure', Points: 5, BadgeName: '012345' },
                { ID: 102, Title: 'Second Steps', Description: 'Keep going', Points: 10, BadgeName: 'https://other.invalid/x' },
              ],
              Leaderboards: [{ ID: 201, Title: 'Millennial Fair Dash', Description: 'Finish quickly' }],
            }],
          });
        case 'awardachievement':
          return jsonResponse({ Success: true, EchoedToken: DURABLE_TOKEN });
        case 'submitlbentry':
        case 'lbinfo':
        case 'startsession':
        case 'ping':
        case 'unlocks':
          return jsonResponse({ Success: true });
        default:
          throw new Error(`Unexpected operation ${form.get('r')}`);
      }
    },
  });
  const launch = broker.issueLaunchTicket(USER_A, {
    systemId: 'snes',
    gameKey: 'Chrono Trigger',
    coreId: 'snes9x-ra-casual',
    gameHash: GAME_HASH_A,
  });

  await broker.proxyConnectRequest(USER_A, runtimeForm({ r: 'gameid', m: GAME_HASH_A }));
  assert.equal(requests[0].has('u'), false);
  assert.equal(requests[0].has('t'), false);

  await broker.proxyConnectRequest(USER_A, runtimeForm({
    r: 'achievementsets', u: 'PlayerOne', t: launch.ticket, m: GAME_HASH_A,
  }));
  assert.equal(requests[1].get('t'), DURABLE_TOKEN);
  const bound = broker.verifyLaunchTicket(launch.ticket, USER_A);
  assert.equal(bound.gameHash, GAME_HASH_A);
  assert.equal(bound.gameId, 42);
  assert.deepEqual(bound.achievementIds, [101, 102]);
  assert.deepEqual(bound.leaderboardIds, [201]);

  const award = {
    r: 'awardachievement', u: 'PlayerOne', t: launch.ticket,
    a: '101', h: '0', m: GAME_HASH_A,
  };
  award.v = requestSignature('awardachievement', award);
  const awardResult = await broker.proxyConnectRequest(USER_A, runtimeForm(award));
  assert.equal(requests[2].get('t'), DURABLE_TOKEN);
  assert.equal(awardResult.body.includes(DURABLE_TOKEN), false);
  assert.equal(JSON.parse(awardResult.body).EchoedToken, launch.ticket);

  const submit = {
    r: 'submitlbentry', u: 'PlayerOne', t: launch.ticket,
    i: '201', s: '12345', m: GAME_HASH_A,
  };
  submit.v = requestSignature('submitlbentry', submit);
  await broker.proxyConnectRequest(USER_A, runtimeForm(submit));

  await broker.proxyConnectRequest(USER_A, runtimeForm({
    r: 'lbinfo', i: '201', u: 'PlayerOne', c: '10',
  }));
  assert.equal(requests[4].has('t'), false);
  assert.deepEqual([...requests[4].keys()].sort(), ['c', 'i', 'r', 'u']);

  await broker.proxyConnectRequest(USER_A, runtimeForm({
    r: 'startsession', u: 'PlayerOne', t: launch.ticket,
    g: '42', h: '0', m: GAME_HASH_A, l: '12.3',
  }));
  await broker.proxyConnectRequest(USER_A, runtimeForm({
    r: 'ping', u: 'PlayerOne', t: launch.ticket,
    g: '42', h: '0', x: GAME_HASH_A, m: 'Playing Chrono Trigger',
  }));
  await broker.proxyConnectRequest(USER_A, runtimeForm({
    r: 'unlocks', u: 'PlayerOne', t: launch.ticket, g: '42', h: '0',
  }));
  assert.equal(requests[5].get('l'), '12.3');
  assert.equal(requests[6].get('x'), GAME_HASH_A);
  assert.equal(requests[7].get('h'), '0');

  const firstPoll = broker.getRuntimeEvents(USER_A, launch.ticket);
  assert.equal(firstPoll.cursor, 3);
  assert.deepEqual(firstPoll.events.map((event) => event.type), [
    'achievement-triggered',
    'leaderboard-scoreboard',
    'game-loaded',
  ]);
  assert.equal(firstPoll.events[0].title, 'First Steps');
  const art = '/api/remote/retroachievements/media?path=%2FBadge%2F012345.png';
  assert.equal(firstPoll.events[0].achievementId, 101);
  assert.equal(firstPoll.events[0].badgeUrl, art);
  const lookup = query => broker.getRuntimeEvents(USER_A, launch.ticket, 0, query).achievement;
  assert.deepEqual(lookup({ title: 'First Steps' }), {
    achievementId: 101, title: 'First Steps', message: 'Start the adventure', value: 5, badgeUrl: art,
  });
  assert.equal(lookup({ achievementId: 102 }).badgeUrl, undefined);
  assert.equal(lookup({ achievementId: 9999 }), null);
  assert.throws(() => broker.getRuntimeEvents(USER_B, launch.ticket, 0, { achievementId: 101 }),
    error => error.code === 'RA_TICKET_INVALID');
  assert.equal(firstPoll.events[0].value, 5);
  assert.equal(firstPoll.events[1].title, 'Millennial Fair Dash');
  assert.equal(firstPoll.events[2].title, 'Chrono Trigger');
  assert.equal(firstPoll.events[2].total, 2);
  assert.deepEqual(broker.getRuntimeEvents(USER_A, launch.ticket, firstPoll.cursor), {
    cursor: 3,
    events: [],
  });
  assert.throws(
    () => broker.getRuntimeEvents(USER_B, launch.ticket),
    (error) => error.code === 'RA_TICKET_INVALID',
  );

  const ps5 = {
    authSource: 'bearer', user: { id: USER_A, role: 'player' },
    payload: { clientId: 'ps5-native', authOrigin: 'lan_pair' },
  };
  const fields = {
    r: 'startsession', u: 'PlayerOne', t: launch.ticket,
    g: '42', h: '0', m: GAME_HASH_A, l: '12.1',
  };
  const start = (auth, extra) => broker.proxyConnectRequest(
    USER_A, runtimeForm({ ...fields, ...extra }), auth,
  );
  const prev = requests.length;
  for (const invalid of [
    null, { ...ps5, authSource: 'cookie' }, { ...ps5, user: { id: USER_B, role: 'player' } },
    { ...ps5, payload: { ...ps5.payload, authOrigin: 'web' } },
    { ...ps5, payload: { ...ps5.payload, clientId: 'web' } },
    { ...ps5, user: { id: USER_A, role: 'admin' } },
  ]) await assert.rejects(start(invalid), { code: 'RA_PROXY_INVALID_BODY' });
  await assert.rejects(start(ps5, { l: '12.2' }), { code: 'RA_PROXY_INVALID_BODY' });
  await assert.rejects(start(ps5, { h: '1' }), { code: 'RA_PROXY_MODE_MISMATCH' });
  await assert.rejects(start(ps5, { u: 'PlayerTwo' }), { code: 'RA_PROXY_ACCOUNT_MISMATCH' });
  await assert.rejects(start(ps5, { m: GAME_HASH_B }), (err) => err.statusCode === 403);
  assert.equal(requests.length, prev);
  await start(ps5);
  assert.equal(requests[prev].get('l'), '12.1');
});

test('Hardcore tickets bind runtime writes to h=1 and reject a Softcore downgrade', async () => {
  const store = new MockAccountStore();
  store.setRetroAchievementsConnection(USER_A, { username: 'PlayerOne', token: DURABLE_TOKEN });
  const requests = [];
  const broker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async (_url, init) => {
      const form = new URLSearchParams(init.body);
      requests.push(form);
      if (form.get('r') === 'gameid') return jsonResponse({ Success: true, GameID: 42 });
      if (form.get('r') === 'achievementsets') {
        return jsonResponse({
          Success: true,
          GameId: 42,
          Title: 'Chrono Trigger',
          Sets: [{
            Achievements: [{ ID: 101, Title: 'First Steps', Points: 5 }],
            Leaderboards: [],
          }],
        });
      }
      if (form.get('r') === 'awardachievement') return jsonResponse({ Success: true });
      throw new Error(`Unexpected operation ${form.get('r')}`);
    },
  });
  const launch = broker.issueLaunchTicket(USER_A, {
    systemId: 'snes',
    gameKey: 'Chrono Trigger',
    coreId: 'snes9x-ra-casual',
    gameHash: GAME_HASH_A,
    mode: 'hardcore',
  });
  assert.equal(launch.mode, 'hardcore');
  assert.equal(broker.verifyLaunchTicket(launch.ticket, USER_A).mode, 'hardcore');

  await broker.proxyConnectRequest(USER_A, runtimeForm({ r: 'gameid', m: GAME_HASH_A }));
  await broker.proxyConnectRequest(USER_A, runtimeForm({
    r: 'achievementsets', u: 'PlayerOne', t: launch.ticket, m: GAME_HASH_A,
  }));
  const award = {
    r: 'awardachievement',
    u: 'PlayerOne',
    t: launch.ticket,
    a: '101',
    h: '1',
    m: GAME_HASH_A,
  };
  award.v = requestSignature('awardachievement', award);
  await broker.proxyConnectRequest(USER_A, runtimeForm(award));
  assert.equal(requests.at(-1).get('h'), '1');

  const downgrade = { ...award, h: '0' };
  downgrade.v = requestSignature('awardachievement', downgrade);
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm(downgrade)),
    (error) => error.code === 'RA_PROXY_MODE_MISMATCH',
  );
});

test('official first-use achievementsets-by-hash binds only the server-authorized launch hash', async () => {
  const store = new MockAccountStore();
  store.setRetroAchievementsConnection(USER_A, { username: 'PlayerOne', token: DURABLE_TOKEN });
  let fetchCount = 0;
  const broker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async (_url, init) => {
      fetchCount += 1;
      const form = new URLSearchParams(init.body);
      assert.equal(form.get('r'), 'achievementsets');
      assert.equal(form.get('m'), GAME_HASH_A);
      return jsonResponse({ Success: true, GameId: 42 });
    },
  });
  assert.throws(
    () => broker.issueLaunchTicket(USER_A, {
      systemId: 'snes', gameKey: 'Chrono Trigger', coreId: 'snes9x-ra-casual',
    }),
    (error) => error.code === 'RA_INVALID_LAUNCH',
  );
  const launch = broker.issueLaunchTicket(USER_A, {
    systemId: 'snes', gameKey: 'Chrono Trigger', coreId: 'snes9x-ra-casual', gameHash: GAME_HASH_A,
  });

  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm({ r: 'gameid', m: GAME_HASH_B })),
    (error) => error.code === 'RA_PROXY_GAME_MISMATCH',
  );
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm({
      r: 'achievementsets', u: 'PlayerOne', t: launch.ticket, m: GAME_HASH_B,
    })),
    (error) => error.code === 'RA_PROXY_GAME_MISMATCH',
  );
  assert.equal(fetchCount, 0);

  await broker.proxyConnectRequest(USER_A, runtimeForm({
    r: 'achievementsets', u: 'PlayerOne', t: launch.ticket, m: GAME_HASH_A,
  }));
  const bound = broker.verifyLaunchTicket(launch.ticket, USER_A);
  assert.equal(bound.gameHash, GAME_HASH_A);
  assert.equal(bound.gameId, 42);
  assert.deepEqual(bound.achievementIds, []);
  assert.deepEqual(bound.leaderboardIds, []);
  assert.equal(fetchCount, 1);
});

test('legacy patch responses also establish the exact achievement and leaderboard allowlists', async () => {
  const store = new MockAccountStore();
  store.setRetroAchievementsConnection(USER_A, { username: 'PlayerOne', token: DURABLE_TOKEN });
  const broker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async (_url, init) => {
      const operation = new URLSearchParams(init.body).get('r');
      if (operation === 'gameid') return jsonResponse({ Success: true, GameID: 77 });
      if (operation === 'patch') {
        return jsonResponse({
          Success: true,
          PatchData: {
            ID: 77,
            Achievements: [{ ID: 301 }],
            Leaderboards: [{ ID: 401 }],
          },
        });
      }
      return jsonResponse({ Success: true });
    },
  });
  const launch = broker.issueLaunchTicket(USER_A, {
    systemId: 'snes', gameKey: 'Super Metroid', coreId: 'snes9x-ra-casual', gameHash: GAME_HASH_B,
  });

  await broker.proxyConnectRequest(USER_A, runtimeForm({ r: 'gameid', m: GAME_HASH_B }));
  await broker.proxyConnectRequest(USER_A, runtimeForm({
    r: 'patch', u: 'PlayerOne', t: launch.ticket, g: '77',
  }));
  const bound = broker.verifyLaunchTicket(launch.ticket, USER_A);
  assert.equal(bound.gameHash, GAME_HASH_B);
  assert.equal(bound.gameId, 77);
  assert.deepEqual(bound.achievementIds, [301]);
  assert.deepEqual(bound.leaderboardIds, [401]);

  await broker.proxyConnectRequest(USER_A, runtimeForm({ r: 'lbinfo', i: '401', c: '25', o: '11' }));
});

test('operation schemas reject duplicate, unknown, mixed-mode, cross-game, and unlisted-resource attacks', async () => {
  const store = new MockAccountStore();
  store.setRetroAchievementsConnection(USER_A, { username: 'PlayerOne', token: DURABLE_TOKEN });
  let fetchCount = 0;
  const broker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async (_url, init) => {
      fetchCount += 1;
      const operation = new URLSearchParams(init.body).get('r');
      if (operation === 'gameid') return jsonResponse({ Success: true, GameID: 42 });
      if (operation === 'achievementsets') {
        return jsonResponse({
          Success: true,
          GameId: 42,
          Sets: [{ Achievements: [{ ID: 101 }], Leaderboards: [{ ID: 201 }] }],
        });
      }
      return jsonResponse({ Success: true });
    },
  });
  const launch = broker.issueLaunchTicket(USER_A, {
    systemId: 'snes', gameKey: 'Chrono Trigger', coreId: 'snes9x-ra-casual', gameHash: GAME_HASH_A,
  });

  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm({
      r: 'achievementsets', u: 'PlayerOne', t: launch.ticket, g: '42',
    })),
    (error) => error.code === 'RA_PROXY_GAME_UNRESOLVED',
  );
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, `r=gameid&m=${GAME_HASH_A}&m=${GAME_HASH_B}`),
    (error) => error.code === 'RA_PROXY_INVALID_BODY',
  );
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm({ r: 'gameid', m: GAME_HASH_A, u: 'PlayerOne' })),
    (error) => error.code === 'RA_PROXY_INVALID_BODY',
  );
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm({ r: 'login2', u: 'PlayerOne', t: launch.ticket, x: GAME_HASH_A })),
    (error) => error.code === 'RA_PROXY_INVALID_BODY',
  );
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, 'r=toString'),
    (error) => error.code === 'RA_PROXY_OPERATION_REJECTED',
  );
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm({
      r: 'patch', u: 'PlayerOne', t: launch.ticket, g: '42', m: GAME_HASH_A,
    })),
    (error) => error.code === 'RA_PROXY_INVALID_BODY',
  );
  assert.equal(fetchCount, 0);

  await broker.proxyConnectRequest(USER_A, runtimeForm({ r: 'gameid', m: GAME_HASH_A }));
  await broker.proxyConnectRequest(USER_A, runtimeForm({
    r: 'achievementsets', u: 'PlayerOne', t: launch.ticket, m: GAME_HASH_A,
  }));
  assert.equal(fetchCount, 2);

  const hardcoreAward = {
    r: 'awardachievement', u: 'PlayerOne', t: launch.ticket,
    a: '101', h: '1', m: GAME_HASH_A,
  };
  hardcoreAward.v = requestSignature('awardachievement', hardcoreAward);
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm(hardcoreAward)),
    (error) => error.code === 'RA_PROXY_MODE_MISMATCH',
  );

  const wrongAchievement = {
    r: 'awardachievement', u: 'PlayerOne', t: launch.ticket,
    a: '999', h: '0', m: GAME_HASH_A,
  };
  wrongAchievement.v = requestSignature('awardachievement', wrongAchievement);
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm(wrongAchievement)),
    (error) => error.code === 'RA_PROXY_RESOURCE_REJECTED',
  );

  const wrongGame = {
    r: 'awardachievement', u: 'PlayerOne', t: launch.ticket,
    a: '101', h: '0', m: GAME_HASH_B,
  };
  wrongGame.v = requestSignature('awardachievement', wrongGame);
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm(wrongGame)),
    (error) => error.code === 'RA_PROXY_GAME_MISMATCH',
  );

  const wrongLeaderboard = {
    r: 'submitlbentry', u: 'PlayerOne', t: launch.ticket,
    i: '999', s: '100', m: GAME_HASH_A,
  };
  wrongLeaderboard.v = requestSignature('submitlbentry', wrongLeaderboard);
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm(wrongLeaderboard)),
    (error) => error.code === 'RA_PROXY_RESOURCE_REJECTED',
  );
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm({ r: 'lbinfo', i: '999', c: '10' })),
    (error) => error.code === 'RA_PROXY_RESOURCE_REJECTED',
  );
  assert.equal(fetchCount, 2);
});

test('a mismatched upstream game id cannot bind or populate a launch allowlist', async () => {
  const store = new MockAccountStore();
  store.setRetroAchievementsConnection(USER_A, { username: 'PlayerOne', token: DURABLE_TOKEN });
  const broker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async (_url, init) => {
      const operation = new URLSearchParams(init.body).get('r');
      if (operation === 'gameid') return jsonResponse({ Success: true, GameID: 42 });
      return jsonResponse({
        Success: true,
        GameId: 43,
        Sets: [{ Achievements: [{ ID: 101 }], Leaderboards: [{ ID: 201 }] }],
      });
    },
  });
  const launch = broker.issueLaunchTicket(USER_A, {
    systemId: 'snes', gameKey: 'Chrono Trigger', coreId: 'snes9x-ra-casual', gameHash: GAME_HASH_A,
  });
  await broker.proxyConnectRequest(USER_A, runtimeForm({ r: 'gameid', m: GAME_HASH_A }));
  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm({
      r: 'achievementsets', u: 'PlayerOne', t: launch.ticket, m: GAME_HASH_A,
    })),
    (error) => error.code === 'RA_PROXY_GAME_MISMATCH',
  );
  const unbound = broker.verifyLaunchTicket(launch.ticket, USER_A);
  assert.equal(unbound.gameId, 0);
  assert.deepEqual(unbound.achievementIds, []);
  assert.deepEqual(unbound.leaderboardIds, []);
});

test('durable-token redaction covers escaped JSON keys and values plus plain upstream text', async () => {
  const secret = 'provider"token\\value';
  const store = new MockAccountStore();
  store.setRetroAchievementsConnection(USER_A, { username: 'PlayerOne', token: secret });
  const broker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async (_url, init) => {
      const operation = new URLSearchParams(init.body).get('r');
      if (operation === 'achievementsets') {
        return jsonResponse({
          Success: true,
          GameId: 42,
          Sets: [{ Achievements: [{ ID: 101 }], Leaderboards: [] }],
        });
      }
      if (operation === 'awardachievement') {
        return jsonResponse({ Success: true, [secret]: secret });
      }
      return new Response(`plain:${secret}:tail`, { status: 200 });
    },
  });
  const launch = broker.issueLaunchTicket(USER_A, {
    systemId: 'snes', gameKey: 'Chrono Trigger', coreId: 'snes9x-ra-casual', gameHash: GAME_HASH_A,
  });
  await broker.proxyConnectRequest(USER_A, runtimeForm({
    r: 'achievementsets', u: 'PlayerOne', t: launch.ticket, m: GAME_HASH_A,
  }));

  const award = {
    r: 'awardachievement', u: 'PlayerOne', t: launch.ticket,
    a: '101', h: '0', m: GAME_HASH_A,
  };
  award.v = requestSignature('awardachievement', award);
  const jsonResult = await broker.proxyConnectRequest(USER_A, runtimeForm(award));
  assert.equal(jsonResult.body.includes(secret), false);
  assert.deepEqual(JSON.parse(jsonResult.body), { Success: true, [launch.ticket]: launch.ticket });

  const plainResult = await broker.proxyConnectRequest(USER_A, runtimeForm({
    r: 'ping', u: 'PlayerOne', t: launch.ticket,
    g: '42', h: '0', x: GAME_HASH_A,
  }));
  assert.equal(plainResult.body.toString('utf8'), `plain:${launch.ticket}:tail`);
  assert.equal(plainResult.body.includes(secret), false);
});

test('ticket and definition state stays within per-user and per-ticket memory caps', async () => {
  const store = new MockAccountStore();
  store.setRetroAchievementsConnection(USER_A, { username: 'PlayerOne', token: DURABLE_TOKEN });
  const broker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async () => jsonResponse({
      Success: true,
      GameId: 42,
      Sets: [{
        Achievements: Array.from({ length: 5001 }, (_value, index) => ({ ID: index + 1 })),
        Leaderboards: [],
      }],
    }),
  });
  const launches = Array.from({ length: 9 }, (_value, index) => broker.issueLaunchTicket(USER_A, {
    systemId: 'snes', gameKey: `Game ${index}`, coreId: 'snes9x-ra-casual', gameHash: GAME_HASH_A,
  }));
  assert.equal(broker.verifyLaunchTicket(launches[0].ticket, USER_A), null);
  assert.notEqual(broker.verifyLaunchTicket(launches[8].ticket, USER_A), null);

  await assert.rejects(
    broker.proxyConnectRequest(USER_A, runtimeForm({
      r: 'achievementsets', u: 'PlayerOne', t: launches[8].ticket, m: GAME_HASH_A,
    })),
    (error) => error.code === 'RA_UPSTREAM_INVALID',
  );
  const unbound = broker.verifyLaunchTicket(launches[8].ticket, USER_A);
  assert.equal(unbound.gameId, 0);
  assert.deepEqual(unbound.achievementIds, []);
});

test('upstream responses are stream-bounded before buffering and remain timed through body consumption', async () => {
  const store = new MockAccountStore();
  store.setRetroAchievementsConnection(USER_A, { username: 'PlayerOne', token: DURABLE_TOKEN });
  const tinyChunkPayload = Buffer.from(JSON.stringify({ Success: true, User: 'PlayerOne', Token: DURABLE_TOKEN }));
  const tinyChunkBroker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async () => new Response(new ReadableStream({
      start(controller) {
        for (const byte of tinyChunkPayload) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    }), { status: 200 }),
  });
  const tinyChunkLaunch = tinyChunkBroker.issueLaunchTicket(USER_A, {
    systemId: 'snes', gameKey: 'Chrono Trigger', coreId: 'snes9x-ra-casual', gameHash: GAME_HASH_A,
  });
  const tinyChunkResult = await tinyChunkBroker.proxyConnectRequest(USER_A, runtimeForm({
    r: 'login2', u: 'PlayerOne', t: tinyChunkLaunch.ticket,
  }));
  assert.equal(JSON.parse(tinyChunkResult.body).Token, tinyChunkLaunch.ticket);

  const fragmentedBroker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async () => new Response(new ReadableStream({
      start(controller) {
        for (let index = 0; index < 4097; index += 1) controller.enqueue(Uint8Array.of(65));
        controller.close();
      },
    }), { status: 200 }),
  });
  const fragmentedLaunch = fragmentedBroker.issueLaunchTicket(USER_A, {
    systemId: 'snes', gameKey: 'Chrono Trigger', coreId: 'snes9x-ra-casual', gameHash: GAME_HASH_A,
  });
  await assert.rejects(
    fragmentedBroker.proxyConnectRequest(USER_A, runtimeForm({
      r: 'login2', u: 'PlayerOne', t: fragmentedLaunch.ticket,
    })),
    (error) => error.code === 'RA_UPSTREAM_INVALID',
  );

  const oversizedBroker = new RetroAchievementsBroker({
    accountStore: store,
    fetchImpl: async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(MAX_CONNECT_RESPONSE_BYTES));
        controller.enqueue(Uint8Array.of(1));
        controller.close();
      },
    }), { status: 200 }),
  });
  const oversizedLaunch = oversizedBroker.issueLaunchTicket(USER_A, {
    systemId: 'snes', gameKey: 'Chrono Trigger', coreId: 'snes9x-ra-casual', gameHash: GAME_HASH_A,
  });
  await assert.rejects(
    oversizedBroker.proxyConnectRequest(USER_A, runtimeForm({
      r: 'login2', u: 'PlayerOne', t: oversizedLaunch.ticket,
    })),
    (error) => error.code === 'RA_UPSTREAM_INVALID',
  );

  let aborted = false;
  const timeoutBroker = new RetroAchievementsBroker({
    accountStore: store,
    requestTimeoutMs: 25,
    fetchImpl: async (_url, init) => new Response(new ReadableStream({
      start(controller) {
        init.signal.addEventListener('abort', () => {
          aborted = true;
          controller.error(new DOMException('aborted', 'AbortError'));
        }, { once: true });
      },
    }), { status: 200 }),
  });
  const timeoutLaunch = timeoutBroker.issueLaunchTicket(USER_A, {
    systemId: 'snes', gameKey: 'Chrono Trigger', coreId: 'snes9x-ra-casual', gameHash: GAME_HASH_A,
  });
  const startedAt = Date.now();
  await assert.rejects(
    timeoutBroker.proxyConnectRequest(USER_A, runtimeForm({
      r: 'login2', u: 'PlayerOne', t: timeoutLaunch.ticket,
    })),
    (error) => error.code === 'RA_UPSTREAM_UNAVAILABLE',
  );
  assert.equal(aborted, true);
  assert.ok(Date.now() - startedAt < 1000);
});
