const path = require('path');
const { hasPinnedFile } = require('./retroachievements-supergrafx-canary');

const CANARY_ID = 'colecovision-dkjr-v1';
const GAME_KEY = 'Donkey Kong Jr (USA, Europe)';
const SOURCE_FILE = `${GAME_KEY}.col`;
const GAME_MD5 = '1eb2b9c2d1d113f3860f345a07baeb42';
const GAME_SHA256 = '0c679431bc6880a0b95e6b213dc20bc1d6b1f7b0c8735d6a62ea3f11eca4d2ee';
const COLECO_CANARY_GAMES = Object.freeze({
  [GAME_KEY]: Object.freeze({ sourceFile: SOURCE_FILE, md5: GAME_MD5, sha256: GAME_SHA256 }),
});
const CORE_SHA256 = '09bf82692546d21ea4faf27f1292e11f52e3b14619d05d8f86c1e3200723d699';
const CORE_ALIAS_FILENAME = 'gearcoleco-ra-casual-wasm.data';

function isPinnedColecoCanaryCoreReady(coresDir) {
  return Boolean(coresDir)
    && hasPinnedFile(path.join(coresDir, CORE_ALIAS_FILENAME), 3166296, CORE_SHA256);
}

function isColecoCanaryCookieAuth({ auth, origin, requestOrigin, linked = false } = {}) {
  return auth?.authSource === 'cookie'
    && (auth.user?.role === 'admin' || (auth.user?.role === 'player' && linked === true))
    && typeof origin === 'string'
    && origin === requestOrigin;
}

function getColecoCanaryGameProfile(gameKey) {
  return Object.hasOwn(COLECO_CANARY_GAMES, gameKey) ? COLECO_CANARY_GAMES[gameKey] : null;
}

function isColecoCanaryRequest({ auth, origin, requestOrigin, header, body, linked = false } = {}) {
  return isColecoCanaryCookieAuth({ auth, origin, requestOrigin, linked })
    && header === CANARY_ID
    && body?.canary === CANARY_ID
    && body?.canaryOptIn === true
    && body?.systemId === 'colecovision'
    && body?.gameKey === GAME_KEY;
}

function isPinnedColecoCanaryReady(game, romsDir, coresDir) {
  const profile = getColecoCanaryGameProfile(game?.gameKey);
  return game?.systemId === 'colecovision'
    && Boolean(profile)
    && game.game?.source_file === profile.sourceFile
    && game.game?.rom_extension === '.col'
    && hasPinnedFile(path.join(romsDir, 'colecovision', profile.sourceFile), 16384, profile.sha256)
    && isPinnedColecoCanaryCoreReady(coresDir);
}

module.exports = {
  CANARY_ID,
  CORE_ALIAS_FILENAME,
  CORE_SHA256,
  GAME_MD5,
  COLECO_CANARY_GAMES,
  getColecoCanaryGameProfile,
  isColecoCanaryCookieAuth,
  isColecoCanaryRequest,
  isPinnedColecoCanaryReady,
  isPinnedColecoCanaryCoreReady,
};
