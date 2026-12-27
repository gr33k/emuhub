'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Optional operator-supplied, read-only data. Never resolve names from requests.
function file(name) {
  if (path.basename(name) !== name || !name.endsWith('.json')) throw Error('Invalid catalog name');
  return path.join('/opt/emuhub-library', name);
}
function json(name) {
  const location = file(name);
  let fd;
  try {
    fd = fs.openSync(location, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024) throw Error('Invalid catalog');
    return JSON.parse(fs.readFileSync(fd, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('[EmuHub] Cannot load optional catalog:', name);
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}
function load(name, key) {
  const data = json(name);
  const rows = key ? data?.[key] : data;
  if (!Array.isArray(rows)) return [];
  const seen = new Set();
  for (const row of rows) {
    const leaf = row?.source;
    if (typeof leaf !== 'string' || !leaf || leaf === '.' || leaf === '..' ||
        /[\\/\0]/.test(leaf) || seen.has(leaf)) return [];
    seen.add(leaf);
  }
  return rows;
}
module.exports = { file, json, load };
