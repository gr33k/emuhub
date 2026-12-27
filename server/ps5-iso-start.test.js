'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { startHandler, rankings } = require('./game-launches');

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5-start-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const images = path.join(dir, 'ps3', 'PS3ISO');
  fs.mkdirSync(images, { recursive: true });
  const handler = startHandler({
    dir, romsDir: dir,
    authenticate: req => req.client && ({ device: { id: 'd', clientId: req.client }, authSource: 'bearer' }),
    verify: () => ({session: { id: 's', deviceId: 'd', userId: 'u', clientId: 'ps5-native',
      gameKey: 'Bejeweled 3', systemId: 'ps3' }}),
    resolve: (systemId, gameKey) => gameKey === 'Configured' && {systemId, gameKey, title: 'Library game'},
  });
  const send = async (gameKey, n = 1, client = 'ps5-native', session = false, extra = {}) => {
    let status;
    await handler({client, get: () => session ? 's' : '', body: {event:'game-started', systemId:'ps3',
      gameKey, title:'client spoof', launchId: n.toString(16).padStart(32, '0'), ...extra}},
      {setHeader() {}, status(code) {status = code; return this;}, end() {}});
    return status;
  };
  return { dir, images, send, read: group => rankings(dir, x => x).find(row => row.id === group) };
}

test('PS5 starts use exact ISO stems, original title and one receipt per launch', async t => {
  const {images, send, read} = setup(t);
  const other = 'Red Dead Redemption - Game of the Year Edition';
  for (const key of ['Bejeweled 3.iso', other + '.ISO', 'Configured.iso'])
    fs.writeFileSync(path.join(images, key), 'x');
  assert.deepEqual(await Promise.all([send('Bejeweled 3'), send('Bejeweled 3')]), [204,204]);
  assert.equal(await send(other, 2), 204);
  assert.equal(await send('Configured', 3), 204);
  for (const group of ['ps5-native','native','all']) {
    assert.equal(read(group).count, 3);
    assert.deepEqual(read(group).topGames.map(g => g.title).sort(), ['Bejeweled 3','Library game',other]);
  }
  assert.equal(read('web').count, 0);
  fs.unlinkSync(path.join(images, 'Bejeweled 3.iso'));
  assert.equal(await send('Bejeweled 3', 4), 404);
});

test('inventory never grants starts to another client, session or launch phase', async t => {
  const {images, send, read} = setup(t);
  const key = 'Bejeweled 3';
  fs.writeFileSync(path.join(images, key + '.iso'), 'x');
  for (const client of [null, 'ios','web','android'])
    assert.equal(await send(key, 1, client), client ? 404 : 401);
  assert.equal(await send(key, 1, 'ps5-native', true), 404);
  assert.equal(await send(key, 1, 'ps5-native', false, {systemId:'ps2'}), 404);
  assert.equal(await send(key, 1, 'ps5-native', false, {event:'download'}), 400);
  assert.equal(read('all').count, 0);
});

test('missing, ambiguous, hidden, empty, linked and unsafe images are excluded', async t => {
  const {dir, images, send, read} = setup(t);
  for (const file of ['Exact.iso','same.iso','SAME.ISO','Empty.iso','.private.iso','a..b.iso','a\\b.iso','a\tb.iso'])
    fs.writeFileSync(path.join(images, file), file==='Empty.iso' ? '' : 'x');
  fs.mkdirSync(path.join(images, 'Folder.iso'));
  fs.symlinkSync('Exact.iso', path.join(images, 'Link.iso'));
  // A case-insensitive volume collapses same.iso and SAME.ISO to one entry.
  const ambiguous = fs.readdirSync(images).filter(f => f.toLowerCase() === 'same.iso').length === 2;
  if (!ambiguous) t.diagnostic('Case-collision fixture needs a case-sensitive filesystem');
  for (const key of ['Exact.iso','exact',' Exact',...(ambiguous ? ['same','SAME'] : []),'Empty','Missing','Link','Folder','.private','a..b','a\\b','a\tb','../Exact'])
    assert.equal(await send(key),404,key);
  fs.renameSync(images, images+'.old');
  assert.equal(await send('Exact'),404);
  fs.symlinkSync(images+'.old',images);
  assert.equal(await send('Exact'),404);
  fs.unlinkSync(images);
  fs.renameSync(images+'.old', images);
  fs.renameSync(path.join(dir,'ps3'),path.join(dir,'away'));
  fs.symlinkSync('away',path.join(dir,'ps3'));
  assert.equal(await send('Exact'),404);
  assert.equal(read('all').count,0);
});
