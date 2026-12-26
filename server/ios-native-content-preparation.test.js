'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { createIOSNativeContentPreparer } = require('./ios-native-content-preparation');
const { createWebOsNativeSessionService } = require('./webos-native-session');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ios-native-disc-test-'));
const romsDir = path.join(root, 'roms');
const dataDir = path.join(root, 'data');
const systemDir = path.join(romsDir, '3do');
const normalizedDosArchive = path.join(dataDir, 'dos', 'normalized', 'Auto Game.zip');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options });
  if (result.status !== 0) {
    throw new Error(`${command} failed: ${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

async function main() {
  try {
    fs.mkdirSync(systemDir, { recursive: true });
    fs.writeFileSync(
      path.join(systemDir, 'Another World.cue'),
      'FILE "Another World.bin" BINARY\n  TRACK 01 MODE1/2352\n    INDEX 01 00:00:00\n',
    );
    fs.writeFileSync(path.join(systemDir, 'Another World.bin'), 'verified-disc-track');

    const service = createWebOsNativeSessionService({
      dataDir,
      romsDir,
      nativeCacheDir: path.join(root, 'native-cache'),
      nativeSourceDir: path.resolve(__dirname, 'webos-native'),
      resolveGame: () => null,
      resolveContentFile: (runtimeGame) => runtimeGame.systemId === 'dos'
        ? { sourcePath: normalizedDosArchive, sourceFile: 'Auto Game.dosz' }
        : null,
      logger: { error() {} },
      maxContentBytes: 1024 * 1024,
    });
    const prepare = createIOSNativeContentPreparer({
      preparedContentSystems: new Set(['3do', 'pcfx']),
      archiveLaunchExtensionsBySystem: {
        dos: ['.bat', '.com', '.exe'],
        supergrafx: ['.pce', '.sgx'],
      },
      maxContentBytes: 16 * 1024 * 1024 * 1024,
      prepareContent: (runtimeGame, mapping, maxContentBytes) => (
        service.prepareContent(runtimeGame, mapping, maxContentBytes)
      ),
    });
    const runtimeGame = {
      systemId: '3do',
      gameKey: 'Another World',
      game: { source_file: 'Another World.cue' },
      defaults: {},
    };
    const prepared = await prepare(
      runtimeGame,
      { coreId: 'opera' },
      { sourcePath: path.join(systemDir, 'Another World.cue') },
    );
    const members = run('tar', ['-tzf', prepared.path]).split(/\r?\n/);
    assert.ok(members.includes('content/Another World.cue'));
    assert.ok(members.includes('content/Another World.bin'));
    assert.equal(
      run('tar', ['-xOzf', prepared.path, 'content/.emuhub-launch']).trim(),
      'Another World.cue',
    );

    assert.equal(
      prepare(runtimeGame, { coreId: 'opera' }, { sourcePath: path.join(systemDir, 'disc.iso') }),
      null,
    );

    const pcfxDir = path.join(romsDir, 'pcfx');
    const pcfxArchiveRoot = path.join(root, 'pcfx-archive');
    fs.mkdirSync(pcfxDir, { recursive: true });
    fs.mkdirSync(pcfxArchiveRoot, { recursive: true });
    fs.writeFileSync(
      path.join(pcfxArchiveRoot, 'Aa! Megami Sama - Disc A.cue'),
      'FILE "AA! MEGAMI SAMA - DISC A.BIN" BINARY\n  TRACK 01 MODE1/2352\n',
    );
    fs.writeFileSync(
      path.join(pcfxArchiveRoot, 'Aa! Megami Sama - Disc A.bin'),
      'verified-pcfx-track',
    );
    const pcfxArchive = path.join(pcfxDir, 'Aa! Megami Sama - Disc A.zip');
    run('zip', [
      '-q',
      pcfxArchive,
      'Aa! Megami Sama - Disc A.cue',
      'Aa! Megami Sama - Disc A.bin',
    ], { cwd: pcfxArchiveRoot });
    const pcfxPrepared = await prepare(
      {
        systemId: 'pcfx',
        gameKey: 'Aa! Megami Sama - Disc A',
        game: { source_file: path.basename(pcfxArchive) },
        defaults: {},
      },
      { coreId: 'mednafen_pcfx' },
      { sourcePath: pcfxArchive },
    );
    assert.equal(
      run(
        'tar',
        ['-xOzf', pcfxPrepared.path, 'content/Aa! Megami Sama - Disc A.cue'],
      ).split(/\r?\n/)[0],
      'FILE "Aa! Megami Sama - Disc A.bin" BINARY',
    );

    const supergrafxDir = path.join(romsDir, 'supergrafx');
    const supergrafxArchiveRoot = path.join(root, 'supergrafx-archive');
    fs.mkdirSync(supergrafxDir, { recursive: true });
    fs.mkdirSync(supergrafxArchiveRoot, { recursive: true });
    fs.writeFileSync(path.join(supergrafxArchiveRoot, '1941.pce'), 'verified-pce-rom');
    const supergrafxArchive = path.join(supergrafxDir, '1941.zip');
    run('zip', ['-q', supergrafxArchive, '1941.pce'], { cwd: supergrafxArchiveRoot });
    const supergrafxPrepared = await prepare(
      {
        systemId: 'supergrafx',
        gameKey: '1941',
        game: { source_file: '1941.zip' },
        defaults: {},
      },
      { coreId: 'mednafen_pce' },
      { sourcePath: supergrafxArchive },
    );
    assert.equal(
      run('tar', ['-xOzf', supergrafxPrepared.path, 'content/.emuhub-launch']).trim(),
      '1941.pce',
    );
    assert.equal(
      run('tar', ['-xOzf', supergrafxPrepared.path, 'content/1941.pce']),
      'verified-pce-rom',
    );

    const dosArchiveRoot = path.join(root, 'dos-archive');
    fs.mkdirSync(path.dirname(normalizedDosArchive), { recursive: true });
    fs.mkdirSync(dosArchiveRoot, { recursive: true });
    fs.writeFileSync(path.join(dosArchiveRoot, 'DOSBOX.BAT'), '@ECHO OFF\r\nGAME.EXE\r\n');
    fs.writeFileSync(path.join(dosArchiveRoot, 'AUTOBOOT.DBP'), 'DOSBOX.BAT\r\n');
    fs.writeFileSync(path.join(dosArchiveRoot, 'GAME.EXE'), 'verified-dos-program');
    run('zip', [
      '-q',
      normalizedDosArchive,
      'DOSBOX.BAT',
      'AUTOBOOT.DBP',
      'GAME.EXE',
    ], { cwd: dosArchiveRoot });
    const dosPrepared = await prepare(
      {
        systemId: 'dos',
        gameKey: 'Auto Game',
        game: { source_file: 'Auto Game.zip' },
        defaults: {},
      },
      { coreId: 'dosbox_pure' },
      { sourcePath: normalizedDosArchive },
    );
    const dosMembers = run('tar', ['-tzf', dosPrepared.path]).split(/\r?\n/);
    assert.ok(dosMembers.includes('content/DOSBOX.BAT'));
    assert.ok(dosMembers.includes('content/AUTOBOOT.DBP'));
    assert.equal(
      run('tar', ['-xOzf', dosPrepared.path, 'content/.emuhub-launch']).trim(),
      'DOSBOX.BAT',
    );

    let observedMaxContentBytes = 0;
    const prepareLargeIOSContent = createIOSNativeContentPreparer({
      preparedContentSystems: new Set(['scummvm']),
      archiveLaunchExtensionsBySystem: {},
      maxContentBytes: 16 * 1024 * 1024 * 1024,
      prepareContent: (_game, _mapping, maxContentBytes) => {
        observedMaxContentBytes = maxContentBytes;
        return { path: '/tmp/prepared-scummvm-content.tar.gz' };
      },
    });
    prepareLargeIOSContent(
      { systemId: 'scummvm' },
      { coreId: 'scummvm' },
      { sourcePath: '/roms/scummvm/large-game.zip' },
    );
    assert.equal(observedMaxContentBytes, 16 * 1024 * 1024 * 1024);
    assert.ok(observedMaxContentBytes > 512 * 1024 * 1024);

    const observed = [];
    const prepareEngineContent = createIOSNativeContentPreparer({
      preparedContentSystems: new Set(),
      archiveLaunchExtensionsBySystem: {
        arduboy: ['.arduboy', '.hex'],
        amstradcpc: ['.dsk', '.sna', '.kcr', '.cpr', '.tap', '.cdt'],
        channelf: ['.bin', '.chf'],
        dos: ['.bat', '.com', '.exe'],
        doom: ['.wad'],
        fds: ['.fds'],
        wolf3d: ['.wl6', '.wl1', '.sod', '.sdm', '.n3d'],
      },
      directLaunchExtensionsBySystem: {
        quake: ['.pak'],
        quake2: ['.pak'],
      },
      maxContentBytes: 16 * 1024 * 1024 * 1024,
      prepareContent: (game, mapping) => {
        observed.push({ systemId: game.systemId, mapping });
        return { path: `/tmp/${game.systemId}.emuhub-content.tar.gz` };
      },
    });
    for (const [systemId, sourcePath] of [
      ['arduboy', '/roms/arduboy/game.zip'],
      ['amstradcpc', '/roms/amstradcpc/game.7z'],
      ['channelf', '/roms/channelf/game.zip'],
      ['dos', '/data/dos/normalized/game.zip'],
      ['doom', '/roms/doom/game.zip'],
      ['fds', '/roms/fds/game.zip'],
      ['wolf3d', '/roms/wolf3d/game.zip'],
      ['quake', '/roms/quake/id1/pak0.pak'],
      ['quake2', '/roms/quake2/baseq2/pak0.pak'],
    ]) {
      assert.ok(prepareEngineContent(
        { systemId },
        { coreId: `${systemId}-core` },
        { sourcePath },
      ));
    }
    assert.deepEqual(observed.map((entry) => entry.systemId), [
      'arduboy',
      'amstradcpc',
      'channelf',
      'dos',
      'doom',
      'fds',
      'wolf3d',
      'quake',
      'quake2',
    ]);
    assert.deepEqual(observed[3].mapping.archiveLaunchExtensions, ['.bat', '.com', '.exe']);
    assert.equal(
      prepareEngineContent(
        { systemId: 'nes' },
        { coreId: 'nestopia' },
        { sourcePath: '/roms/nes/game.zip' },
      ),
      null,
    );
    console.log('iOS native direct disc preparation tests passed');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
