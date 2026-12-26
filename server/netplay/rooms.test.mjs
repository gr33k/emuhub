import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rooms } from './rooms.mjs';
const host = { user: { id: 'host', role: 'admin', username: 'Host' }, device: { id: 'host-device' } };
const guest = { user: { id: 'guest', role: 'player', username: 'Guest' }, device: { id: 'guest-device' } };
const candidate = { id: 'nes-test', systemId: 'nes', gameId: 'Contra (USA)', title: 'Contra', compatibility: 'a'.repeat(64) };
test('leaving immediately frees the right device and host exit permits a new room', () => {
  const store = new Rooms({ candidate }); const room = store.create(host);
  const request = store.request(room, guest); store.decide(room, host, request.requestId, true);
  const id = room.members[0].participantId;
  store.leave(room, { ...guest, device: { id: 'different-device' } }); assert.equal(room.members.length, 1);
  assert.equal(store.leave(room, guest), id); assert.equal(room.members.length, 0);
  store.leave(room, host); assert.equal(store.get(room.id), undefined); assert.ok(store.create(host));
});
test('counts reflect live connections, while reconnect reservations expire in 30 seconds', () => {
  let now = 1000; const store = new Rooms({ candidate, now: () => now }); const room = store.create(host);
  const request = store.request(room, guest); store.decide(room, host, request.requestId, true);
  const id = room.members[0].participantId;
  store.connected(room, room.host.participantId); store.connected(room, id);
  assert.equal(store.view(room, host).players, 2);
  store.disconnected(room, id); assert.equal(store.view(room, host).players, 1);
  now += 20000; store.connected(room, id); now += 20000; assert.equal(store.get(room.id).members.length, 1);
  store.disconnected(room, id); now += 30001; assert.equal(store.get(room.id).members.length, 0);
});
test('qualification is admin-hosted, approval-required and two-player only', () => {
  const store = new Rooms({ candidate });
  assert.throws(() => store.create(guest), /administrator/);
  const room = store.create(host); assert.equal(room.capacity, 2); assert.equal(room.build.qualified, false);
  const request = store.request(room, guest); assert.equal(room.members.length, 0);
  assert.throws(() => store.decide(room, guest, request.requestId, true), /not found/);
  store.decide(room, host, request.requestId, true);
  assert.equal(store.participation(room, guest).approved, true);
  assert.equal(room.members[0].port, 1);
  const third = { ...guest, user: { ...guest.user, id: 'third' } };
  const another = store.request(room, third);
  assert.throws(() => store.decide(room, host, another.requestId, true), /two players/);
});
test('private rooms are omitted and public views contain no account/IP secrets', () => {
  const store = new Rooms({ candidate }); const room = store.create(host, { visibility: 'private' });
  assert.equal(store.list(guest).length, 0);
  const view = store.view(room, guest);
  assert.equal(view.participantId, undefined); assert.equal(view.requests, undefined);
  assert.equal(JSON.stringify(view).includes('host-device'), false);
  assert.equal(JSON.stringify(view).includes('userId'), false);
});
test('denial does not re-create a request, and duplicate requests stay bounded', () => {
  const store = new Rooms({ candidate }); const room = store.create(host);
  const first = store.request(room, guest); assert.deepEqual(store.request(room, guest), first);
  store.decide(room, host, first.requestId, false);
  assert.equal(store.participation(room, guest).approved, false);
  assert.equal(room.requests.size, 0);
});
test('host-loss grace expires the room, but reconnecting preserves it', () => {
  let now = 1000; const store = new Rooms({ candidate, now: () => now }); const room = store.create(host);
  store.connected(room, room.host.participantId); store.disconnected(room, room.host.participantId);
  now += 20000; store.connected(room, room.host.participantId); now += 20000;
  assert.ok(store.get(room.id)); store.disconnected(room, room.host.participantId); now += 30001;
  assert.equal(store.get(room.id), undefined);
});
test('room, request and ownership limits fail closed', () => {
  let now = 1000; const store = new Rooms({ candidate, maxRooms: 1, now: () => now }); const room = store.create(host);
  assert.throws(() => store.create(host), /rooms are in use/);
  assert.throws(() => store.end(room, guest), /not found/);
  store.request(room, guest); now += 120001; assert.equal(store.get(room.id), undefined);
});

test('a selected arcade build binds both players to its own compatibility, not the default NES build', () => {
  const store = new Rooms({ candidate });
  const arcade = { ...candidate, id: 'arcade-test', systemId: 'arcade', gameId: 'mk2', title: 'Mortal Kombat II', compatibility: 'b'.repeat(64) };
  const room = store.create(host, {}, arcade);
  const request = store.request(room, guest); store.decide(room, host, request.requestId, true);
  assert.equal(room.compatibility, arcade.compatibility);
  assert.equal(room.host.compatibility, arcade.compatibility);
  assert.equal(room.members[0].compatibility, arcade.compatibility);
  assert.equal(store.candidate.id, 'nes-test');
});
