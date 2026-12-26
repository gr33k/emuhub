const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { createGameLogoIndex, pngBytesValid } = require('./game-logo-index');
function png() {
  function chunk(type, data) {
    const size = Buffer.alloc(4); size.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([size, body, crc]);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0); header.writeUInt32BE(1, 4); header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(Buffer.from([0, 255, 0, 0, 255]))), chunk('IEND', Buffer.alloc(0))]);
}

test('PNG integrity accepts small images but rejects truncation and damaged pixel data', async () => {
  const valid = png();
  assert.equal(await pngBytesValid(valid), true);
  assert.equal(await pngBytesValid(valid.subarray(0, valid.length - 12)), false);
  const corrupt = Buffer.from(valid); corrupt[44] ^= 1;
  assert.equal(await pngBytesValid(corrupt), false);
});

test('broken optional metadata does not hide otherwise usable PNG pixels', async () => {
  const valid = png();
  const metadata = Buffer.alloc(16);
  metadata.writeUInt32BE(4, 0);
  metadata.write('iCCP', 4);
  metadata.write('test', 8);
  // Deliberately bad ancillary CRC, as found in four usable library images.
  const withMetadata = Buffer.concat([valid.subarray(0, 33), metadata, valid.subarray(33)]);
  assert.equal(await pngBytesValid(withMetadata), true);
});

test('all systems share placeholder rejection, cached checks, and replacement detection', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'emuhub-logo-index-'));
  let reads = 0;
  const index = createGameLogoIndex({ io: { ...fs, readFile: async (...args) => { reads++; return fs.readFile(...args); } } });
  try {
    const file = path.join(dir, 'Game.png');
    await fs.writeFile(file, 'NOMEDIA');
    assert.equal((await index.scan(dir, ['Game.png'])).valid.size, 0);
    await fs.writeFile(file, png());
    assert.equal((await index.scan(dir, ['Game.png'])).valid.has('game.png'), true);
    assert.equal(reads, 1);
    await index.scan(dir, ['Game.png']); assert.equal(reads, 1);
    await fs.writeFile(file, 'NOMEDIA');
    assert.equal((await index.scan(dir, ['Game.png'])).valid.size, 0);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('background/corner/video placeholders are missing too, without decoding whole videos', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'emuhub-media-index-'));
  try {
    await fs.writeFile(path.join(dir, 'Bad.png'), '<html>failed</html>');
    await fs.writeFile(path.join(dir, 'Bad.mp4'), 'NOMEDIA');
    await fs.writeFile(path.join(dir, 'Good.png'), png());
    const index = createGameLogoIndex();
    assert.deepEqual([...((await index.scan(dir, ['Bad.png', 'Good.png'], { fullPng: false })).valid)], ['good.png']);
    assert.equal((await index.scan(dir, ['Bad.mp4'], { video: true })).valid.size, 0);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('persistent snapshots keep cold visits fast and invalidate when a file is atomically replaced', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'emuhub-persistent-index-'));
  try {
    const dir = path.join(root, 'logos'); await fs.mkdir(dir);
    const cacheDir = path.join(root, 'index');
    const file = path.join(dir, 'Game.png'); await fs.writeFile(file, png());
    await createGameLogoIndex({ cacheDir }).scan(dir, ['Game.png']);
    const io = { ...fs, open: async () => assert.fail('An unchanged snapshot must not read asset contents') };
    assert.equal((await createGameLogoIndex({ io, cacheDir }).scan(dir, ['Game.png'])).valid.has('game.png'), true);
    const temp = path.join(dir, 'replacement.tmp'); await fs.writeFile(temp, 'NOMEDIA'); await fs.rename(temp, file);
    assert.equal((await createGameLogoIndex({ cacheDir }).scan(dir, ['Game.png'])).valid.size, 0);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('a new media file reuses unchanged validated neighbors without decoding them again', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'emuhub-incremental-index-'));
  try {
    const dir = path.join(root, 'logos'); await fs.mkdir(dir);
    const cacheDir = path.join(root, 'index');
    const oldFile = path.join(dir, 'Old.png');
    const newFile = path.join(dir, 'New.png');
    await fs.writeFile(oldFile, png());
    await createGameLogoIndex({ cacheDir }).scan(dir, ['Old.png']);
    await fs.writeFile(newFile, png());
    const opened = [];
    const io = { ...fs, open: async (file, ...args) => {
      opened.push(file);
      return fs.open(file, ...args);
    } };
    const index = createGameLogoIndex({ io, cacheDir, refreshMs: Infinity });
    const result = await index.scan(dir, ['Old.png', 'New.png']);
    assert.deepEqual([...result.valid].sort(), ['new.png', 'old.png']);
    assert.deepEqual(opened, [newFile]);

    await fs.writeFile(oldFile, 'NOMEDIA');
    const refreshed = await index.scan(dir, ['Old.png', 'New.png'], { fresh: true });
    assert.equal(refreshed.valid.has('old.png'), false);
    assert.equal(refreshed.invalid.find(entry => entry.name === 'Old.png')?.reason, 'NOMEDIA');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
