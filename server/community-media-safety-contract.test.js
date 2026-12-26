'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.resolve(__dirname, '..');
const browserSource = fs.readFileSync(path.join(repoRoot, 'src/components/HyperspinBrowser.tsx'), 'utf8');
const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

test('Community Media credentials remain server-only', () => {
  assert.match(serverSource, /async function getHyperspinSession\(\)/);
  assert.match(serverSource, /settings\.hyperspin\?\.user/);
  assert.match(serverSource, /settings\.hyperspin\?\.pass/);
  assert.doesNotMatch(serverSource, /getHyperspinSession\(req\./);
  assert.doesNotMatch(serverSource, /credUser/);
  assert.doesNotMatch(browserSource, /getHsCredentials/);
  assert.doesNotMatch(browserSource, /hsUser|hsPass/);
  assert.doesNotMatch(browserSource, /localStorage\.getItem\('emuhub_settings'\)/);
});

test('Community Media fails closed to browser-compatible media and inspected ZIPs', () => {
  assert.match(serverSource, /HS_ALLOWED_ARCHIVE_EXTS = new Set\(\['\.zip'\]\)/);
  assert.match(serverSource, /HS_ALLOWED_IMAGE_EXTS = new Set\(\['\.png', '\.jpg', '\.jpeg', '\.webp'\]\)/);
  assert.match(serverSource, /HS_ALLOWED_VIDEO_EXTS = new Set\(\['\.mp4'\]\)/);
  assert.match(serverSource, /const visibleFileLinks = supportedFileLinks;/);
  assert.match(serverSource, /hasValidHyperspinMediaSignature/);
  assert.match(browserSource, /if \(ext === '\.zip'\) return 'archive'/);
  assert.match(browserSource, /No compatible PNG, JPG, WebP, MP4, or inspected ZIP package/);
  assert.doesNotMatch(browserSource, /supportedFiles\.length > 0 \? supportedFiles/);
});

test('downloads, extraction, retries, and cleanup are bounded', () => {
  assert.match(serverSource, /HS_MAX_DOWNLOAD_BYTES = 256 \* 1024 \* 1024/);
  assert.match(serverSource, /HS_MAX_EXPANDED_BYTES = 512 \* 1024 \* 1024/);
  assert.match(serverSource, /HS_MAX_ARCHIVE_ENTRIES = 2500/);
  assert.match(serverSource, /HS_MAX_COMPRESSION_RATIO = 120/);
  assert.match(serverSource, /ZIP package contains an unsafe path/);
  assert.match(serverSource, /createHyperspinDownloadLimiter/);
  assert.match(serverSource, /api\/admin\/themes\/import\/cleanup/);
  assert.match(browserSource, /attempts < 2/);
  assert.match(browserSource, /stagedDownloadSourcesRef/);
  assert.match(browserSource, /api\/admin\/themes\/import\/cleanup/);
});
