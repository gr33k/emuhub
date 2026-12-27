'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { validateImage } = require('./image-decoder.cjs');

const ID = /^[A-F0-9]{16}$/;
const ROLES = new Set(['logo', 'background', 'corner', 'screenshot']);
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const fail = code => { throw new Error(code); };

function createAcquisitionStore(root) {
  if (!path.isAbsolute(root || '')) fail('ACQUISITION_ROOT_INVALID');
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const rootStat = fs.lstatSync(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink() || (rootStat.mode & 0o077))
    fail('ACQUISITION_ROOT_UNSAFE');

  function dir(titleId) {
    if (!ID.test(titleId || '')) fail('ACQUISITION_TITLE_INVALID');
    return path.join(root, titleId);
  }
  function safeRead(file, max) {
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.nlink !== 1 || st.size < 1 || st.size > max)
        fail('ACQUISITION_FILE_UNSAFE');
      const bytes = fs.readFileSync(fd);
      if (bytes.length !== st.size) fail('ACQUISITION_FILE_CHANGED');
      return bytes;
    } finally { fs.closeSync(fd); }
  }
  function read(titleId) {
    const folder = dir(titleId);
    let st;
    try { st = fs.lstatSync(folder); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    if (!st.isDirectory() || st.isSymbolicLink() || (st.mode & 0o077))
      fail('ACQUISITION_DIR_UNSAFE');
    const record = JSON.parse(safeRead(path.join(folder, 'manifest.json'), 8192));
    const candidate = record.candidate;
    if (record.schema !== 'emuhub.switch2.private-acquisition.v1' ||
        candidate?.titleId !== titleId || candidate.publishAllowed !== false ||
        candidate.playable !== false || !candidate.sourceReceiptSha256 ||
        !candidate.previewProvenanceSha256) fail('ACQUISITION_MANIFEST_INVALID');
    const images = new Map();
    for (const [role, art] of Object.entries(candidate.roles || {})) {
      if (!ROLES.has(role) || !/^[a-f0-9]{64}$/.test(art?.sha256 || ''))
        fail('ACQUISITION_ROLE_INVALID');
      const bytes = safeRead(path.join(folder, role + '.png'), 10 * 1024 * 1024);
      const decoded = validateImage(bytes, role);
      if (sha(bytes) !== art.sha256 || bytes.length !== art.bytes ||
          decoded.width !== art.width || decoded.height !== art.height)
        fail('ACQUISITION_IMAGE_CHANGED');
      images.set(role, bytes);
    }
    return { candidate, images };
  }
  function write(candidate, images) {
    if (!ID.test(candidate?.titleId || '') || candidate.publishAllowed !== false ||
        candidate.playable !== false || !(images instanceof Map) || !images.size)
      fail('ACQUISITION_NOT_REVIEWABLE');
    const folder = dir(candidate.titleId);
    fs.mkdirSync(folder, { mode: 0o700 }); // EEXIST quarantines retries and torn writes.
    for (const [role, art] of Object.entries(candidate.roles)) {
      const bytes = images.get(role);
      if (!ROLES.has(role) || !Buffer.isBuffer(bytes) || sha(bytes) !== art.sha256 ||
          bytes.length !== art.bytes) fail('ACQUISITION_IMAGE_MISMATCH');
      const file = path.join(folder, role + '.png');
      const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT |
        fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
      try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); }
      finally { fs.closeSync(fd); }
    }
    const record = Buffer.from(JSON.stringify({ schema: 'emuhub.switch2.private-acquisition.v1',
      candidate }) + '\n');
    if (record.length > 8192) fail('ACQUISITION_MANIFEST_TOO_LARGE');
    const fd = fs.openSync(path.join(folder, 'manifest.json'), fs.constants.O_WRONLY |
      fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
    try { fs.writeFileSync(fd, record); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    const dirFd = fs.openSync(folder, fs.constants.O_RDONLY);
    try { fs.fsyncSync(dirFd); } finally { fs.closeSync(dirFd); }
    return read(candidate.titleId).candidate;
  }
  return { read, write };
}
module.exports = { createAcquisitionStore };
