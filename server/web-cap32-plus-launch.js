'use strict';

const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { CAP32_WEB_PLUS_FORMAT } = require('./save-sync');

const ARCHIVE_SHA256 = '1994bc5fafdd7722a2b98efa7c7e0868deb02b51be42d72317f76d1d0851014a';
const ARCHIVE_SIZE = 4146304;
const ARCHIVE_URL = `/emulatorjs/cores/cap32-web-plus-${ARCHIVE_SHA256}.data`;

function loadCap32WebPlusArchive(filename) {
  if (!filename) return null;
  let fd;
  try {
    fd = fs.openSync(filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | fs.constants.O_NONBLOCK);
    const stat = fs.fstatSync(fd, { bigint: true });
    if (!stat.isFile() || stat.size !== BigInt(ARCHIVE_SIZE)) return null;
    const bytes = Buffer.alloc(ARCHIVE_SIZE);
    for (let offset = 0; offset < bytes.length;) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!count) return null;
      offset += count;
    }
    if (createHash('sha256').update(bytes).digest('hex') !== ARCHIVE_SHA256) return null;
    const descriptor = Object.freeze({ format: CAP32_WEB_PLUS_FORMAT, archiveUrl: ARCHIVE_URL });
    // Serve the already hashed bytes, so a later on-disk swap cannot change a qualified launch.
    return Object.freeze({
      descriptor,
      serve(res) {
        res.set({ 'Cache-Control': 'private, no-store', 'Cross-Origin-Resource-Policy': 'same-origin' });
        return res.type('application/octet-stream').send(bytes);
      },
    });
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function isCap32WebPlusTarget(runtimeGame, coreId) {
  return runtimeGame?.systemId === 'amstradcpc' && runtimeGame.gameKey === 'Batman The Movie' &&
    runtimeGame.game?.source_file === 'Batman The Movie.zip' && coreId === 'cap32';
}

function isCap32WebPlusWebAuth(auth) {
  return auth?.authSource === 'cookie' && auth.device?.clientId === 'web' &&
    auth.user?.status === 'active' && !auth.user.mustChangePassword;
}

function selectCap32WebPlus({ archive, webListener, auth, runtimeGame, coreId, requested }) {
  if (!webListener || requested !== true || !isCap32WebPlusWebAuth(auth) || !isCap32WebPlusTarget(runtimeGame, coreId)) return null;
  return archive?.descriptor || null;
}

module.exports = { ARCHIVE_URL, isCap32WebPlusTarget, isCap32WebPlusWebAuth, loadCap32WebPlusArchive, selectCap32WebPlus };
