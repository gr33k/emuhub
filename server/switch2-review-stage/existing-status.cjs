'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const DIR = { logo: 'logos', background: 'backgrounds', corner: 'corners', screenshot: 'screenshots' };
function existingStatus(candidate, mediaRoot) {
  const result = {};
  for (const [role, dir] of Object.entries(DIR)) {
    const expected = candidate.roles?.[role]?.sha256;
    if (!expected) continue;
    const file = path.join(mediaRoot, dir, candidate.titleId + '.png');
    let fd;
    try { fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW); }
    catch (error) {
      if (error.code === 'ENOENT') { result[role] = 'not-published'; continue; }
      result[role] = 'incumbent-conflict'; continue;
    }
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.nlink !== 1 || st.size > 10 * 1024 * 1024) {
        result[role] = 'incumbent-conflict'; continue;
      }
      const hash = crypto.createHash('sha256').update(fs.readFileSync(fd)).digest('hex');
      result[role] = hash === expected ? 'already-published-exact' : 'incumbent-conflict';
    } finally { fs.closeSync(fd); }
  }
  return result;
}
module.exports = { existingStatus };
