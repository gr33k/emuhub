'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { resolveDesktopNativeContent } = require('./desktop-native-session');
const { buildDesktopNativeWebDavListing } = require('./desktop-native-webdav');

test('file stream lists only the leased disc and escapes names', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-webdav-'));
  try {
    fs.mkdirSync(path.join(root, 'gamecube'));
    fs.writeFileSync(path.join(root, 'gamecube', 'A & B.rvz'), 'selected');
    fs.writeFileSync(path.join(root, 'gamecube', 'Neighbor.rvz'), 'not-selected');
    const content = resolveDesktopNativeContent(root, 'gamecube', 'A & B.rvz');
    const listing = buildDesktopNativeWebDavListing(content, '', '/stream/');
    assert.match(listing, /A &amp; B.rvz/);
    assert.match(listing, /A%20%26%20B.rvz/);
    assert.doesNotMatch(listing, /Neighbor/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('PS3 stream lists the game tree without exposing a sibling game', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-webdav-'));
  try {
    const game = path.join(root, 'ps3', 'GAMES', 'GAME-A');
    const executable = path.join(game, 'PS3_GAME', 'USRDIR', 'EBOOT.BIN');
    fs.mkdirSync(path.dirname(executable), { recursive: true });
    fs.writeFileSync(executable, 'selected');
    fs.mkdirSync(path.join(root, 'ps3', 'GAMES', 'GAME-B'));
    const content = resolveDesktopNativeContent(root, 'ps3', 'GAMES/GAME-A/PS3_GAME/USRDIR/EBOOT.BIN');
    const listing = buildDesktopNativeWebDavListing(content, '', '/stream/');
    assert.match(listing, /PS3_GAME/);
    assert.doesNotMatch(listing, /GAME-B/);
    assert.throws(
      () => buildDesktopNativeWebDavListing(content, '../../GAME-B', '/stream/'),
      (error) => error?.code === 'DESKTOP_NATIVE_CONTENT_PATH_INVALID',
    );
    assert.throws(
      () => buildDesktopNativeWebDavListing(content, '', '/stream/', 'infinity'),
      (error) => error?.code === 'DESKTOP_NATIVE_DEPTH_UNSUPPORTED',
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
