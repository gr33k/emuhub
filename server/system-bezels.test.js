const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { systems } = require('./bezel-sources.json');
const { options, preview, entry, current, resolve, clear, install } = require('./system-bezels');

test('frame sources use owner forks at exact revisions', () => {
  const { sources } = require('./bezel-sources.json');
  assert.match(sources.Duimon, /^gr33k\/Retroarch-Overlays\/[a-f0-9]{40}$/);
  assert.match(sources.Batocera, /^gr33k\/batocera-bezel\/[a-f0-9]{40}$/);
  assert.deepEqual(options('gb').map(x => x.heightPercent), [57, 85]);
});

test('preview never selects, explicit choices never silently substitute, both remain cached', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'choices-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const row = entry('gb'), original = structuredClone(row);
  t.after(() => Object.assign(row, original));
  for (const asset of row.flat) {
    asset.bytes = asset.name.length;
    asset.sha256 = createHash('sha256').update(asset.name).digest('hex');
  }
  const request = async url => {
    assert.ok(url.startsWith('https://raw.githubusercontent.com/gr33k/'));
    return new Response(row.flat.find(a => url.endsWith(a.name + '.png')).name);
  };
  const offline = async () => { throw new Error('offline'); };
  assert.equal(await preview(root, 'gb', '../bad', request), null);
  assert.equal((await preview(root, 'gb', row.flat[1].sha256, request)).toString(), row.flat[1].name);
  assert.equal(current(root, 'gb'), null);
  await install(root, 'gb', false, request, 'Duimon');
  await assert.rejects(install(root, 'gb', false, offline, 'Batocera'), /Previous selection kept/);
  await assert.rejects(install(root, 'gb', false, request, 'other'), /unavailable/);
  assert.equal(current(root, 'gb').provider, 'Duimon');
  await install(root, 'gb', false, request, 'Batocera');
  assert.equal(resolve(root, 'gb', {}, {fit:'1'}).provider, 'Batocera');
  assert.equal(resolve(root, 'gb', {}, {fit:'1',web:'1'}).provider, 'Batocera');
  await install(root, 'gb', false, offline, 'Duimon');
  await install(root, 'gb', false, offline, 'Batocera');
});

test('regional models pair a flat fallback with their own curved design', async () => {
  for (const [id, model] of Object.entries({nes: 'Famicom', snes: 'Super Famicom', pce: 'TurboGrafx-16', pcecd: 'TurboGrafx-CD'})) {
    for (const geom of [false, true]) {
      const choices = options(id, geom);
      assert.equal(choices.filter(a => a.model === model).length, 1);
      assert.equal(choices[0].model, undefined);
    }
    await assert.rejects(install('', id, true, null, 'Batocera', model), { statusCode: 400 });
    await assert.rejects(install('', id, false, null, 'Duimon', '../other'), { statusCode: 400 });
  }
});

test('pinned provider order, unmodified 16:9 images and bounded openings', () => {
  assert.equal(Object.keys(systems).length, 78);
  assert.equal(entry('constructor'), null);
  assert.equal(entry('../gb'), null);
  assert.equal(entry('switch2').flat.length, 0);
  assert.equal(entry('vectrex').flat[0].provider, 'Batocera');
  assert.equal(entry('gba').geom.length, 0);
  for (const [id, row] of Object.entries(systems)) {
    for (const choices of [row.flat, row.geom]) {
      if (choices.length > 1) assert.deepEqual(choices.filter(c => !c.model).map(c => c.provider), ['Duimon', 'Batocera']);
      for (const a of choices) {
        assert.match(a.sha256, /^[0-9a-f]{64}$/);
        assert.ok(a.bytes > 0 && a.bytes <= 8388608 && a.width * 9 === a.height * 16);
        assert.equal(a.openings.length, ['3ds', 'nds'].includes(id) ? 2 : 1);
        for (const b of a.openings) {
          assert.ok(b.width > 0 && b.height > 0 && b.x >= 0 && b.y >= 0);
          assert.ok(b.x + b.width <= a.width && b.y + b.height <= a.height);
        }
      }
    }
  }
});

test('fallback, flat default, explicit Geom, disable, rollback and failed replacement', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'frames-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const id = 'snes', row = entry(id);
  const original = structuredClone(row);
  t.after(() => Object.assign(row, original));
  const custom = path.join(root, id, 'bezels', 'default.png');
  fs.mkdirSync(path.dirname(custom), { recursive: true });
  fs.writeFileSync(custom, 'original');
  for (const asset of [...row.flat, ...row.geom]) {
    asset.bytes = asset.name.length;
    asset.sha256 = createHash('sha256').update(asset.name).digest('hex');
  }
  let calls = 0;
  const request = async (url, options) => {
    assert.equal(options.redirect, 'error');
    const asset = [...row.flat, ...row.geom].find(a => url.endsWith(a.name + '.png'));
    return new Response(++calls === 1 ? 'bad' : asset.name);
  };
  const fit = { fit: '1' };
  await install(root, id, true, request);
  assert.equal(calls, 3);
  assert.equal(current(root, id).provider, 'Batocera');
  assert.equal(resolve(root, id, {}, fit).style, 'flat');
  assert.equal(resolve(root, id, {}, { ...fit, geom: '1' }).style, 'geom');
  assert.equal(resolve(root, id, { enabled: false }, { ...fit, mode: 'on' }).enabled, false);
  assert.equal(resolve(root, id, { systems: { snes: false } }, fit).enabled, false);
  assert.equal(resolve(root, id, { gameOverrides: true }, { ...fit, web: '1' }, true), null);
  assert.equal(resolve(root, id, { gameOverrides: true }, fit, true).style, 'flat');
  assert.equal(resolve(root, id, {}, {}), null);
  await assert.rejects(install(root, '../snes', true, request));
  const before = current(root, id);
  const savedChoices = row.flat;
  row.flat = [row.flat[0]];
  await assert.rejects(install(root, id, false, async () => new Response('wrong')));
  row.flat = savedChoices;
  assert.deepEqual(current(root, id), before);
  fs.unlinkSync(path.join(root, before.url.slice('/data/'.length)));
  assert.equal(resolve(root, id, {}, { ...fit, web: '1' }).scope, 'none');
  clear(root, id);
  assert.equal(resolve(root, id, {}, { ...fit, web: '1' }), null);
  assert.equal(current(root, id), null);
  assert.equal(fs.readFileSync(custom, 'utf8'), 'original');
});
