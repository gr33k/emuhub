import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { WebSocket } from 'ws';
import { createNetplayGateway, netplayPreferences, webNetplayAllowed } from './gateway.mjs';

async function fixture(t, { enabled = true, catalog = false, bios = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'netplay-gateway-'));
  const assets = path.join(root, 'netplay/candidates/nes-test'); fs.mkdirSync(assets, { recursive: true });
  fs.writeFileSync(path.join(root, 'netplay.json'), JSON.stringify({ enabled, qualificationOnly: true,
    candidateId: 'nes-test', ...(catalog || bios ? { catalogId: 'test' } : {}), origins: ['https://emuhub.tv'] }));
  fs.writeFileSync(path.join(assets, 'core.data'), 'test');
  fs.writeFileSync(path.join(assets, 'manifest.json'), JSON.stringify({ id: 'nes-test', title: 'Contra',
    systemId: 'nes', sourceFile: 'Contra (USA).nes', gameId: 'Contra (USA)', compatibility: 'a'.repeat(64), files: { 'core.data': { bytes: 4 } } }));
  if (catalog || bios) {
    const other = path.join(root, 'netplay/candidates/arcade-test'); fs.mkdirSync(other, { recursive: true });
    const game = { id: 'arcade-test', title: 'Mortal Kombat II', systemId: 'arcade', gameId: 'mk2', sourceFile: 'mk2.zip', core: 'fbneo' };
    fs.writeFileSync(path.join(other, 'core.data'), 'arcade'); fs.writeFileSync(path.join(other, 'mk2.zip'), 'rom');
    fs.writeFileSync(path.join(other, 'manifest.json'), JSON.stringify({ ...game, compatibility: 'b'.repeat(64), gameFile: 'mk2.zip', runtimeId: 'nes-test',
      files: { 'core.data': { bytes: 6 }, 'mk2.zip': { bytes: 3 } } }));
    const games = [
      { id: 'nes-test', title: 'Contra', systemId: 'nes', gameId: 'Contra (USA)', sourceFile: 'Contra (USA).nes', core: 'fceumm' }, game];
    if (bios) {
      const coleco = path.join(root, 'netplay/candidates/coleco-test'); fs.mkdirSync(coleco);
      const rocky = { id: 'coleco-test', title: 'Rocky', systemId: 'colecovision', gameId: 'rocky',
        sourceFile: 'rocky.col', core: 'gearcoleco' };
      fs.writeFileSync(path.join(coleco, 'core.data'), 'core');
      fs.writeFileSync(path.join(coleco, 'rocky.col'), 'rom');
      fs.writeFileSync(path.join(coleco, 'colecovision.rom'), Buffer.alloc(8192, 0x42));
      fs.writeFileSync(path.join(coleco, 'manifest.json'), JSON.stringify({ ...rocky,
        compatibility: 'c'.repeat(64), gameFile: 'rocky.col', biosFile: 'colecovision.rom',
        files: { 'core.data': { bytes: 4 }, 'rocky.col': { bytes: 3 },
          'colecovision.rom': { sha256: 'd'.repeat(64), bytes: 8192 } } }));
      games.push(rocky);
    }
    fs.mkdirSync(path.join(root, 'netplay/catalogs'));
    fs.writeFileSync(path.join(root, 'netplay/catalogs/test.json'), JSON.stringify({ games }));
  }
  const policy = { blocked: false, allowed: true, password: false, ready: true, deniedGame: '' }; let checks = 0;
  const gateway = createNetplayGateway({ configDir: root, dataDir: root,
    allowWebNetplay: () => webNetplayAllowed({ netplay: policy }),
    accountsReady: () => policy.ready,
    listWebSystems: () => [
      { id: 'nes', name: 'NES', gameCount: 879 },
      { id: 'arcade', name: 'Arcade', gameCount: 702 },
      { id: 'n64', name: 'Nintendo 64', gameCount: 288 },
      { id: 'gamecube', name: 'GameCube', gameCount: 50 },
    ],
    resolveRequest: () => ({ secure: true, origin: 'https://emuhub.tv', ip: '192.0.2.1' }),
    isBlocked: () => policy.blocked, authorizeContent: (_auth, _system, game) => policy.allowed && game !== policy.deniedGame,
    authenticate: req => {
      checks++; assert.equal(req.accountAuth, undefined);
      const id = req.headers['x-test-user']; if (!id) return null;
      return { user: { id, username: id, status: 'active', role: id === 'host' ? 'admin' : 'user',
        mustChangePassword: policy.password }, device: { id: id + '-device', clientId: 'web' },
        payload: { exp: Date.now() / 1000 + 60 } };
    } });
  const app = express(); gateway.mount(app, express.json);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: 'Invalid request' }));
  const server = http.createServer(app); gateway.attach(server);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); fs.rmSync(root, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (route, { user = 'host', body, origin = 'https://emuhub.tv' } = {}) => {
    const response = await fetch(base + '/api/netplay' + route, {
      headers: { ...(user ? { 'x-test-user': user } : {}), origin, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }) });
    const text = await response.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: response.status, data };
  };
  return { base, request, policy, checks: () => checks };
}

test('disabled gateway does not authenticate or initialize rooms', async t => {
  const f = await fixture(t, { enabled: false });
  f.policy.webEnabled = true;
  assert.equal((await f.request('/status')).status, 404); assert.equal(f.checks(), 0);
});

test('legacy settings inherit the setup, partial writes keep the other preference', () => {
  assert.equal(webNetplayAllowed({}), true);
  assert.equal(webNetplayAllowed(null), false);
  assert.equal(webNetplayAllowed({ netplay: { webEnabled: 'yes' } }), false);
  const flags = netplayPreferences({ nativeEnabled: true, origins: ['invalid'] }, { webEnabled: false });
  assert.deepEqual(flags, { webEnabled: false, nativeEnabled: true });
  assert.deepEqual(netplayPreferences(undefined, flags), flags);
  assert.equal(webNetplayAllowed({ netplay: flags }), false);
});

test('switch stops new admissions without blocking renewal and exit, then reopens', async t => {
  const f = await fixture(t);
  const { data: room } = await f.request('/rooms', { body: {} });
  const path = '/rooms/' + room.id;
  f.policy.webEnabled = false;
  f.policy.nativeEnabled = true;
  const before = f.checks();
  assert.equal((await f.request('/status')).status, 404);
  assert.equal((await f.request('/rooms', { body: {} })).status, 404);
  assert.equal((await f.request(path + '/join', { user: 'guest', body: {} })).status, 404);
  assert.equal(f.checks(), before);
  assert.deepEqual(await f.request('/rooms'), { status: 200, data: { rooms: [] } });
  assert.equal((await f.request('/rooms', { user: null })).status, 401);
  assert.equal((await f.request(path)).status, 200);
  assert.equal((await f.request(path + '/participants/' + room.participantId + '/renew', { body: {} })).status, 200);
  assert.equal((await f.request(path + '/end', { body: {} })).status, 200);
  f.policy.webEnabled = true;
  assert.equal((await f.request('/status')).status, 200);
  assert.equal((await f.request('/rooms', { body: {} })).status, 201);
});

test('multi-game admission pins the selected build and applies per-game permissions to every path', async t => {
  const f = await fixture(t, { catalog: true });
  const status = (await f.request('/status')).data;
  assert.equal(status.games.length, 2);
  assert.equal(status.systems.find(system => system.id === 'n64').netplayGameCount, 0);
  assert.equal(status.systems.some(system => system.id === 'gamecube'), false);
  assert.equal((await f.request('/candidates/arcade-test')).data.core, 'fbneo');
  assert.equal((await f.request('/candidates/arcade-test/assets/core.data')).data, 'arcade');
  assert.equal((await f.request('/candidates/arcade-test/assets/mk2.zip')).data, 'rom');
  assert.equal((await f.request('/candidates/arcade-test/assets/manifest.json')).status, 404);
  assert.equal((await f.request('/rooms', { body: { candidateId: 'unknown' } })).status, 404);
  const created = await f.request('/rooms', { body: { candidateId: 'arcade-test' } });
  assert.equal(created.status, 201); assert.equal(created.data.title, 'Mortal Kombat II');
  assert.equal(created.data.candidateId, 'arcade-test');
  const id = created.data.id;
  f.policy.deniedGame = 'mk2';
  assert.equal((await f.request('/status')).data.games.length, 1);
  assert.deepEqual((await f.request('/rooms')).data.rooms, []);
  for (const route of ['/candidates/arcade-test', '/candidates/arcade-test/assets/core.data', `/rooms/${id}`]) assert.equal((await f.request(route)).status, 403);
  assert.equal((await f.request(`/rooms/${id}/join`, { user: 'guest', body: {} })).status, 403);
  f.policy.deniedGame = 'Contra (USA)';
  assert.equal((await f.request('/status')).data.games[0].gameId, 'mk2');
  assert.equal((await f.request(`/rooms/${id}`)).status, 200);
});

test('ColecoVision BIOS uses the same authenticated, game-scoped asset gate', async t => {
  const f = await fixture(t, { bios: true });
  const metadata = await f.request('/candidates/coleco-test');
  assert.equal(metadata.data.biosFile, 'colecovision.rom');
  const asset = await fetch(f.base + '/api/netplay/candidates/coleco-test/assets/colecovision.rom', {
    headers: { 'x-test-user': 'guest', origin: 'https://emuhub.tv' },
  });
  assert.equal(asset.status, 200);
  assert.equal((await asset.text()).length, 8192);
  assert.match(asset.headers.get('cache-control'), /private, no-store/);
  assert.equal((await f.request('/candidates/coleco-test/assets/colecovision.rom', { user: null })).status, 401);
  assert.equal((await f.request('/candidates/coleco-test/assets/manifest.json')).status, 404);
  f.policy.deniedGame = 'rocky';
  assert.equal((await f.request('/candidates/coleco-test/assets/colecovision.rom')).status, 403);
});

test('HTTP admission reuses active identity, content policy and exact mutation origin', async t => {
  const f = await fixture(t);
  assert.equal((await f.request('/status', { user: null })).status, 401);
  f.policy.password = true; assert.equal((await f.request('/status')).status, 401); f.policy.password = false;
  f.policy.blocked = true; assert.equal((await f.request('/status')).status, 403); f.policy.blocked = false;
  f.policy.allowed = false; assert.equal((await f.request('/status')).status, 403); f.policy.allowed = true;
  assert.equal((await f.request('/rooms', { body: {}, origin: 'https://evil.invalid' })).status, 403);
  assert.equal((await f.request('/rooms', { user: 'guest', body: {} })).status, 403);
  assert.equal((await f.request('/status')).status, 200);
});

test('private discovery, host-only approval and end-room preserve guest isolation', async t => {
  const f = await fixture(t);
  const created = await f.request('/rooms', { body: { visibility: 'private' } }); assert.equal(created.status, 201);
  const id = created.data.id;
  assert.deepEqual((await f.request('/rooms', { user: 'guest' })).data.rooms, []);
  const join = await f.request(`/rooms/${id}/join`, { user: 'guest', body: {} });
  assert.equal(join.data.approved, false);
  const decision = `/rooms/${id}/requests/${join.data.requestId}/decision`;
  assert.equal((await f.request(decision, { user: 'guest', body: { approve: true } })).status, 404);
  assert.equal((await f.request(decision, { body: { approve: true } })).status, 200);
  const member = await f.request(`/rooms/${id}/participation`, { user: 'guest' });
  assert.equal(member.data.approved, true); assert.ok(member.data.participantId);
  const view = await f.request(`/rooms/${id}`, { user: 'guest' });
  assert.equal(view.data.requests, undefined); assert.equal(view.data.members, undefined);
  assert.equal(JSON.stringify(view.data).includes('device'), false);
  assert.equal((await f.request(`/rooms/${id}/end`, { user: 'guest', body: {} })).status, 404);
  assert.equal((await f.request(`/rooms/${id}/end`, { body: {} })).status, 200);
  assert.equal((await f.request(`/rooms/${id}`)).status, 404);
});

test('assets are manifest-only and large room bodies are rejected', async t => {
  const f = await fixture(t);
  assert.equal((await f.request('/assets/core.data')).data, 'test');
  assert.equal((await f.request('/assets/manifest.json')).status, 404);
  assert.equal((await f.request('/assets/unknown')).status, 404);
  assert.equal((await f.request('/rooms', { body: { junk: 'x'.repeat(8192) } })).status, 413);
});

test('renewal helper is authenticated and unavailable when qualification is disabled', async t => {
  const f = await fixture(t);
  const response = await f.request('/session-renewal.mjs');
  assert.equal(response.status, 200);
  assert.match(response.data, /export async function renewWithRetry/);
  assert.equal((await f.request('/session-renewal.mjs', { user: null })).status, 401);
  const disabled = await fixture(t, { enabled: false });
  assert.equal((await disabled.request('/session-renewal.mjs')).status, 404);
});

test('dialog helper uses the same authenticated qualification boundary', async t => {
  const f = await fixture(t);
  const response = await f.request('/session-dialog.mjs');
  assert.equal(response.status, 200);
  assert.match(response.data, /export function confirmSessionAction/);
  assert.equal((await f.request('/session-dialog.mjs', { user: null })).status, 401);
  const disabled = await fixture(t, { enabled: false });
  assert.equal((await disabled.request('/session-dialog.mjs')).status, 404);
});

test('unbundled Docker client can load lobby helpers only inside the same admission boundary', async t => {
  const f = await fixture(t); const disabled = await fixture(t, { enabled: false });
  for (const [route, exported] of [
    ['/lobby-ui.mjs', 'mountNetplayLobby'], ['/menu-input.mjs', 'gatePlayerInput'],
    ['/avatar.mjs', 'playerAvatar'], ['/presentation.mjs', 'presentationPreferences'],
    ['/runtime-ui.mjs', 'attachRuntimeUI'], ['/join-flow.mjs', 'shouldAutoLaunch'],
    ['/toolbar.mjs', 'installNetplayToolbar'],
  ]) {
    const response = await f.request(route); assert.equal(response.status, 200);
    assert.ok(response.data.includes(`export function ${exported}`));
    assert.equal((await f.request(route, { user: null })).status, 401);
    assert.equal((await disabled.request(route)).status, 404);
  }
});

test('HTTP renewal requires the current participant, permission and mutation origin', async t => {
  const f = await fixture(t); const created = await f.request('/rooms', { body: {} });
  const route = `/rooms/${created.data.id}/participants/${created.data.participantId}/renew`;
  assert.deepEqual(await f.request(route, { body: {} }), { status: 200, data: { connections: 0 } });
  assert.equal((await f.request(route, { user: 'guest', body: {} })).status, 403);
  assert.equal((await f.request(route, { user: null, body: {} })).status, 401);
  assert.equal((await f.request(route, { origin: 'https://evil.invalid', body: {} })).status, 403);
  f.policy.password = true; assert.equal((await f.request(route, { body: {} })).status, 401);
  f.policy.password = false; f.policy.blocked = true;
  assert.equal((await f.request(route, { body: {} })).status, 403);
});

test('upgrade rejects unauthenticated or wrong-origin callers before opening relay', async t => {
  const f = await fixture(t); const created = await f.request('/rooms', { body: {} });
  for (const headers of [{ Origin: 'https://emuhub.tv' }, { Origin: 'https://evil.invalid', 'x-test-user': 'host' }]) {
    const status = await new Promise((resolve, reject) => {
      const ws = new WebSocket(f.base.replace('http:', 'ws:') + `/api/netplay/rooms/${created.data.id}/participants/${created.data.participantId}/relay`, 'binary', { headers });
      ws.on('open', () => { ws.close(); reject(new Error('Unexpected accepted upgrade')); });
      ws.on('unexpected-response', (_req, response) => { response.resume(); ws.terminate(); resolve(response.statusCode); });
      ws.on('error', () => {});
    });
    assert.equal(status, 403);
  }
});
