'use strict';

const assert = require('assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createIOSNativeSessionService } = require('./ios-native-session');

function digest(algorithm, buffer) {
  return crypto.createHash(algorithm).update(buffer).digest('hex');
}

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ios-hash-cache-'));
  try {
    const dataDir = path.join(root, 'data');
    const romsDir = path.join(root, 'roms');
    const ps2Dir = path.join(romsDir, 'ps2');
    const coreMapPath = path.join(root, 'ios-native-core-map.json');
    const contentPath = path.join(ps2Dir, 'Gran Turismo 3.iso');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(ps2Dir, { recursive: true });
    fs.writeFileSync(coreMapPath, JSON.stringify({
      schemaVersion: 1,
      systems: {
        ps2: {
          coreId: 'play',
          distribution: 'sideload-experimental',
        },
      },
    }));

    let content = Buffer.from('verified-ps2-disc');
    fs.writeFileSync(contentPath, content);
    let expectedMD5 = digest('md5', content);
    let streamOpenCount = 0;

    const makeService = (openContentReadStream) => createIOSNativeSessionService({
      dataDir,
      romsDir,
      coreMapPath,
      resolveGame: () => ({
        systemId: 'ps2',
        gameKey: 'Gran Turismo 3',
        title: 'Gran Turismo 3 A-Spec',
        game: { source_file: path.basename(contentPath) },
        defaults: {},
      }),
      inspectContent: () => ({ expectedMD5 }),
      openContentReadStream,
      logger: { info() {}, warn() {}, error() {} },
    });
    const request = {
      userId: 'test-user',
      systemId: 'ps2',
      gameKey: 'Gran Turismo 3',
      requestedCore: 'play',
      capabilities: {
        osVersion: '17.0',
        installedCoreIds: ['play'],
        distribution: 'sideload',
      },
      settings: {},
    };

    const firstService = makeService((filePath) => {
      streamOpenCount += 1;
      return fs.createReadStream(filePath);
    });
    const first = await firstService.createSession(request);
    assert.equal(first.content.sha256, digest('sha256', content));
    assert.equal(streamOpenCount, 1);
    const cachePath = path.join(dataDir, 'ios-native', 'content-hashes-v1.json');
    assert.equal(JSON.parse(fs.readFileSync(cachePath, 'utf8')).schemaVersion, 1);

    const restartedService = makeService(() => {
      throw new Error('restart-safe cache missed and reopened verified content');
    });
    const restarted = await restartedService.createSession(request);
    assert.equal(restarted.content.sha256, first.content.sha256);

    content = Buffer.from('changed-verified-ps2-disc');
    fs.writeFileSync(contentPath, content);
    expectedMD5 = digest('md5', content);
    streamOpenCount = 0;
    const changedService = makeService((filePath) => {
      streamOpenCount += 1;
      return fs.createReadStream(filePath);
    });
    const changed = await changedService.createSession(request);
    assert.equal(changed.content.sha256, digest('sha256', content));
    assert.notEqual(changed.content.sha256, first.content.sha256);
    assert.equal(streamOpenCount, 1);

    console.log('iOS native persistent content hash cache test passed');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
