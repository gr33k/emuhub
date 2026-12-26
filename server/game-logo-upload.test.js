const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const extract = (a, b) => source.slice(source.indexOf(a), source.indexOf(b, source.indexOf(a)));
function uploadContext() {
  const context = { fs, path, crypto, Buffer, execFileSync, FFMPEG_BIN: '/usr/bin/ffmpeg',
    ensureDirectory: dir => fs.mkdirSync(dir, { recursive: true }), optimizePngFileInPlace: () => false };
  vm.runInNewContext(extract('function isValidImageBuffer(', '\nfunction isValidZipBuffer')
    + extract('function detectExtFromBytes(', '\n/** Detect file extension from data URL')
    + extract('function writeOptimizedGameImageUpload(', '\n/** Find all uploaded asset variants')
    + '\nthis.upload = writeOptimizedGameImageUpload;', context);
  return context;
}
test('unsupported and corrupt PNG uploads return 400 and preserve previous media and directory', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-upload-'));
  const dest = path.join(dir, 'Game.png'); const original = Buffer.from('previous-image');
  fs.writeFileSync(dest, original);
  try {
    const context = uploadContext();
    for (const payload of [Buffer.from('NOMEDIA'), Buffer.from('<svg></svg>'), Buffer.from('89504e470d0a1a0a', 'hex')]) {
      assert.throws(() => context.upload(payload, dest, 'logos', 'claimed-valid.png'), error => error.statusCode === 400);
      assert.deepEqual(fs.readFileSync(dest), original);
      assert.deepEqual(fs.readdirSync(dir), ['Game.png']);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('JPEG uploads are decoded to PNG before atomic replacement', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-upload-'));
  try {
    const jpeg = path.join(dir, 'source.jpg');
    execFileSync('/usr/bin/ffmpeg', ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'color=red:size=32x32', '-frames:v', '1', '-threads', '1', jpeg]);
    const dest = path.join(dir, 'Game.png');
    uploadContext().upload(fs.readFileSync(jpeg), dest, 'logos', 'wrong-extension.png');
    assert.equal(fs.readFileSync(dest).subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    execFileSync('/usr/bin/ffmpeg', ['-v', 'error', '-xerror', '-i', dest, '-f', 'null', '-']);
    assert.deepEqual(fs.readdirSync(dir).sort(), ['Game.png', 'source.jpg']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('missing-scope selection uses validated media rather than filename existence', () => {
  const context = { path, DATA_DIR: '/data', isValidAssetFile: () => false };
  vm.runInNewContext(extract('function getExistingMediaCount(', '\nconst MEDIA_SCRAPE_HASH_LIMIT_BYTES')
    + '\nthis.queue = shouldQueueMediaScrapeGame;', context);
  assert.equal(context.queue('snes', 'Game', ['logos'], 'missing'), true);
  assert.equal(context.queue('snes', 'Game', ['logos'], 'missing', { logos: new Set(['game.png']) }), false);
  assert.equal(context.queue('snes', 'Game', ['logos'], 'missing', { logos: new Set() }), true);
});
