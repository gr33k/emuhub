import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createGatewayAdmission } from './gateway-admission.mjs';

const fingerprint = 'a'.repeat(64);
const req = { method: 'GET', headers: { origin: 'https://emuhub.tv' } };
function fixture(overrides = {}) {
  const auth = { user: { id: 'user1', status: 'active', mustChangePassword: false },
    device: { id: 'device1', clientId: 'web' }, payload: { exp: 1000 } };
  const room = { id: 'room1', state: 'active', expiresAt: 1000000,
    systemId: 'nes', gameId: 'contra', compatibility: fingerprint, capacity: 2,
    build: { lane: 'stable', qualified: true },
    host: { userId: 'user1', deviceId: 'device1', kind: 'player', port: 0, compatibility: fingerprint },
    members: [{ userId: 'user2', deviceId: 'device2', kind: 'player', port: 1,
      approved: true, compatibility: fingerprint }] };
  const gate = createGatewayAdmission({ enabled: () => true, origins: ['https://emuhub.tv'],
    resolveRequest: () => ({ secure: true, origin: req.headers.origin, ip: '192.0.2.1' }),
    authenticate: (request) => { assert.equal(request.accountAuth, undefined); return auth; },
    accountsReady: () => true, isBlocked: () => false, authorizeContent: () => true,
    getRoom: () => room, now: () => 1000, ...overrides });
  return { gate, auth, room };
}
class Socket extends EventEmitter {
  readyState = 1;
  close(code) { this.code = code; this.readyState = 3; this.emit('close'); }
}

test('disabled gateway never authenticates and creates no connection', async () => {
  let called = false;
  const gate = createGatewayAdmission({ authenticate: () => { called = true; } });
  await assert.rejects(gate.authorize(req, 'room1'));
  assert.equal(called, false); assert.equal(gate.connectionCount, 0);
});

test('requires exact trusted HTTPS origin, current registered web identity and content permission', async () => {
  for (const overrides of [
    { accountsReady: () => false }, { isBlocked: () => true }, { isBlocked: () => undefined },
    { resolveRequest: () => ({ secure: false, origin: req.headers.origin, ip: '192.0.2.1' }) },
    { resolveRequest: () => ({ secure: true, origin: 'https://other.invalid', ip: '192.0.2.1' }) },
    { authenticate: () => null }, { authorizeContent: () => false },
  ]) await assert.rejects(fixture(overrides).gate.authorize(req, 'room1'));
  for (const patch of [{ method: 'POST' }, { headers: {} },
    { headers: { origin: 'https://emuhub.tv.attacker.invalid' } }]) {
    await assert.rejects(fixture().gate.authorize({ ...req, ...patch }, 'room1'));
  }
  for (const mutate of [a => { a.user.mustChangePassword = true; },
    a => { a.user.status = 'disabled'; }, a => { a.user.id = 'owner'; },
    a => { a.device.revokedAt = 'revoked'; }, a => { a.device.clientId = 'ios'; },
    a => { a.payload.exp = 0; }, a => { delete a.payload.exp; }]) {
    const { gate, auth } = fixture(); mutate(auth);
    await assert.rejects(gate.authorize(req, 'room1'));
  }
});

test('role is derived from approved account/device membership, not query or cached identity', async () => {
  const { gate, auth, room } = fixture();
  assert.equal((await gate.authorize({ ...req, accountAuth: { forged: true } }, 'room1')).role, 'host');
  auth.user.id = 'user2'; auth.device.id = 'device2';
  assert.equal((await gate.authorize({ ...req, url: '/relay?role=host' }, 'room1')).role, 'guest');
  room.members[0].approved = false;
  await assert.rejects(gate.authorize(req, 'room1'));
  room.members[0].approved = true; auth.device.id = 'another-device';
  await assert.rejects(gate.authorize(req, 'room1'));
});

test('rejects stale/unqualified rooms, mismatches, spectators and invalid ports', async () => {
  for (const mutate of [r => { r.state = 'ended'; }, r => { r.expiresAt = 0; },
    r => { delete r.expiresAt; }, r => { r.build.qualified = false; },
    r => { r.build.lane = 'nightly'; }, r => { r.host.compatibility = 'b'.repeat(64); },
    r => { r.host.kind = 'spectator'; }, r => { r.host.port = 2; },
    r => { r.capacity = 99; }, r => { r.compatibility = 'bad'; }]) {
    const { gate, room } = fixture(); mutate(room);
    await assert.rejects(gate.authorize(req, 'room1'));
  }
});

test('revocation ends an attached socket and does not expose IP to relay', async () => {
  const { gate, auth } = fixture(); const ws = new Socket(); let payload;
  await gate.admitSocket(ws, req, 'room1', (_ws, value) => { payload = value; });
  assert.deepEqual(payload, { roomId: 'room1', role: 'host' });
  assert.equal(gate.connectionCount, 1);
  auth.user.status = 'disabled'; await gate.revalidate();
  assert.equal(ws.code, 1008); assert.equal(gate.connectionCount, 0);
  gate.close();
});

test('blocks and changed compatibility end existing connections', async () => {
  let blocked = false;
  const { gate } = fixture({ isBlocked: () => blocked }); const ws = new Socket();
  await gate.admitSocket(ws, req, 'room1', () => {});
  blocked = true; await gate.revalidate(); assert.equal(ws.code, 1008);
  const other = fixture(); const second = new Socket();
  await other.gate.admitSocket(second, req, 'room1', () => {});
  other.room.compatibility = 'b'.repeat(64); await other.gate.revalidate();
  assert.equal(second.code, 1008); assert.equal(other.gate.connectionCount, 0);
});

test('connection cap, failed attachment and shutdown release gateway tracking', async () => {
  const { gate } = fixture({ maxConnections: 1 }); const first = new Socket();
  await gate.admitSocket(first, req, 'room1', () => {});
  const excess = new Socket(); await gate.admitSocket(excess, req, 'room1', () => {});
  assert.equal(excess.code, 1008); assert.equal(gate.connectionCount, 1);
  gate.close(); assert.equal(first.code, 1001); assert.equal(gate.connectionCount, 0);
  const failing = new Socket(); const other = fixture();
  await other.gate.admitSocket(failing, req, 'room1', () => { throw new Error('Unavailable'); });
  assert.equal(failing.code, 1008); assert.equal(other.gate.connectionCount, 0);
});

test('a guest cannot occupy multiple native connection slots', async () => {
  const { gate, auth } = fixture(); auth.user.id = 'user2'; auth.device.id = 'device2';
  const first = new Socket(); const second = new Socket();
  await gate.admitSocket(first, req, 'room1', () => {});
  await gate.admitSocket(second, req, 'room1', () => {});
  assert.equal(gate.connectionCount, 1); assert.equal(second.code, 1008);
  gate.close();
});

test('authorization providers cannot keep an upgrade waiting forever', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const { gate } = fixture({ authenticate: () => new Promise(() => {}) });
  const ws = new Socket(); const result = gate.admitSocket(ws, req, 'room1', () => {});
  context.mock.timers.tick(5001);
  assert.equal(await result, null); assert.equal(ws.code, 1008);
  assert.equal(gate.connectionCount, 0); gate.close();
});

test('closing the gateway cannot be undone by an in-flight authorization', async () => {
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  const { gate } = fixture({ authorizeContent: () => ready });
  const ws = new Socket(); let attached = false;
  const admission = gate.admitSocket(ws, req, 'room1', () => { attached = true; });
  gate.close(); release(true); await admission;
  assert.equal(attached, false); assert.equal(ws.code, 1008);
  assert.equal(gate.connectionCount, 0);
});

test('qualification requires explicit opt-in, stable lab marker and participant binding', async () => {
  for (const allow of [false, true]) {
    const { gate, room } = fixture({ allowQualification: () => allow });
    room.build.qualified = false; room.build.qualification = 'browser-lab'; room.qualificationOnly = true;
    room.host.participantId = 'host1';
    if (allow) assert.equal((await gate.authorize(req, 'room1', 'host1')).role, 'host');
    else await assert.rejects(gate.authorize(req, 'room1', 'host1'));
    await assert.rejects(gate.authorize(req, 'room1', 'guest1'));
    await assert.rejects(gate.authorize(req, 'room1'));
    room.build.lane = 'nightly'; await assert.rejects(gate.authorize(req, 'room1', 'host1'));
  }
});

test('renewal replaces an expiring token but still enforces revocation', async () => {
  let now = 1000;
  const { gate, auth, room } = fixture({ now: () => now,
    authenticate: request => ({ ...auth, payload: { exp: request.headers.fresh ? 10 : 2 } }) });
  room.host.participantId = 'host1';
  const ws = new Socket();
  await gate.admitSocket(ws, req, 'room1', () => {}, 'host1');
  assert.equal(await gate.renew({ ...req, headers: { ...req.headers, fresh: true } }, 'room1', 'host1'), 1);
  now = 3000; await gate.revalidate(); assert.equal(ws.readyState, 1);
  auth.user.status = 'disabled'; await gate.revalidate(); assert.equal(ws.code, 1008);
  gate.close();
});

test('renewal cannot replace a different participant or change its IP', async () => {
  let ip = '192.0.2.1';
  const { gate, room } = fixture({ resolveRequest: () => ({ secure: true, origin: req.headers.origin, ip }) });
  room.host.participantId = 'host1';
  const ws = new Socket(); await gate.admitSocket(ws, req, 'room1', () => {}, 'host1');
  await assert.rejects(gate.renew(req, 'room1', 'guest1'));
  ip = '192.0.2.2'; await assert.rejects(gate.renew(req, 'room1', 'host1'));
  assert.equal(ws.readyState, 1);
  await gate.revalidate(); assert.equal(ws.code, 1008);
  gate.close(); await assert.rejects(gate.renew(req, 'room1', 'host1'));
});

test('an old in-flight token failure does not discard a successful renewal', async () => {
  let rejectOld; let entered; let checking = false;
  const started = new Promise(resolve => { entered = resolve; });
  const { gate, auth, room } = fixture({ authenticate: request => {
    if (checking && !request.headers.fresh) {
      entered(); return new Promise((_resolve, reject) => { rejectOld = reject; });
    }
    return auth;
  } });
  room.host.participantId = 'host1';
  const ws = new Socket(); await gate.admitSocket(ws, req, 'room1', () => {}, 'host1');
  checking = true; const oldCheck = gate.revalidate(); await started;
  await gate.renew({ ...req, headers: { ...req.headers, fresh: true } }, 'room1', 'host1');
  rejectOld(new Error('Expired')); await oldCheck; await gate.revalidate();
  assert.equal(ws.readyState, 1); gate.close();
});
