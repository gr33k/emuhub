const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const REPO_ROOT = path.resolve(__dirname, '..');
const PUBLIC_LOGO = path.join(REPO_ROOT, 'public', 'emuhub-logo.png');
const SOCIAL_PREVIEW = path.join(REPO_ROOT, 'public', 'emuhub-social-preview-20260831.png');
const INDEX_HTML = path.join(REPO_ROOT, 'index.html');
const FIRETV_SOURCE_DIR = process.env.EMUHUB_FIRETV_SOURCE_DIR;
const ANDROID_LOGO = FIRETV_SOURCE_DIR && path.join(
  FIRETV_SOURCE_DIR,
  'app',
  'src',
  'main',
  'res',
  'drawable-nodpi',
  'emuhub_logo.png',
);
const REACT_LOADING_SCREEN = path.join(REPO_ROOT, 'src', 'components', 'EmuHubLoadingScreen.tsx');
const STANDALONE_PLAYERS = [
  'emulator-player.html',
  '3do-player.html',
  'cdi-player.html',
  'dreamcast-player.html',
  'pcecd-player.html',
  'pcfx-player.html',
  'quake-player.html',
  'segacd-player.html',
  'dolphin-player.html',
];

function readPngContract(filePath) {
  const bytes = fs.readFileSync(filePath);
  assert.deepEqual(
    bytes.subarray(0, 8),
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    `${filePath} must remain a PNG`,
  );
  assert.equal(bytes.subarray(12, 16).toString('ascii'), 'IHDR');

  return {
    bytes,
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colorType: bytes[25],
  };
}

test('the public EmuHub logo uses the owner-supplied transparent master', () => {
  const publicLogo = readPngContract(PUBLIC_LOGO);

  assert.equal(publicLogo.width, 1855);
  assert.equal(publicLogo.height, 848);
  assert.equal(publicLogo.colorType, 6, 'public logo must retain RGBA transparency');
});

test('the Fire TV logo matches the public transparent master', { skip: !ANDROID_LOGO }, () => {
  const publicLogo = readPngContract(PUBLIC_LOGO);
  const androidLogo = readPngContract(ANDROID_LOGO);
  assert.equal(androidLogo.colorType, 6, 'Android logo must retain RGBA transparency');
  assert.deepEqual(androidLogo.bytes, publicLogo.bytes);
});

test('shared links advertise the canonical EmuHub social preview', () => {
  const indexSource = fs.readFileSync(INDEX_HTML, 'utf8');
  const socialPreview = readPngContract(SOCIAL_PREVIEW);
  const canonicalPreview = 'https://emuhub.tv/emuhub-social-preview-20260831.png';

  assert.equal(socialPreview.width, 1200);
  assert.equal(socialPreview.height, 630);
  assert.equal(socialPreview.colorType, 2, 'social preview must have an opaque RGB background');
  assert.ok(indexSource.includes('<link rel="canonical" href="https://emuhub.tv/">'));
  assert.ok(indexSource.includes('<meta property="og:site_name" content="EmuHub">'));
  assert.ok(indexSource.includes('<meta property="og:url" content="https://emuhub.tv/">'));
  assert.ok(indexSource.includes(`<meta property="og:image" content="${canonicalPreview}">`));
  assert.ok(indexSource.includes(`<meta property="og:image:url" content="${canonicalPreview}">`));
  assert.ok(indexSource.includes(`<meta property="og:image:secure_url" content="${canonicalPreview}">`));
  assert.ok(indexSource.includes(`<meta name="twitter:image" content="${canonicalPreview}">`));
  assert.match(indexSource, /<meta property="og:image:type" content="image\/png">/);
  assert.match(indexSource, /<meta property="og:image:width" content="1200">/);
  assert.match(indexSource, /<meta property="og:image:height" content="630">/);
  assert.doesNotMatch(indexSource, /emuhub-logo\.png\?v=/);
  assert.doesNotMatch(indexSource, /og-image\.jpg/);
});

test('launch loaders keep the restored desktop logo scale without mobile overflow', () => {
  const reactLoader = fs.readFileSync(REACT_LOADING_SCREEN, 'utf8');
  assert.match(reactLoader, /max-w-\[30rem\]/, 'compact route loader must retain its 480px logo target');
  assert.match(reactLoader, /max-w-\[34rem\]/, 'full route loader must remain larger than compact mode');

  for (const player of STANDALONE_PLAYERS) {
    const source = fs.readFileSync(path.join(REPO_ROOT, 'public', player), 'utf8');
    assert.match(source, /box-sizing:\s*border-box;/, `${player} shell must include padding in its viewport-safe width`);
    assert.match(source, /width:\s*min\(92vw,\s*520px\);/, `${player} shell must retain the restored desktop width`);
    assert.match(source, /width:\s*min\(calc\(92vw\s*-\s*40px\),\s*480px\);/, `${player} logo must retain its viewport-safe 480px desktop target`);
    assert.doesNotMatch(source, /emuhub-status-logo[\s\S]{0,160}width:\s*min\(100%,\s*320px\);/, `${player} must not restore the undersized logo cap`);
  }
});
