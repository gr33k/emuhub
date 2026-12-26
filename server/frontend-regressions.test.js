'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.resolve(__dirname, '..');
const videoPlayerSource = fs.readFileSync(path.join(repoRoot, 'src/components/VideoPlayer.tsx'), 'utf8');
const gameWheelSource = fs.readFileSync(path.join(repoRoot, 'src/pages/GameWheel.tsx'), 'utf8');
const serverSource = fs.readFileSync(path.join(repoRoot, 'server/server.js'), 'utf8');
const playerSource = fs.readFileSync(path.join(repoRoot, 'public/emulator-player.html'), 'utf8');

test('initial portal video retries muted when sound-on autoplay is denied', () => {
  assert.match(
    videoPlayerSource,
    /video\.play\(\)\.catch\(\(\) => \{[\s\S]*if \(playbackMuted \|\| video !== videoRef\.current\) return;[\s\S]*video\.muted = true;[\s\S]*video\.play\(\)/,
  );
  assert.doesNotMatch(videoPlayerSource, /if \(!constrainedTvClient \|\| playbackMuted/);
});

test('disc badges inspect the unmodified source filename before its suffix is stripped', () => {
  assert.match(
    gameWheelSource,
    /getDiscBadge\(game\.title\)[\s\S]*getDiscBadge\(key\)[\s\S]*getDiscBadge\(game\.source_file\)[\s\S]*getDiscBadge\(stemFromSourceFile\(game\.source_file\)\)/,
  );
});

test('arcade multizip runtime repair covers source and minified EmulatorJS', () => {
  assert.match(serverSource, /function patchEmulatorJsArcadeMultiZipSource\(content\)/);
  assert.match(serverSource, /function patchEmulatorJsArcadeMultiZipMinified\(content\)/);
  assert.match(serverSource, /__emuhubArcadeArchiveCore/);
  assert.match(serverSource, /__emuhubArcadeMultiZip/);
  assert.match(serverSource, /__emuhubArcadeChd/);
  assert.match(
    serverSource,
    /mame2000[\s\S]*?fbalpha2012[\s\S]*?fbalpha2012_neogeo[\s\S]*?fbalpha2012_cps1[\s\S]*?fbalpha2012_cps2/,
  );
  assert.match(serverSource, /arcadeMultiZipPatch = patchEmulatorJsArcadeMultiZipMinified\(content\)/);
  assert.match(serverSource, /arcadeMultiZipSourcePatch = patchEmulatorJsArcadeMultiZipSource\(sourceContent\)/);
});

test('Neo Geo legacy core receives its isolated BIOS archive without changing shared MAME BIOS', () => {
  assert.match(serverSource, /function patchEmulatorJsRawBiosArchiveSource\(content\)/);
  assert.match(serverSource, /function patchEmulatorJsRawBiosArchiveMinified\(content\)/);
  assert.match(serverSource, /__emuhubRawBiosName/);
  assert.match(playerSource, /fbalpha2012_neogeo[\s\S]*?fbalpha2012_neogeo\/neogeo\.zip/);
  assert.match(playerSource, /window\.EJS_dontExtractBIOS = true/);
});
