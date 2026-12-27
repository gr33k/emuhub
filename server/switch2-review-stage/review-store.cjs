'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ID = /^[A-F0-9]{16}$/;
const ROLES = new Set(['logo', 'background', 'corner', 'screenshot']);
function createReviewStore(root) {
  if (!path.isAbsolute(root)) throw new Error('REVIEW_ROOT_INVALID');
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(root);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0)
    throw new Error('REVIEW_ROOT_UNSAFE');
  function file(titleId, role) {
    if (!ID.test(titleId || '') || !ROLES.has(role)) throw new Error('REVIEW_KEY_INVALID');
    return path.join(root, `${titleId}-${role}.json`);
  }
  return {
    read(titleId, role) {
      const target = file(titleId, role);
      let fd;
      try { fd = fs.openSync(target, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW); }
      catch (error) { if (error.code === 'ENOENT') return null; throw error; }
      try {
        const st = fs.fstatSync(fd);
        if (!st.isFile() || st.size > 8192) throw new Error('REVIEW_RECORD_UNSAFE');
        return JSON.parse(fs.readFileSync(fd, 'utf8'));
      } finally { fs.closeSync(fd); }
    },
    writeDecisionNoOverwrite(record) {
      const target = file(record.titleId, record.role);
      const bytes = Buffer.from(JSON.stringify(record) + '\n');
      if (bytes.length > 8192) throw new Error('REVIEW_RECORD_TOO_LARGE');
      const fd = fs.openSync(target, fs.constants.O_WRONLY | fs.constants.O_CREAT |
        fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
      try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); }
      finally { fs.closeSync(fd); }
      const dirFd = fs.openSync(root, fs.constants.O_RDONLY);
      try { fs.fsyncSync(dirFd); } finally { fs.closeSync(dirFd); }
    },
  };
}
module.exports = { createReviewStore };
