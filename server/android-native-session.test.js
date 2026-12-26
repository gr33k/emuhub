'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createAndroidNativeSessionService } = require('./ios-native-session');

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-android-native-test-'));
  const dataDir = path.join(root, 'data');
  const romsDir = path.join(root, 'roms');
  const romDirectory = path.join(romsDir, 'gb');
  fs.mkdirSync(romDirectory, { recursive: true });
  const content = Buffer.from('android-native-gameboy-fixture');
  fs.writeFileSync(path.join(romDirectory, 'Fixture.gb'), content);
  const coreMapPath = path.join(root, 'android-native-core-map.json');
  fs.writeFileSync(coreMapPath, JSON.stringify({
    schemaVersion: 1,
    systems: {
      gb: {
        name: 'Game Boy', coreId: 'gambatte', allowedCoreIds: ['gambatte'],
        launchCorePolicy: 'system-core', distribution: 'bundled',
      },
    },
  }));
  const createdSessions = [];
  const service = createAndroidNativeSessionService({
    dataDir,
    romsDir,
    coreMapPath,
    resolveGame: (systemId, gameKey) => systemId === 'gb' && gameKey === 'Fixture'
      ? { systemId, gameKey, title: 'Fixture', game: { source_file: 'Fixture.gb' }, defaults: {} }
      : null,
    resolveSystemFiles: () => [],
    onSessionCreated: (value) => createdSessions.push(value),
    logger: { error() {} },
  });
  const app = express();
  app.use((req, _res, next) => {
    if (req.get('X-Test-User')) req.accountAuth = { user: { id: req.get('X-Test-User') } };
    next();
  });
  service.registerRoutes(app);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseURL = `http://127.0.0.1:${server.address().port}`;
  const common = { 'X-Test-User': 'android-player', 'Content-Type': 'application/json' };
  try {
    const iosIdentity = await fetch(`${baseURL}/api/android-native/session`, {
      method: 'POST',
      headers: { ...common, 'X-EmuHub-Client': 'ios-native' },
      body: JSON.stringify({ systemId: 'gb', gameKey: 'Fixture' }),
    });
    assert.equal(iosIdentity.status, 403);
    assert.equal((await iosIdentity.json()).code, 'ANDROID_NATIVE_CLIENT_REQUIRED');

    const launch = await fetch(`${baseURL}/api/android-native/session`, {
      method: 'POST',
      headers: { ...common, 'X-EmuHub-Client': 'android-native' },
      body: JSON.stringify({ systemId: 'gb', gameKey: 'Fixture' }),
    });
    assert.equal(launch.status, 201);
    const descriptor = await launch.json();
    assert.equal(createdSessions.length, 1);
    assert.equal(createdSessions[0].userId, 'android-player');
    assert.equal(createdSessions[0].runtimeGame.gameKey, 'Fixture');
    assert.equal(createdSessions[0].session.id, descriptor.sessionId);
    assert.equal(descriptor.coreId, 'gambatte');
    assert.equal(descriptor.content.sha256, crypto.createHash('sha256').update(content).digest('hex'));
    assert.match(descriptor.content.url, /^\/api\/android-native\/session\//);
    assert.ok(fs.existsSync(path.join(dataDir, 'android-native', 'sessions', descriptor.sessionId, 'session.json')));
    assert.equal(fs.existsSync(path.join(dataDir, 'ios-native', 'sessions', descriptor.sessionId)), false);

    const download = await fetch(`${baseURL}${descriptor.content.url}`, { headers: { 'X-Test-User': 'android-player' } });
    assert.equal(download.status, 200);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), content);
    const save = Buffer.from('battery-ram');
    const upload = await fetch(`${baseURL}${descriptor.saveRAMUploadUrl}`, {
      method: 'PUT', headers: { 'X-Test-User': 'android-player', 'Content-Type': 'application/octet-stream' }, body: save,
    });
    assert.equal(upload.status, 204);
    const refreshedDescriptor = await fetch(`${baseURL}/api/android-native/session/${descriptor.sessionId}`, {
      headers: { 'X-Test-User': 'android-player' },
    });
    assert.equal(refreshedDescriptor.status, 200);
    assert.equal((await refreshedDescriptor.json()).saveRAMSource, 'android-native');
    const complete = await fetch(`${baseURL}${descriptor.completeUrl}`, {
      method: 'POST', headers: { 'X-Test-User': 'android-player' },
    });
    assert.equal(complete.status, 204);
    assert.equal(fs.existsSync(path.join(dataDir, 'android-native', 'sessions', descriptor.sessionId)), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
  process.stdout.write('Android native session contract passed.\n');
}

main().catch((error) => {
  process.stderr.write(`${error.stack || error}\n`);
  process.exitCode = 1;
});
