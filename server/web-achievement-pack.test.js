'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { location, seedPack, stagePack } = require('./web-achievement-pack');
const pins = require('./web-achievement-pins.json');
const { SUPPORT_ENTRIES } = require('./retroachievements-support-matrix');
const r = require('./retroachievements-sega-core-readiness');

test('pinned files cover only the qualified Web companions and N64 alternate', () => {
  const lanes = { ...r.SEGA_RA_LANES, ...r.NES_RA_LANES, ...r.HANDHELD_RA_LANES, ...r.ADDITIONAL_RA_LANES };
  const targets = SUPPORT_ENTRIES.filter(e => e.qualification === 'qualified' && e.coreId.endsWith('-ra-casual'));
  const expected = new Set();
  for (const { systemId, coreId } of [...targets, r.N64_PARALLEL_RA_LANE]) {
    const lane = coreId === r.N64_PARALLEL_RA_LANE.coreId ? r.N64_PARALLEL_RA_LANE : lanes[systemId];
    const flavors = lane?.coreId === coreId ? lane.artifactFlavors : undefined;
    for (const flavor of flavors || ['wasm']) expected.add(coreId + '-' + flavor + '.data');
  }
  assert.deepEqual(Object.keys(pins).sort(), [...expected].sort());
  for (const [name, hash] of Object.entries(pins)) {
    assert.match(hash, /^[a-f0-9]{64}$/);
    assert.ok(location(name).core.endsWith('-ra-casual'));
  }
  assert.throws(() => location('../test-ra-casual-wasm.data'));
  assert.throws(() => location('fbneo-wasm.data'));
});

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'achievement-pack-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cores = path.join(root, 'cores');
  const name = 'example-ra-casual-wasm.data';
  const manifest = { [name]: createHash('sha256').update('approved').digest('hex') };
  const pack = path.join(root, location(name).dir);
  return { root, pack, cores, source: path.join(pack, name), target: path.join(cores, name),
    run: () => seedPack(cores, root, manifest) };
}

test('source-only builds do nothing; unapproved or incomplete staging fails closed', t => {
  const { run, cores, root, pack } = fixture(t);
  assert.deepEqual(run(), []);
  assert.equal(fs.existsSync(cores), false);
  assert.throws(() => stagePack(root, root), /ENOENT/);
  fs.writeFileSync(path.join(root, Object.keys(pins)[0]), 'wrong');
  assert.throws(() => stagePack(root, root), /hash mismatch/);
  assert.equal(fs.existsSync(pack), false);
  assert.equal(fs.readdirSync(root).length, 1);
});

test('cold install ignores stray files and preserves replacements on restart', t => {
  const { run, pack, cores, source, target } = fixture(t);
  fs.mkdirSync(pack);
  fs.writeFileSync(source, 'approved');
  fs.writeFileSync(path.join(pack, 'unexpected.data'), 'unreviewed');
  assert.deepEqual(run(), ['example-ra-casual']);
  assert.deepEqual(fs.readdirSync(cores), [path.basename(target)]);
  assert.equal(fs.readFileSync(target, 'utf8'), 'approved');
  fs.writeFileSync(target, 'custom');
  assert.deepEqual(run(), []);
  assert.equal(fs.readFileSync(target, 'utf8'), 'custom');
  fs.unlinkSync(target);
  fs.symlinkSync('missing', target);
  assert.deepEqual(run(), []);
  assert.equal(fs.readlinkSync(target), 'missing');
});

test('damaged or linked sources cannot seed a new installation', t => {
  const { run, pack, cores, source } = fixture(t);
  fs.mkdirSync(pack);
  fs.writeFileSync(source, 'wrong');
  assert.throws(run, /hash mismatch/);
  fs.unlinkSync(source);
  fs.symlinkSync('missing', source);
  assert.throws(run, /Invalid archive/);
  assert.deepEqual(fs.readdirSync(cores), []);
});
