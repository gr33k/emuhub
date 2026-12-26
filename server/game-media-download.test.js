const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const extract = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));

test('game downloads reject NOMEDIA without replacing a previous logo or leaving temporary files', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-media-'));
  const dest = path.join(dir, 'Arcana.png');
  const original = Buffer.from('previous-usable-image');
  fs.writeFileSync(dest, original);
  const context = {
    fs, path, crypto, Buffer,
    fetch: async () => ({ ok: true, headers: new Headers(), arrayBuffer: async () => Buffer.from('NOMEDIA') }),
    ensureDirectory: value => fs.mkdirSync(value, { recursive: true }),
    looksLikeHtmlPayload: () => false,
    redactSsUrl: () => '[provider-media]',
    optimizeMediaAssetInPlace: () => assert.fail('Invalid media must not reach the optimizer'),
  };
  vm.runInNewContext([
    extract('async function downloadToFile(', '\nfunction isValidImageBuffer'),
    extract('function isValidImageBuffer(', '\nfunction isValidZipBuffer'),
    extract('function isValidAssetFile(', '\n/** Detect real image extension'),
    extract('async function downloadFile(', '\nfunction promotePreferredCornerStyle'),
    'this.downloadFile = downloadFile;',
  ].join('\n'), context);
  try {
    await assert.rejects(context.downloadFile('https://provider.example/logo', dest), /ScreenScraper reports NOMEDIA/);
    assert.deepEqual(fs.readFileSync(dest), original);
    assert.deepEqual(fs.readdirSync(dir), ['Arcana.png']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('scraping skips only valid existing media, not placeholder filenames', () => {
  const check = extract('// Check which types still need downloading', '// Make ONE API call per game');
  assert.match(check, /isValidAssetFile\(destPath, ext\)/);
  assert.doesNotMatch(check, /if \(fs\.existsSync\(destPath\)\)/);
});

test('image validation rejects a corrupt JPEG lookalike after the SOI bytes', () => {
  const context = { Buffer };
  vm.runInNewContext(
    extract('function isValidImageBuffer(', '\nfunction isValidZipBuffer')
      + '\nthis.isValidImageBuffer = isValidImageBuffer;',
    context,
  );

  assert.equal(context.isValidImageBuffer(Buffer.from('ffd8828202020045', 'hex')), false);
  assert.equal(context.isValidImageBuffer(Buffer.from('ffd8ffe000104a46', 'hex')), true);
  assert.equal(context.isValidImageBuffer(Buffer.from('89504e470d0a1a0a', 'hex')), true);
});

test('theme selection copies prepared uploads without video encoding or image aliases for MP4', () => {
  const route = extract("mgmt.post('/api/admin/theme/assets/:systemId'", '// Content-type sniffing middleware');
  assert.doesNotMatch(route, /optimizeMediaAssetInPlace|optimizeVideoFileInPlace/);
  assert.equal((route.match(/if \(type !== 'videos' && uploadedExt !== '\.png'\)/g) || []).length, 2);
  const upload = extract("mgmt.post('/api/admin/theme/upload/:systemId/:type'", '// POST: select asset source');
  assert.equal((upload.match(/optimizeMediaAssetInPlace\(/g) || []).length, 1);
});
