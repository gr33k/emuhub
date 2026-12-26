'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const pins = require('./web-achievement-pins.json');

const pack = 'web-achievements';
const bundled = path.join(__dirname, 'bundled-core-archives');

function location(name) {
  const match = /^([a-z0-9_-]+-ra-casual)-(?:legacy-|thread-)?wasm\.data$/.exec(name);
  if (!match) throw Error('Unexpected achievement archive name');
  const core = match[1];
  // N64 already ships in its own directories for the on-demand fallback.
  const dir = ['parallel_n64-ra-casual', 'mupen64plus_next-ra-casual'].includes(core) ? core : pack;
  return { dir, core };
}

function checkedBytes(file, hash) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > 64 * 1024 * 1024) throw Error('Invalid archive: ' + path.basename(file));
  const bytes = fs.readFileSync(file);
  if (createHash('sha256').update(bytes).digest('hex') !== hash) {
    throw Error('Archive hash mismatch: ' + path.basename(file));
  }
  return bytes;
}

// The release operator supplies a directory of distribution-cleared archives.
// Never discover files by globbing the installed runtime or ship game data.
function stagePack(source, root = bundled) {
  if (!path.isAbsolute(source)) throw Error('Provide an absolute archive directory');
  const dest = path.join(root, pack);
  if (fs.existsSync(dest)) throw Error('Use a clean build context');
  const scratch = fs.mkdtempSync(dest + '.stage-');
  try {
    for (const [name, hash] of Object.entries(pins)) {
      const { dir } = location(name);
      if (dir !== pack) {
        checkedBytes(path.join(root, dir, name), hash);
        continue;
      }
      fs.writeFileSync(path.join(scratch, name), checkedBytes(path.join(source, name), hash),
        { flag: 'wx', mode: 0o644 });
    }
    fs.chmodSync(scratch, 0o755);
    fs.renameSync(scratch, dest);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

function seedPack(coresDir, root = bundled, manifest = pins) {
  const installed = new Set();
  if (!fs.existsSync(path.join(root, pack))) return [];
  fs.mkdirSync(coresDir, { recursive: true });
  for (const [name, hash] of Object.entries(manifest)) {
    const { dir, core } = location(name);
    const target = path.join(coresDir, name);
    if (fs.lstatSync(target, { throwIfNoEntry: false })) continue;
    const bytes = checkedBytes(path.join(root, dir, name), hash);
    const temp = target + '.seed-' + randomUUID();
    const fd = fs.openSync(temp, 'wx');
    try {
      try {
        fs.writeFileSync(fd, bytes);
      } finally {
        fs.closeSync(fd);
      }
      // Publish only complete files and never replace a concurrent installer.
      fs.linkSync(temp, target);
      installed.add(core);
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    } finally {
      fs.unlinkSync(temp);
    }
  }
  return [...installed];
}

if (require.main === module) {
  const [action, source] = process.argv.slice(2);
  if (action !== 'stage' || !source) throw Error('Usage: node server/web-achievement-pack.js stage /approved/cores');
  stagePack(source);
}

module.exports = { location, seedPack, stagePack };
