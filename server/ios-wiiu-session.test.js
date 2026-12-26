'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createIOSNativeSessionService, IOSNativeSessionError } = require('./ios-native-session');
const { inspectIOSWiiUWUA, isIOSWiiULeaseRequest } = require('./ios-wiiu-lease');

function testWUA() {
  const body = Buffer.alloc(80);
  const footer = Buffer.alloc(144);
  for (const [index, offset, size] of [[0, 0, 16], [1, 16, 40], [2, 56, 4], [3, 60, 16]]) {
    footer.writeBigUInt64BE(BigInt(offset), index * 16);
    footer.writeBigUInt64BE(BigInt(size), index * 16 + 8);
  }
  footer.writeBigUInt64BE(76n, 64);
  footer.writeBigUInt64BE(76n, 80);
  footer.writeBigUInt64BE(224n, 128);
  footer.writeUInt32BE(0x61bf3a01, 136);
  footer.writeUInt32BE(0x169f52d6, 140);
  return Buffer.concat([body, footer]);
}

test('iOS Wii U WUA session stays authenticated and opt-in', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ios-wiiu-session-'));
  const romsDir = path.join(root, 'roms');
  const dataDir = path.join(root, 'data');
  const wiiuDir = path.join(romsDir, 'wiiu');
  const coreMapPath = path.join(root, 'core-map.json');
  fs.mkdirSync(wiiuDir, { recursive: true });
  const gameBytes = testWUA();
  const gamePath = path.join(wiiuDir, 'Test.wua');
  fs.writeFileSync(gamePath, gameBytes);
  fs.writeFileSync(coreMapPath, JSON.stringify({ schemaVersion: 1, systems: {
    wiiu: { coreId: 'cemu', allowedCoreIds: ['cemu'], distribution: 'sideload-experimental', launchCorePolicy: 'system-core' },
  } }));

  let enabled = false;
  const app = express();
  app.use((req, _res, next) => {
    if (req.get('X-Test-User')) req.accountAuth = { user: { id: req.get('X-Test-User') } };
    next();
  });
  const service = createIOSNativeSessionService({
    dataDir,
    romsDir,
    coreMapPath,
    maxContentBytes: 1024,
    resolveGame: (systemId, gameKey) => systemId === 'wiiu' && gameKey === 'Test'
      ? { systemId, gameKey, title: 'Test', defaults: {}, game: { source_file: 'Test.wua' } }
      : null,
    validateRequest: ({ req, systemId }) => {
      if (systemId === 'wiiu' && !isIOSWiiULeaseRequest({
        systemId, header: req.get('X-EmuHub-iOS-WiiU-Lease'),
        distributionHeader: req.get('X-EmuHub-iOS-Distribution'),
        distribution: req.body?.capabilities?.distribution, enabled,
      })) throw new IOSNativeSessionError('Wii U native play is not enabled', 'IOS_NATIVE_CORE_UNAVAILABLE', 404);
    },
    inspectContent: ({ runtimeGame, source }) => runtimeGame.systemId === 'wiiu'
      ? inspectIOSWiiUWUA({ source, romsDir }) : null,
  });
  service.registerRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = {
    'Content-Type': 'application/json',
    'X-EmuHub-Client': 'ios-native',
    'X-EmuHub-iOS-WiiU-Lease': 'wua-v1',
    'X-EmuHub-iOS-Distribution': 'sideload',
    'X-Test-User': 'player-one',
  };
  const body = JSON.stringify({ systemId: 'wiiu', gameKey: 'Test', requestedCore: 'cemu', capabilities: {
    osVersion: '17.0', distribution: 'sideload', installedCoreIds: ['cemu'],
  } });
  const post = (extraHeaders = {}) => fetch(`${base}/api/ios-native/session`, {
    method: 'POST', headers: { ...headers, ...extraHeaders }, body,
  });

  try {
    assert.equal((await post({ 'X-Test-User': '' })).status, 401);
    assert.equal((await post()).status, 404);
    enabled = true;
    assert.equal((await post({ 'X-EmuHub-iOS-WiiU-Lease': '' })).status, 404);
    assert.equal((await post({ 'X-EmuHub-iOS-Distribution': 'app-store' })).status, 404);
    const response = await post();
    assert.equal(response.status, 201);
    const session = await response.json();
    assert.equal(session.systemId, 'wiiu');
    assert.equal(session.coreId, 'cemu');
    assert.equal(session.content.size, gameBytes.length);
    assert.equal(session.content.sha256, crypto.createHash('sha256').update(gameBytes).digest('hex'));
    assert.equal(session.content.format, 'single-file');

    const denied = await fetch(`${base}${session.content.url}`, { headers: { 'X-Test-User': 'player-two' } });
    assert.equal(denied.status, 404);
    const ranged = await fetch(`${base}${session.content.url}`, {
      headers: { 'X-Test-User': 'player-one', Range: 'bytes=0-15' },
    });
    assert.equal(ranged.status, 206);
    assert.deepEqual(Buffer.from(await ranged.arrayBuffer()), gameBytes.subarray(0, 16));

    fs.writeFileSync(gamePath, Buffer.alloc(gameBytes.length));
    const invalid = await post();
    assert.equal(invalid.status, 409);
    assert.equal((await invalid.json()).code, 'IOS_NATIVE_WIIU_WUA_INVALID');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
