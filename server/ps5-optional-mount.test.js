'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createPs5IsoSourceHash } = require('./ps5-iso-source-hash');

test('NES-only installs never require a PS2 library or receipt directory', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'optional-ps2-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const romsDir = path.join(root, 'roms');
  const ps2ReceiptDir = path.join(root, 'receipts');
  const game = path.join(romsDir, 'nes', 'test.nes');
  fs.mkdirSync(path.dirname(game), { recursive: true });
  fs.writeFileSync(game, 'fixture');
  const hashes = createPs5IsoSourceHash({ romsDir, ps2ReceiptDir });
  assert.equal(hashes.headerFor(game), null);
  assert.equal(hashes.headerFor(path.join(romsDir, 'ps2', 'missing.iso')), null);
  assert.equal(hashes.request('/roms/ps2/missing.iso').status, 'invalid');
  assert.deepEqual(fs.readdirSync(romsDir), ['nes']);
  assert.equal(fs.existsSync(ps2ReceiptDir), false);
});
