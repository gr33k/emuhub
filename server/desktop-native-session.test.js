'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const test = require('node:test');
const {
  getDesktopNativeClientId,
  getDesktopNativeProvider,
  getPs3TitleId,
  isXboxXisoFile,
  resolveDesktopNativeContent,
  resolveDesktopNativeStreamPath,
} = require('./desktop-native-session');

function withLibrary(callback) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-desktop-native-'));
  try {
    fs.mkdirSync(path.join(root, 'psp'), { recursive: true });
    fs.writeFileSync(path.join(root, 'psp', 'Vice City Stories.cso'), 'native-psp-content');
    return callback(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('maps native desktop systems to dedicated providers', () => {
  assert.equal(getDesktopNativeProvider('3ds').provider, 'azahar');
  assert.equal(getDesktopNativeProvider('PSP').provider, 'ppsspp');
  assert.equal(getDesktopNativeProvider('ps2').provider, 'pcsx2');
  assert.equal(getDesktopNativeProvider('ps3').provider, 'rpcs3');
  assert.equal(getDesktopNativeProvider('gamecube').provider, 'dolphin');
  assert.equal(getDesktopNativeProvider('wii').provider, 'dolphin');
  assert.equal(getDesktopNativeProvider('wiiu').provider, 'cemu');
  assert.equal(getDesktopNativeProvider('switch').provider, 'ryujinx');
  assert.equal(getDesktopNativeProvider('vita').provider, 'vita3k');
  assert.equal(getDesktopNativeProvider('xbox').provider, 'xemu');
  assert.equal(getDesktopNativeProvider('xbox360').provider, 'xenia-canary');
  assert.equal(getDesktopNativeProvider('psx'), null);
});

test('Switch native content accepts only NSP and XCI files inside its root', () => withLibrary((root) => {
  const gameDir = path.join(root, 'switch', 'Homebrew Demo');
  fs.mkdirSync(gameDir, { recursive: true });
  fs.writeFileSync(path.join(gameDir, 'Demo.nsp'), 'nsp');
  fs.writeFileSync(path.join(gameDir, 'Demo.xci'), 'xci');
  fs.writeFileSync(path.join(gameDir, 'Parts.rar'), 'archive');
  assert.equal(resolveDesktopNativeContent(root, 'switch', 'Homebrew Demo/Demo.nsp').provider, 'ryujinx');
  assert.equal(resolveDesktopNativeContent(root, 'switch', 'Homebrew Demo/Demo.xci').provider, 'ryujinx');
  assert.throws(() => resolveDesktopNativeContent(root, 'switch', 'Homebrew Demo/Parts.rar'),
    (error) => error?.code === 'DESKTOP_NATIVE_FORMAT_UNSUPPORTED');
  assert.throws(() => resolveDesktopNativeContent(root, 'switch', '../xbox/other.iso'),
    (error) => error?.code === 'DESKTOP_NATIVE_CONTENT_PATH_INVALID');
}));

test('Xbox 360 native content accepts only ISOs inside its root', () => withLibrary((root) => {
  const dir = path.join(root, 'xbox360', 'Extracted Game');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'default.xex'), 'XEX2test');
  fs.writeFileSync(path.join(root, 'xbox360', 'Disc.iso'), 'disc-image');
  fs.writeFileSync(path.join(root, 'xbox360', 'Archive.7z'), 'compressed');
  assert.throws(() => resolveDesktopNativeContent(root, 'xbox360', 'Extracted Game/default.xex'),
    (error) => error?.code === 'DESKTOP_NATIVE_FORMAT_UNSUPPORTED');
  assert.equal(resolveDesktopNativeContent(root, 'xbox360', 'Disc.iso').provider, 'xenia-canary');
  assert.throws(() => resolveDesktopNativeContent(root, 'xbox360', 'Archive.7z'),
    (error) => error?.code === 'DESKTOP_NATIVE_FORMAT_UNSUPPORTED');
  assert.throws(() => resolveDesktopNativeContent(root, 'xbox360', '../xbox/other.iso'),
    (error) => error?.code === 'DESKTOP_NATIVE_CONTENT_PATH_INVALID');
}));

test('Azahar desktop content accepts CCI and decrypted source extensions within a scoped root', () => withLibrary((root) => {
  fs.mkdirSync(path.join(root, '3ds', 'output'), { recursive: true });
  fs.writeFileSync(path.join(root, '3ds', 'output', 'verified.cci'), 'decrypted-game');
  fs.writeFileSync(path.join(root, '3ds', 'output', 'verified.3ds'), 'decrypted-game');
  assert.equal(resolveDesktopNativeContent(root, '3ds', 'output/verified.cci').provider, 'azahar');
  assert.equal(resolveDesktopNativeContent(root, '3ds', 'output/verified.3ds').provider, 'azahar');
  assert.throws(() => resolveDesktopNativeContent(root, '3ds', '../roms/other.cci'),
    (error) => error?.code === 'DESKTOP_NATIVE_CONTENT_PATH_INVALID');
}));

test('identifies platform-specific desktop shells from their user agent', () => {
  assert.equal(getDesktopNativeClientId({ headers: { 'user-agent': 'EmuHubDesktopWindows/0.1' } }), 'desktop-windows');
  assert.equal(getDesktopNativeClientId({ headers: { 'user-agent': 'EmuHubDesktopMacOS/0.1' } }), 'desktop-macos');
  assert.equal(getDesktopNativeClientId({ headers: { 'user-agent': 'Mozilla/5.0' } }), '');
});

test('extracts a bounded PS3 title ID from native content paths', () => {
  assert.equal(getPs3TitleId('GAMES/BCES01741-[God of War Ascension EU]/PS3_GAME/USRDIR/EBOOT.BIN'), 'BCES01741');
  assert.equal(getPs3TitleId('PS3ISO/bces01741-game.iso'), 'BCES01741');
  assert.equal(getPs3TitleId('PS3ISO/game.iso'), '');
});

test('Xbox firmware requires an authenticated active desktop account', () => {
  const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  const sessionRoute = source.split("server.post('/api/desktop-native/session'")[1]
    ?.split("server.get('/api/desktop-native/session/:sessionId/content'")[0] || '';
  const firmwareRoute = source.split("server.get('/api/desktop-native/session/:sessionId/firmware/xbox/:filename'")[1]
    ?.split("server.all([")[0] || '';
  assert.match(sessionRoute, /\(systemId === 'xbox' \|\| systemId === 'xbox360' \|\| systemId === 'switch'\) && !auth/);
  assert.match(firmwareRoute, /clientId !== 'desktop-windows'/);
  assert.match(firmwareRoute, /!verified\.session\.userId \|\| !accountStoreReady/);
  assert.match(firmwareRoute, /account\.status !== 'active' \|\| account\.mustChangePassword/);
});

test('resolves only supported files inside the selected system root', () => withLibrary((root) => {
  const resolved = resolveDesktopNativeContent(root, 'psp', 'Vice City Stories.cso');
  assert.equal(resolved.provider, 'ppsspp');
  assert.equal(resolved.bytes, 18);
  assert.equal(resolved.filename, 'Vice City Stories.cso');
  assert.throws(
    () => resolveDesktopNativeContent(root, 'psp', '../outside.iso'),
    (error) => error?.code === 'DESKTOP_NATIVE_CONTENT_PATH_INVALID',
  );
  assert.throws(
    () => resolveDesktopNativeContent(root, 'psp', 'unsupported.zip'),
    (error) => error?.code === 'DESKTOP_NATIVE_FORMAT_UNSUPPORTED',
  );
}));

test('Wii U title folders and Vita packages stay inside their native roots', () => withLibrary((root) => {
  const wiiuRoot = path.join(root, 'wiiu', 'Monkey Pirates (USA)');
  fs.mkdirSync(wiiuRoot, { recursive: true });
  fs.writeFileSync(path.join(wiiuRoot, 'Monkey Pirates (USA).wua'), 'wiiu-game');
  fs.mkdirSync(path.join(root, 'vita'));
  fs.writeFileSync(path.join(root, 'vita', 'eboot.bin'), 'vita-game');
  execFileSync('zip', ['-q', 'Terraria_EU.VPK', 'eboot.bin'], { cwd: path.join(root, 'vita') });
  assert.equal(resolveDesktopNativeContent(root, 'wiiu', 'Monkey Pirates (USA)/Monkey Pirates (USA).wua').provider, 'cemu');
  assert.equal(resolveDesktopNativeContent(root, 'vita', 'Terraria_EU.VPK').provider, 'vita3k');
  assert.throws(() => resolveDesktopNativeContent(root, 'wiiu', '../vita/Terraria_EU.VPK'),
    (error) => error?.code === 'DESKTOP_NATIVE_CONTENT_PATH_INVALID');
  assert.throws(() => resolveDesktopNativeContent(root, 'vita', 'tools/utility.zip'),
    (error) => error?.code === 'DESKTOP_NATIVE_FORMAT_UNSUPPORTED');
}));

test('rejects Vitamin Vita archives before creating a game session or transferring content', () => withLibrary((root) => {
  const vitaRoot = path.join(root, 'vita');
  fs.mkdirSync(path.join(vitaRoot, 'sce_module'), { recursive: true });
  fs.writeFileSync(path.join(vitaRoot, 'sce_module', 'steroid.suprx'), 'vitamin marker');
  execFileSync('zip', ['-q', 'Vitamin.VPK', 'sce_module/steroid.suprx'], { cwd: vitaRoot });
  assert.throws(() => resolveDesktopNativeContent(root, 'vita', 'Vitamin.VPK'),
    (error) => error?.code === 'DESKTOP_NATIVE_VITA_VITAMIN_UNSUPPORTED' && error?.statusCode === 409);
  assert.equal(resolveDesktopNativeContent(root, 'psp', 'Vice City Stories.cso').provider, 'ppsspp');
}));

test('accepts only original Xbox XISO images', () => withLibrary((root) => {
  fs.mkdirSync(path.join(root, 'xbox'));
  const image = Buffer.alloc(0x10000 + 20);
  image.write('MICROSOFT*XBOX*MEDIA', 0x10000, 'ascii');
  fs.writeFileSync(path.join(root, 'xbox', 'game.iso'), image);
  assert.equal(isXboxXisoFile(path.join(root, 'xbox', 'game.iso')), true);
  assert.equal(resolveDesktopNativeContent(root, 'xbox', 'game.iso').provider, 'xemu');
  image.fill(0, 0x10000);
  fs.writeFileSync(path.join(root, 'xbox', 'archive.iso'), image);
  assert.equal(isXboxXisoFile(path.join(root, 'xbox', 'archive.iso')), false);
  assert.throws(
    () => resolveDesktopNativeContent(root, 'xbox', 'archive.iso'),
    (error) => error?.code === 'DESKTOP_NATIVE_XBOX_DISC_INVALID' && error?.statusCode === 409,
  );
}));

test('rejects a PS2 archive ISO that has no bootable SYSTEM.CNF', () => withLibrary((root) => {
  const image = Buffer.alloc(24 * 2048);
  const primary = image.subarray(16 * 2048, 17 * 2048);
  primary[0] = 1;
  primary.write('CD001', 1, 'ascii');
  primary[156] = 34;
  primary.writeUInt32LE(20, 158);
  primary.writeUInt32LE(2048, 166);
  primary[181] = 0x02;
  primary[188] = 1;
  fs.mkdirSync(path.join(root, 'ps2'));
  fs.writeFileSync(path.join(root, 'ps2', 'archive.iso'), image);
  assert.throws(
    () => resolveDesktopNativeContent(root, 'ps2', 'archive.iso'),
    (error) => error?.code === 'DESKTOP_NATIVE_PS2_DISC_INVALID'
      && error?.statusCode === 409,
  );
}));

test('scopes native PS3 streaming to the selected game directory', () => withLibrary((root) => {
  const gameRoot = path.join(root, 'ps3', 'GAMES', 'BCUS98123-[Test]');
  const executable = path.join(gameRoot, 'PS3_GAME', 'USRDIR', 'EBOOT.BIN');
  fs.mkdirSync(path.dirname(executable), { recursive: true });
  fs.writeFileSync(executable, 'ps3-game-data');
  fs.writeFileSync(path.join(root, 'ps3', 'secret.txt'), 'not-this-game');
  const content = resolveDesktopNativeContent(
    root,
    'ps3',
    'GAMES/BCUS98123-[Test]/PS3_GAME/USRDIR/EBOOT.BIN',
  );
  assert.equal(content.contentType, 'directory');
  assert.equal(content.provider, 'rpcs3');
  assert.equal(content.titleId, 'BCUS98123');
  assert.equal(resolveDesktopNativeStreamPath(content, content.entrypoint), fs.realpathSync(executable));
  assert.throws(
    () => resolveDesktopNativeStreamPath(content, '../secret.txt'),
    (error) => error?.code === 'DESKTOP_NATIVE_CONTENT_PATH_INVALID',
  );
  assert.throws(
    () => resolveDesktopNativeContent(root, 'ps3', 'GAMES/BCUS98123-[Test]/other.bin'),
    (error) => error?.code === 'DESKTOP_NATIVE_FORMAT_UNSUPPORTED' || error?.code === 'DESKTOP_NATIVE_CONTENT_MISSING',
  );
}));

test('scopes file streaming to one disc rather than its neighboring files', () => withLibrary((root) => {
  fs.mkdirSync(path.join(root, 'gamecube'));
  fs.writeFileSync(path.join(root, 'gamecube', 'A.rvz'), 'disc-a');
  fs.writeFileSync(path.join(root, 'gamecube', 'B.rvz'), 'disc-b');
  const content = resolveDesktopNativeContent(root, 'gamecube', 'A.rvz');
  assert.equal(resolveDesktopNativeStreamPath(content, 'A.rvz'), content.path);
  assert.throws(
    () => resolveDesktopNativeStreamPath(content, 'B.rvz'),
    (error) => error?.code === 'DESKTOP_NATIVE_CONTENT_PATH_INVALID',
  );
}));

test('represents a PS3 ISO as a single streamed file, not a directory', () => withLibrary((root) => {
  fs.mkdirSync(path.join(root, 'ps3', 'PS3ISO'), { recursive: true });
  fs.writeFileSync(path.join(root, 'ps3', 'PS3ISO', 'Sample.iso'), 'disc');
  const content = resolveDesktopNativeContent(root, 'ps3', 'PS3ISO/Sample.iso');
  assert.equal(content.contentType, 'file');
  assert.equal(content.entrypoint, undefined);
  assert.equal(content.filename, 'Sample.iso');
}));
