'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const {
  CONTENT_BUNDLE_SUFFIX,
  createWebOsNativeSessionService,
} = require('./webos-native-session');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-native-archive-test-'));
const romsDir = path.join(root, 'roms');
const ndsDir = path.join(romsDir, 'nds');
const archivePath = path.join(ndsDir, 'Blood Stone.zip');
const sourcePath = path.join(root, 'Blood Stone.nds');

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`${command} failed: ${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

async function main() {
  try {
    fs.mkdirSync(ndsDir, { recursive: true });
    fs.writeFileSync(sourcePath, 'synthetic-nds-content');
    run('7z', ['a', '-bd', '-bso0', archivePath, sourcePath]);

    const service = createWebOsNativeSessionService({
      dataDir: path.join(root, 'data'),
      romsDir,
      nativeCacheDir: path.join(root, 'native-cache'),
      nativeSourceDir: path.resolve(__dirname, 'webos-native'),
      resolveGame: () => null,
      logger: { error() {} },
      maxContentBytes: 1024 * 1024,
    });
    const runtimeGame = {
      systemId: 'nds',
      gameKey: 'Blood Stone',
      game: { source_file: 'Blood Stone.zip' },
      defaults: {},
    };

    const prepared = await service.prepareContent(runtimeGame, {
      core: 'melonds',
    });
    assert.ok(prepared.filename.endsWith(CONTENT_BUNDLE_SUFFIX));
    assert.equal(
      run('tar', ['-xOzf', prepared.path, 'content/.emuhub-launch']).trim(),
      'Blood Stone.nds',
    );

    const archiveFixtures = [
      {
        systemId: 'arduboy',
        gameKey: 'Dungeons',
        archiveName: 'Dungeons.zip',
        memberName: 'Dungeons.hex',
        mapping: { core: 'ardens' },
      },
      {
        systemId: 'x1',
        gameKey: 'Rowdy Ball',
        archiveName: 'Rowdy Ball.7z',
        memberName: 'Rowdy Ball.tap',
        mapping: { core: 'x1' },
      },
      {
        systemId: 'wolf3d',
        gameKey: 'Wolfenstein 3D',
        archiveName: 'WOLF3D.zip',
        memberName: 'VSWAP.WL6',
        extraMembers: ['AUDIOHED.WL6', 'AUDIOT.WL6', 'GAMEMAPS.WL6', 'VGAGRAPH.WL6'],
        game: { wolf3d_launch_entry: 'VSWAP.WL6' },
        mapping: { core: 'ecwolf' },
      },
    ];
    for (const fixture of archiveFixtures) {
      const fixtureDir = path.join(romsDir, fixture.systemId);
      const fixtureSourceRoot = path.join(root, `source-${fixture.systemId}`);
      fs.mkdirSync(fixtureDir, { recursive: true });
      fs.mkdirSync(fixtureSourceRoot, { recursive: true });
      const memberNames = [fixture.memberName, ...(fixture.extraMembers || [])];
      for (const memberName of memberNames) {
        fs.writeFileSync(path.join(fixtureSourceRoot, memberName), `synthetic-${memberName}`);
      }
      const fixtureArchive = path.join(fixtureDir, fixture.archiveName);
      run('7z', [
        'a', '-bd', '-bso0', fixtureArchive,
        ...memberNames.map((memberName) => path.join(fixtureSourceRoot, memberName)),
      ]);
      const fixturePrepared = await service.prepareContent({
        systemId: fixture.systemId,
        gameKey: fixture.gameKey,
        game: { source_file: fixture.archiveName, ...(fixture.game || {}) },
        defaults: {},
      }, fixture.mapping);
      assert.ok(fixturePrepared.filename.endsWith(CONTENT_BUNDLE_SUFFIX));
      assert.equal(
        run('tar', ['-xOzf', fixturePrepared.path, 'content/.emuhub-launch']).trim(),
        fixture.memberName,
      );
      for (const memberName of memberNames) {
        assert.ok(
          run('tar', ['-tzf', fixturePrepared.path]).split(/\r?\n/).includes(`content/${memberName}`),
        );
      }
    }

    console.log('native system archive preparation tests passed');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
