const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  SUPERGRAFX_CANARY_GAMES,
  hasPinnedFile,
  isSuperGrafxCanaryGameMetadata,
  isSuperGrafxCanaryRequest,
} = require('./retroachievements-supergrafx-canary');

test('requires the exact admin cookie, origin, marker, and pinned game key', () => {
  const access = {
    auth: { authSource: 'cookie', user: { id: 'admin-1', role: 'admin' } },
    enabled: '1',
    adminId: 'admin-1',
    origin: 'https://example.test',
    requestOrigin: 'https://example.test',
    header: 'supergrafx-v1',
    body: { canary: 'supergrafx-v1', systemId: 'supergrafx', gameKey: 'Aldynes (Japan)' },
  };
  assert.equal(isSuperGrafxCanaryRequest(access), true);
  assert.equal(isSuperGrafxCanaryRequest({ ...access, origin: 'https://other.test' }), false);
  assert.equal(isSuperGrafxCanaryRequest({ ...access, auth: { ...access.auth, user: { id: 'player', role: 'player' } } }), false);
  assert.equal(isSuperGrafxCanaryRequest({ ...access, body: { ...access.body, gameKey: '1941 - Counter Attack (Japan)' } }), true);
  assert.equal(isSuperGrafxCanaryRequest({ ...access, body: { ...access.body, gameKey: 'Dai Makaimura (Japan)' } }), true);
  assert.equal(isSuperGrafxCanaryRequest({ ...access, body: { ...access.body, gameKey: 'Other (Japan)' } }), false);
  assert.equal(isSuperGrafxCanaryRequest({ ...access, body: { ...access.body, gameKey: '__proto__' } }), false);
  assert.equal(SUPERGRAFX_CANARY_GAMES['1941 - Counter Attack (Japan)'].mediaBytes, 664289);
  assert.equal(SUPERGRAFX_CANARY_GAMES['Dai Makaimura (Japan)'].mediaSha256,
    'd0cef5fd2728188ba1aa7b0189c9b6dffefb8b27c1adc58a028e4467a1b59c4e');
});

test('linked-player rollout is default-off and retains exact cookie and origin checks', () => {
  const access = {
    auth: { authSource: 'cookie', user: { id: 'player-2', role: 'player' } },
    enabled: '1',
    linkedPlayersEnabled: '1',
    linked: true,
    origin: 'https://example.test',
    requestOrigin: 'https://example.test',
    header: 'supergrafx-v1',
    body: { canary: 'supergrafx-v1', systemId: 'supergrafx', gameKey: 'Aldynes (Japan)' },
  };
  assert.equal(isSuperGrafxCanaryRequest(access), true);
  assert.equal(isSuperGrafxCanaryRequest({ ...access, linkedPlayersEnabled: '0' }), false);
  assert.equal(isSuperGrafxCanaryRequest({ ...access, linked: false }), false);
  assert.equal(isSuperGrafxCanaryRequest({ ...access, auth: { ...access.auth, authSource: 'bearer' } }), false);
  assert.equal(isSuperGrafxCanaryRequest({ ...access, origin: 'https://other.test' }), false);
  assert.equal(isSuperGrafxCanaryRequest({ ...access, auth: { ...access.auth, user: { id: '', role: 'player' } } }), false);
  assert.equal(isSuperGrafxCanaryRequest({ ...access, body: { ...access.body, gameKey: 'Other (Japan)' } }), false);
});

test('only accepts matching metadata for each pinned game', () => {
  const game = { systemId: 'supergrafx', gameKey: '1941 - Counter Attack (Japan)', game: {
    source_file: '1941 - Counter Attack (Japan).zip', rom_extension: '.zip',
  } };
  assert.equal(isSuperGrafxCanaryGameMetadata(game), true);
  assert.equal(isSuperGrafxCanaryGameMetadata({ ...game, game: { ...game.game, source_file: 'Aldynes (Japan).zip' } }), false);
  assert.equal(isSuperGrafxCanaryGameMetadata({ ...game, systemId: 'pce' }), false);
  assert.equal(isSuperGrafxCanaryGameMetadata({ systemId: 'supergrafx', gameKey: 'Dai Makaimura (Japan)', game: {
    source_file: 'Dai Makaimura (Japan).zip', rom_extension: '.zip',
  } }), true);
});

test('rejects changed and symlinked pinned media', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eh-ra-supergrafx-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const content = Buffer.from('owned-media');
  const source = path.join(root, 'source.zip');
  const link = path.join(root, 'link.zip');
  const hash = crypto.createHash('sha256').update(content).digest('hex');
  fs.writeFileSync(source, content);
  assert.equal(hasPinnedFile(source, content.length, hash), true);
  assert.equal(hasPinnedFile(source, content.length, '0'.repeat(64)), false);
  fs.symlinkSync(source, link);
  assert.equal(hasPinnedFile(link, content.length, hash), false);
});
