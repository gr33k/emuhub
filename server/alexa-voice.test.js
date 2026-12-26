const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');

const {
  VoiceLaunchStore,
  normalizeVoiceText,
  parseVoiceLaunchQuery,
  resolveSystemIds,
  resolveVoiceLaunch,
} = require('./alexa-voice');

const INDEX = [
  { systemId: 'nes', systemName: 'NES', gameKey: 'Legend of Zelda, The (USA)', title: 'The Legend of Zelda' },
  { systemId: 'nes', systemName: 'NES', gameKey: 'Zelda II - The Adventure of Link (USA)', title: 'Zelda II: The Adventure of Link' },
  { systemId: 'nes', systemName: 'NES', gameKey: 'Super Mario Bros. (World)', title: 'Super Mario Bros.' },
  { systemId: 'snes', systemName: 'SNES', gameKey: 'Legend of Zelda, The - A Link to the Past (USA)', title: 'The Legend of Zelda: A Link to the Past' },
  { systemId: 'snes', systemName: 'SNES', gameKey: 'Doom (USA)', title: 'Doom' },
  { systemId: 'dos', systemName: 'DOS', gameKey: 'Doom (1993)', title: 'Doom' },
  { systemId: 'segaMD', systemName: 'Sega Genesis / Mega Drive', gameKey: 'Sonic The Hedgehog (USA, Europe)', title: 'Sonic the Hedgehog' },
  { systemId: 'psx', systemName: 'PlayStation', gameKey: 'Resident Evil 2 (USA)', title: 'Resident Evil 2' },
];

test('normalizes punctuation, spoken numbers, roman numerals, and common title speech', () => {
  assert.equal(normalizeVoiceText("Super Mario Bros. II"), 'super mario brothers 2');
  assert.equal(normalizeVoiceText("Pok\u00e9mon & Zelda"), 'pokemon and zelda');
  assert.equal(normalizeVoiceText('Resident Evil two'), 'resident evil 2');
});

test('maps NES regional names, acronyms, and common slang to one system', () => {
  for (const alias of [
    'NES',
    'Nintendo Entertainment System',
    'the original Nintendo',
    'Famicom',
    'Family Computer',
    'Nintendo 8-bit',
  ]) {
    assert.deepEqual(resolveSystemIds(INDEX, alias), { status: 'matched', ids: ['nes'] }, alias);
  }
  assert.deepEqual(resolveSystemIds(INDEX, 'Mega Drive'), { status: 'matched', ids: ['segaMD'] });
  assert.deepEqual(resolveSystemIds(INDEX, 'PS One'), { status: 'matched', ids: ['psx'] });
});

test('splits natural game requests from regional system names and slang', () => {
  assert.deepEqual(
    parseVoiceLaunchQuery('Zelda for Nintendo Entertainment System'),
    { title: 'zelda', system: 'nintendo entertainment system' },
  );
  assert.deepEqual(
    parseVoiceLaunchQuery('I want to play Zelda on the original Nintendo'),
    { title: 'zelda', system: 'original nintendo' },
  );
  assert.deepEqual(
    parseVoiceLaunchQuery('Sonic the Hedgehog Mega Drive'),
    { title: 'sonic the hedgehog', system: 'mega drive' },
  );
  assert.deepEqual(parseVoiceLaunchQuery('Doom'), { title: 'doom', system: '' });
});

test('resolves spoken titles within the requested system', () => {
  const originalZelda = resolveVoiceLaunch(INDEX, { title: 'Zelda', system: 'Nintendo Entertainment System' });
  assert.equal(originalZelda.status, 'matched');
  assert.equal(originalZelda.match.gameKey, 'Legend of Zelda, The (USA)');

  const zeldaTwo = resolveVoiceLaunch(INDEX, { title: 'Zelda two adventure of link', system: 'Famicom' });
  assert.equal(zeldaTwo.status, 'matched');
  assert.equal(zeldaTwo.match.gameKey, 'Zelda II - The Adventure of Link (USA)');

  const mario = resolveVoiceLaunch(INDEX, { title: 'Super Mario Brothers', system: 'original Nintendo' });
  assert.equal(mario.status, 'matched');
  assert.equal(mario.match.title, 'Super Mario Bros.');

  const sonic = resolveVoiceLaunch(INDEX, { title: 'Sonic the Hedgehog', system: 'Mega Drive' });
  assert.equal(sonic.status, 'matched');
  assert.equal(sonic.match.systemId, 'segaMD');
});

test('does not silently choose between equally strong cross-system matches', () => {
  const result = resolveVoiceLaunch(INDEX, { title: 'Doom' });
  assert.equal(result.status, 'ambiguous');
  assert.deepEqual(new Set(result.candidates.map((candidate) => candidate.systemId)), new Set(['dos', 'snes']));
});

test('persists hashed pairing credentials and redelivers until acknowledgement', () => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-alexa-voice-'));
  let now = 1_000_000;
  try {
    const store = new VoiceLaunchStore({ configDir, now: () => now });
    const created = store.createPairing({ userId: 'user-1', deviceId: 'fire-tv-1', name: 'Living Room Fire TV' });
    assert.match(created.pairingCode, /^\d{6}$/);
    assert.ok(created.deviceToken.length >= 40);

    const paired = store.completePairing({
      alexaUserId: 'amzn1.ask.account.private-user-id',
      pairingCode: created.pairingCode,
      skillSecret: 'skill-secret',
    });
    assert.deepEqual(paired, { deviceId: 'fire-tv-1', name: 'Living Room Fire TV' });

    const launch = {
      systemId: 'nes',
      systemName: 'NES',
      gameKey: 'Legend of Zelda, The (USA)',
      title: 'The Legend of Zelda',
    };
    const queued = store.queueLaunch({
      alexaUserId: 'amzn1.ask.account.private-user-id',
      skillSecret: 'skill-secret',
      requestId: 'request-1',
      launch,
    });
    assert.equal(queued.status, 'queued');
    assert.equal(queued.command.path, '/play/nes/Legend%20of%20Zelda%2C%20The%20(USA)');

    const duplicate = store.queueLaunch({
      alexaUserId: 'amzn1.ask.account.private-user-id',
      skillSecret: 'skill-secret',
      requestId: 'request-1',
      launch,
    });
    assert.equal(duplicate.command.id, queued.command.id);

    const firstDelivery = store.nextCommand({ deviceId: 'fire-tv-1', token: created.deviceToken });
    assert.equal(firstDelivery.authenticated, true);
    assert.equal(firstDelivery.command.id, queued.command.id);
    assert.equal(store.nextCommand({ deviceId: 'fire-tv-1', token: created.deviceToken }).command, null);

    now += 13_000;
    assert.equal(
      store.nextCommand({ deviceId: 'fire-tv-1', token: created.deviceToken }).command.id,
      queued.command.id,
    );
    assert.equal(store.acknowledge({
      deviceId: 'fire-tv-1',
      token: created.deviceToken,
      commandId: queued.command.id,
    }), true);
    assert.equal(store.nextCommand({ deviceId: 'fire-tv-1', token: created.deviceToken }).command, null);

    const storedText = fs.readFileSync(path.join(configDir, 'alexa-voice.json'), 'utf8');
    assert.equal(storedText.includes(created.deviceToken), false);
    assert.equal(storedText.includes('amzn1.ask.account.private-user-id'), false);
  } finally {
    fs.rmSync(configDir, { recursive: true, force: true });
  }
});
