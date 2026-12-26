const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SUPERGRAFX_CANARY_ID = 'supergrafx-v1';
const SUPERGRAFX_CANARY_CORE_ID = 'mednafen_supergrafx-ra-casual';
const SUPERGRAFX_CANARY_GAME_KEY = 'Aldynes (Japan)';
const SUPERGRAFX_CANARY_GAMES = Object.freeze({
  'Aldynes (Japan)': Object.freeze({
    sourceFile: 'Aldynes (Japan).zip',
    mediaBytes: 512172,
    mediaSha256: 'a65ecce4687fdbfeda0c88554667a5ed45aa1e6fd08db32a67afb884b679b945',
  }),
  '1941 - Counter Attack (Japan)': Object.freeze({
    sourceFile: '1941 - Counter Attack (Japan).zip',
    mediaBytes: 664289,
    mediaSha256: '847a144ad90e09375c3f1484a33d292c7b4398a49bfb11254fd3c3401df130d5',
  }),
  'Dai Makaimura (Japan)': Object.freeze({
    sourceFile: 'Dai Makaimura (Japan).zip',
    mediaBytes: 679793,
    mediaSha256: 'd0cef5fd2728188ba1aa7b0189c9b6dffefb8b27c1adc58a028e4467a1b59c4e',
  }),
});
const SUPERGRAFX_CANARY_ARTIFACT_BYTES = 3201900;
const SUPERGRAFX_CANARY_ARTIFACT_SHA256 = 'ace2f2ec82a06ff18f6e3170af0ae0536ff4c63f8fa799c0b8c733598a8278a8';

function hasPinnedFile(filePath, expectedBytes, expectedSha256) {
  let fd;
  try {
    fd = fs.openSync(filePath, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size !== expectedBytes) return false;
    const digest = crypto.createHash('sha256');
    const chunk = Buffer.allocUnsafe(64 * 1024);
    let total = 0;
    while (total <= expectedBytes) {
      const count = fs.readSync(fd, chunk, 0, Math.min(chunk.length, expectedBytes - total + 1), null);
      if (count === 0) break;
      total += count;
      if (total > expectedBytes) return false;
      digest.update(chunk.subarray(0, count));
    }
    return total === expectedBytes && digest.digest('hex') === expectedSha256;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function isSuperGrafxCanaryCookieAuth({
  auth, enabled, adminId, playerEnabled, playerId, linkedPlayersEnabled, linked,
  origin, requestOrigin,
} = {}) {
  const expectedAdminId = String(adminId || '').trim();
  const expectedPlayerId = String(playerId || '').trim();
  const user = auth?.user;
  const allowedUser = (user?.role === 'admin' && expectedAdminId && user.id === expectedAdminId)
    || (user?.role === 'player' && playerEnabled === '1' && expectedPlayerId && user.id === expectedPlayerId)
    || (user?.role === 'player' && linkedPlayersEnabled === '1' && linked === true && Boolean(user.id));
  return enabled === '1'
    && auth?.authSource === 'cookie'
    && Boolean(allowedUser)
    && typeof origin === 'string'
    && origin === requestOrigin;
}

function isSuperGrafxCanaryRequest({ body, header, ...access } = {}) {
  return isSuperGrafxCanaryCookieAuth(access)
    && header === SUPERGRAFX_CANARY_ID
    && body?.canary === SUPERGRAFX_CANARY_ID
    && body?.systemId === 'supergrafx'
    && Object.hasOwn(SUPERGRAFX_CANARY_GAMES, body?.gameKey);
}

function isSuperGrafxCanaryGameMetadata(runtimeGame) {
  const key = runtimeGame?.gameKey;
  const profile = Object.hasOwn(SUPERGRAFX_CANARY_GAMES, key) ? SUPERGRAFX_CANARY_GAMES[key] : null;
  return runtimeGame?.systemId === 'supergrafx'
    && Boolean(profile)
    && runtimeGame?.game?.source_file === profile.sourceFile
    && runtimeGame?.game?.rom_extension === '.zip';
}

function isPinnedSuperGrafxCanaryGame(runtimeGame, romsDir) {
  if (!isSuperGrafxCanaryGameMetadata(runtimeGame) || !romsDir) return false;
  const profile = SUPERGRAFX_CANARY_GAMES[runtimeGame.gameKey];
  return hasPinnedFile(
    path.join(romsDir, 'supergrafx', profile.sourceFile),
    profile.mediaBytes,
    profile.mediaSha256,
  );
}

module.exports = {
  SUPERGRAFX_CANARY_ARTIFACT_BYTES,
  SUPERGRAFX_CANARY_ARTIFACT_SHA256,
  SUPERGRAFX_CANARY_CORE_ID,
  SUPERGRAFX_CANARY_GAMES,
  SUPERGRAFX_CANARY_GAME_KEY,
  SUPERGRAFX_CANARY_ID,
  hasPinnedFile,
  isPinnedSuperGrafxCanaryGame,
  isSuperGrafxCanaryGameMetadata,
  isSuperGrafxCanaryCookieAuth,
  isSuperGrafxCanaryRequest,
};
