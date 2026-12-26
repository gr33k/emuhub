'use strict';

// Run against the packaged server, not the operator's /data directory.
// This is an evidence inventory, never an automatic grant of permission.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const restricted = /^(?:fbneo_neogeo|fbalpha2012|genesis[-_]plus[-_]gx|picodrive|snes9x|mame2000|opera)(?:[-_.]|$)/i;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const missing = /License text was not available|licenses apply\.\s*$/im;

function hasSourceRevision(build) {
  const isCommit = value => typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value);
  if (Object.hasOwn(build, 'retroarchCommit') && !isCommit(build.retroarchCommit)) return false;
  if (Object.hasOwn(build, 'sources')) {
    if (!build.sources || typeof build.sources !== 'object' || Array.isArray(build.sources)) return false;
    const rows = Object.values(build.sources);
    return rows.length > 0 && rows.every(source => isCommit(source?.commit ?? source));
  }
  return isCommit(build.upstreamCommit ?? build.quasi88Commit);
}

function inventory(serverDir) {
  const artifacts = [];
  const pins = JSON.parse(fs.readFileSync(path.join(serverDir, 'web-achievement-pins.json')));
  const pending = new Set(Object.keys(pins));
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) throw Error('Check linked artifact: ' + file);
      if (entry.isDirectory()) {
        visit(file);
        continue;
      }
      if (!/\.(?:wasm|7z|data)$/i.test(entry.name)) continue;
      const archive = !entry.name.endsWith('.wasm');
      const read = name => {
        if (archive) return execFileSync('7z', ['e', '-so', file, name], {
          timeout: 15000, maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
        });
        const sidecar = path.join(dir, name);
        return fs.existsSync(sidecar) ? fs.readFileSync(sidecar) : Buffer.alloc(0);
      };
      const hash = sha(fs.readFileSync(file));
      if (Object.hasOwn(pins, entry.name)) {
        if (hash !== pins[entry.name] || !pending.delete(entry.name)) throw Error('Pin or duplicate: ' + entry.name);
      }
      const notice = read('license.txt');
      const meta = read('build.json');
      const build = meta.length ? JSON.parse(meta) : {};
      const text = notice.toString();
      const gaps = [];
      if (!notice.length) gaps.push('missing notice');
      else if (missing.test(text) || notice.length < 300) gaps.push('incomplete notice');
      if (!hasSourceRevision(build)) gaps.push('check source revision');
      if (restricted.test(entry.name) || /may not be sold|monetary profit|for non-commercial purposes/i.test(text)) {
        gaps.push('review use restrictions');
      }
      artifacts.push({
        path: path.relative(serverDir, file), sha256: hash,
        noticeSha256: notice.length ? sha(notice) : null,
        buildInfoSha256: meta.length ? sha(meta) : null,
        gaps,
      });
    }
  }
  for (const entry of fs.readdirSync(serverDir).sort()) {
    if (entry === 'bundled-core-archives' || entry === 'extra-cores' || entry.endsWith('-core')) {
      const dir = path.join(serverDir, entry);
      if (fs.lstatSync(dir).isDirectory()) visit(dir);
    }
  }
  if (pending.size) throw Error('Missing pinned archives: ' + [...pending].join(', '));
  return artifacts.sort((a, b) => a.path.localeCompare(b.path, 'en'));
}

if (require.main === module) {
  const artifacts = inventory(process.argv[2] || '/app/server');
  console.log(JSON.stringify({ artifacts }, null, 2));
  if (artifacts.some(row => row.gaps.length)) process.exitCode = 2;
}
module.exports = { inventory, hasSourceRevision };
