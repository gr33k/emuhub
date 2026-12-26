'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { gameBezelCandidates, plausibleBezelDimensions } = require('./screenscraper-game-bezel');

test('16:9 and 4:3 bezel candidates are separate and prefer the selected region then World', () => {
  const medias = [
    { type: 'bezel-16-9', region: 'wor', url: 'wide-world' },
    { type: 'bezel-4-3', region: 'us', url: 'classic-us' },
    { type: 'bezel-16-9', region: 'de', url: 'wide-de' },
    { type: 'bezel-16-9', region: 'us', url: 'wide-us' },
    { type: 'wheel', region: 'us', url: 'wheel' },
  ];
  assert.deepEqual(gameBezelCandidates(medias, '16-9', 'de').map(media => media.url), ['wide-de', 'wide-world', 'wide-us']);
  assert.deepEqual(gameBezelCandidates(medias, '4-3', 'de').map(media => media.url), ['classic-us']);
});

test('candidate dimensions must match the requested display ratio', () => {
  assert.equal(plausibleBezelDimensions({ width: 1920, height: 1080 }, '16-9'), true);
  assert.equal(plausibleBezelDimensions({ width: 1600, height: 1200 }, '4-3'), true);
  assert.equal(plausibleBezelDimensions({ width: 1600, height: 1200 }, '16-9'), false);
  assert.equal(plausibleBezelDimensions({ width: 320, height: 180 }, '16-9'), false);
});

test('bulk scrape stages reviewed candidates without changing active player bezels', () => {
  const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  const stage = source.match(/async function stageScreenScraperGameBezels[\s\S]*?\n}\n/)?.[0] || '';
  assert.match(stage, /'bezel-candidates'/);
  assert.match(stage, /openingVerified: false/);
  assert.match(stage, /plausibleBezelDimensions/);
  assert.match(stage, /isScreenScraperMediaUrl/);
  assert.match(stage, /maxBytes: 32 \* 1024 \* 1024/);
  assert.doesNotMatch(stage, /['"]bezels['"]/);
});

test('a downloaded 16:9 bezel is staged with review metadata and never activates', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-bezel-candidate-'));
  try {
    const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
    const stage = source.match(/async function stageScreenScraperGameBezels[\s\S]*?\n}\n/)?.[0];
    assert.ok(stage);
    const pngHeader = Buffer.alloc(24);
    Buffer.from('89504e470d0a1a0a', 'hex').copy(pngHeader);
    pngHeader.write('IHDR', 12);
    pngHeader.writeUInt32BE(1920, 16);
    pngHeader.writeUInt32BE(1080, 20);
    const dimensions = file => {
      if (!fs.existsSync(file)) return null;
      const bytes = fs.readFileSync(file);
      if (!bytes.subarray(0, 8).equals(pngHeader.subarray(0, 8))) return null;
      return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
    };
    const calls = [];
    const context = {
      fs, path, crypto, Date, DATA_DIR: root,
      isSafeMediaKey: value => Boolean(value && !/[\\/]/.test(value)),
      isValidAssetFile: file => Boolean(dimensions(file)),
      readPngDimensions: dimensions,
      plausibleBezelDimensions, gameBezelCandidates,
      ensureDirectory: directory => fs.mkdirSync(directory, { recursive: true }),
      writeFileAtomic: (file, data) => fs.writeFileSync(file, data),
      isScreenScraperMediaUrl: url => new URL(url).hostname.endsWith('.screenscraper.fr'),
      downloadToFile: async (url, file, options) => {
        calls.push({ url, options });
        fs.writeFileSync(file, pngHeader);
      },
    };
    const run = vm.runInNewContext(`${stage}\nstageScreenScraperGameBezels`, context);
    const result = await run([{ type: 'bezel-16-9', region: 'us', url: 'https://cdn.screenscraper.fr/bezel.png' }], 'wiiu', 'Test Game', ['16-9'], 'us');
    assert.deepEqual([...result.staged], ['16-9']);
    assert.deepEqual([...result.missing], []);
    assert.equal(calls[0].options.streamToDisk, true);
    assert.equal(calls[0].options.maxBytes, 32 * 1024 * 1024);
    const candidate = path.join(root, 'wiiu', 'bezel-candidates', '16-9', 'Test Game.png');
    assert.ok(fs.existsSync(candidate));
    assert.equal(JSON.parse(fs.readFileSync(`${candidate}.json`, 'utf8')).openingVerified, false);
    assert.equal(fs.existsSync(path.join(root, 'wiiu', 'bezels', 'Test Game.png')), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
