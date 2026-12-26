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

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-native-direct-disc-test-'));
const romsDir = path.join(root, 'roms');
const systemDir = path.join(romsDir, '3do');

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`${command} failed: ${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

function runtimeGame(gameKey, sourceFile) {
  return {
    systemId: '3do',
    gameKey,
    game: { source_file: sourceFile },
    defaults: {},
  };
}

async function main() {
  try {
    fs.mkdirSync(systemDir, { recursive: true });
    fs.writeFileSync(
      path.join(systemDir, 'Game Disc.cue'),
      'FILE "Game Disc.bin" BINARY\n  TRACK 01 MODE1/2352\n    INDEX 01 00:00:00\n',
    );
    fs.writeFileSync(path.join(systemDir, 'Game Disc.bin'), 'synthetic-disc-track');
    fs.writeFileSync(path.join(romsDir, 'outside.bin'), 'must-not-be-readable');

    const service = createWebOsNativeSessionService({
      dataDir: path.join(root, 'data'),
      romsDir,
      nativeCacheDir: path.join(root, 'native-cache'),
      nativeSourceDir: path.resolve(__dirname, 'webos-native'),
      resolveGame: () => null,
      logger: { error() {} },
      maxContentBytes: 1024 * 1024,
    });

    const prepared = await service.prepareContent(
      runtimeGame('Game Disc', 'Game Disc.cue'),
      { core: 'opera' },
    );
    assert.ok(prepared.filename.endsWith(CONTENT_BUNDLE_SUFFIX));
    const members = run('tar', ['-tzf', prepared.path]).split(/\r?\n/);
    assert.ok(members.includes('content/Game Disc.cue'));
    assert.ok(members.includes('content/Game Disc.bin'));
    assert.equal(
      run('tar', ['-xOzf', prepared.path, 'content/.emuhub-launch']).trim(),
      'Game Disc.cue',
    );
    assert.match(
      run('tar', ['-xOzf', prepared.path, 'content/Game Disc.cue']),
      /FILE "Game Disc\.bin" BINARY/,
    );

    fs.writeFileSync(path.join(systemDir, 'Game Disc.bin'), 'changed-synthetic-disc-track');
    const changed = await service.prepareContent(
      runtimeGame('Game Disc', 'Game Disc.cue'),
      { core: 'opera' },
    );
    assert.notEqual(changed.path, prepared.path);

    fs.writeFileSync(path.join(systemDir, 'Missing.cue'), 'FILE "Missing.bin" BINARY\n');
    await assert.rejects(
      service.prepareContent(runtimeGame('Missing', 'Missing.cue'), { core: 'opera' }),
      (error) => error?.code === 'WEBOS_NATIVE_DISC_COMPANION_NOT_FOUND',
    );

    fs.writeFileSync(path.join(systemDir, 'Traversal.cue'), 'FILE "../outside.bin" BINARY\n');
    await assert.rejects(
      service.prepareContent(runtimeGame('Traversal', 'Traversal.cue'), { core: 'opera' }),
      (error) => error?.code === 'WEBOS_NATIVE_DISC_DESCRIPTOR_UNSAFE',
    );

    console.log('native direct disc preparation tests passed');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
