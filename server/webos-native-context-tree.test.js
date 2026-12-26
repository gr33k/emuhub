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

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-native-context-tree-test-'));
const romsDir = path.join(root, 'roms');

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`${command} failed: ${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

function runtimeGame(systemId, gameKey, sourceFile) {
  return {
    systemId,
    gameKey,
    game: { source_file: sourceFile },
    defaults: {},
  };
}

async function main() {
  try {
    const quakeRoot = path.join(romsDir, 'quake');
    fs.mkdirSync(path.join(quakeRoot, 'id1', 'music'), { recursive: true });
    fs.writeFileSync(path.join(quakeRoot, 'id1', 'PAK0.PAK'), 'quake-pak0');
    fs.writeFileSync(path.join(quakeRoot, 'id1', 'PAK1.PAK'), 'quake-pak1');
    fs.writeFileSync(path.join(quakeRoot, 'id1', 'music', 'track02.ogg'), 'quake-music');

    const quake2Root = path.join(romsDir, 'quake2');
    fs.mkdirSync(path.join(quake2Root, 'baseq2', 'music'), { recursive: true });
    fs.mkdirSync(path.join(quake2Root, 'xatrix'), { recursive: true });
    fs.writeFileSync(path.join(quake2Root, 'baseq2', 'pak0.pak'), 'quake2-base');
    fs.writeFileSync(path.join(quake2Root, 'baseq2', 'music', '02.ogg'), 'quake2-music');
    fs.writeFileSync(path.join(quake2Root, 'xatrix', 'pak0.pak'), 'quake2-xatrix');
    fs.writeFileSync(path.join(quake2Root, 'xatrix', 'intro.cin'), 'excluded-video');

    const service = createWebOsNativeSessionService({
      dataDir: path.join(root, 'data'),
      romsDir,
      nativeCacheDir: path.join(root, 'native-cache'),
      nativeSourceDir: path.resolve(__dirname, 'webos-native'),
      resolveGame: () => null,
      logger: { error() {} },
      maxContentBytes: 1024 * 1024,
    });

    const quake = await service.prepareContent(
      runtimeGame('quake', 'Quake', 'id1/PAK0.PAK'),
      { core: 'tyrquake' },
    );
    assert.ok(quake.filename.endsWith(CONTENT_BUNDLE_SUFFIX));
    const quakeMembers = run('tar', ['-tzf', quake.path]).split(/\r?\n/);
    assert.ok(quakeMembers.includes('content/id1/PAK0.PAK'));
    assert.ok(quakeMembers.includes('content/id1/PAK1.PAK'));
    assert.ok(quakeMembers.includes('content/id1/music/track02.ogg'));
    assert.equal(
      run('tar', ['-xOzf', quake.path, 'content/.emuhub-launch']).trim(),
      'id1/PAK0.PAK',
    );

    const quake2 = await service.prepareContent(
      runtimeGame('quake2', 'The Reckoning', 'xatrix/pak0.pak'),
      { core: 'vitaquake2-xatrix' },
    );
    const quake2Members = run('tar', ['-tzf', quake2.path]).split(/\r?\n/);
    assert.ok(quake2Members.includes('content/baseq2/pak0.pak'));
    assert.ok(quake2Members.includes('content/xatrix/pak0.pak'));
    assert.ok(quake2Members.includes('content/xatrix/music/02.ogg'));
    assert.ok(!quake2Members.includes('content/xatrix/intro.cin'));
    assert.equal(
      run('tar', ['-xOzf', quake2.path, 'content/.emuhub-launch']).trim(),
      'xatrix/pak0.pak',
    );

    fs.writeFileSync(path.join(quake2Root, 'baseq2', 'pak0.pak'), 'changed-quake2-base');
    const changedQuake2 = await service.prepareContent(
      runtimeGame('quake2', 'The Reckoning', 'xatrix/pak0.pak'),
      { core: 'vitaquake2-xatrix' },
    );
    assert.notEqual(changedQuake2.path, quake2.path);

    console.log('native context-tree preparation tests passed');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
