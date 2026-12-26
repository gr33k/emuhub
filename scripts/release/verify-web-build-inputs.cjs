'use strict';

// Verifies the reviewed artifacts. A matching build is not a license grant.
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function verifyPair(entry, bytes, revisions) {
  assert.equal(digest(bytes), entry.wasmSha256, entry.path + ': WASM changed');
  const core = revisions.get(entry.core);
  const frontend = revisions.get(entry.frontend);
  assert.ok(core && frontend, 'Missing source reference for ' + entry.path);
  assert.match(entry.frontendMarker, /^[0-9a-f]{7,40}$/);
  assert.ok(entry.frontend.startsWith(entry.frontendMarker));
  assert.ok(bytes.includes(entry.frontendMarker + '\0'), 'Missing frontend marker');
  assert.ok(bytes.includes(entry.version + '\0'), 'Missing core marker');
  if (entry.match === 'date-candidate') {
    assert.equal(core.evidence, 'date candidate only');
    return false;
  }
  assert.equal(entry.match, 'embedded');
  assert.equal(core.evidence, 'embedded revision');
  assert.ok(entry.version.includes(entry.core.slice(0, 7)), 'Unrelated core revision');
  return true;
}

function verify(dir) {
  const load = file => JSON.parse(fs.readFileSync(path.join(dir, 'core-notices', file), 'utf8'));
  const { inputs, entries } = load('web-builds.json');
  const revisions = new Map();
  for (const input of inputs) {
    assert.match(input.rev, /^[a-f0-9]{40}$/);
    assert.match(input.sha256, /^[a-f0-9]{64}$/);
    assert.ok(!revisions.has(input.rev));
    revisions.set(input.rev, input);
  }
  const notices = load('sources.json');
  for (const notice of notices) {
    assert.equal(path.basename(notice.file), notice.file);
    assert.equal(digest(fs.readFileSync(path.join(dir, 'core-notices', notice.file))), notice.sha256);
  }
  const pending = [];
  assert.equal(entries.length, 13, 'Review scope changed');
  assert.equal(new Set(entries.map(e => e.path)).size, entries.length);
  for (const entry of entries) {
    assert.match(entry.path, /^[a-zA-Z0-9_/-]+\.(data|wasm)$/);
    assert.ok(!path.isAbsolute(entry.path));
    const file = path.join(dir, entry.path);
    const raw = fs.readFileSync(file);
    assert.equal(digest(raw), entry.sha256, entry.path + ': payload changed');
    if (file.endsWith('.wasm')) {
      assert.equal(digest(fs.readFileSync(file.slice(0, -5) + '.js')), entry.jsSha256);
    }
    const bytes = file.endsWith('.wasm') ? raw : execFileSync('7z', ['e', '-so', file, '*.wasm'],
      { maxBuffer: 128 * 1024 * 1024, timeout: 30000 });
    if (!verifyPair(entry, bytes, revisions)) pending.push(entry.path);
  }
  return { verifiedFiles: entries.length, verifiedNotices: notices.length,
    embeddedPairs: entries.length - pending.length, pending };
}

if (require.main === module) {
  const result = verify(process.argv[2] || '/app/server');
  console.log(JSON.stringify(result));
  if (result.pending.length) process.exitCode = 2;
}
module.exports = { verifyPair, verify };
