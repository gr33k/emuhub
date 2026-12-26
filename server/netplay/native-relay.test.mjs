import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { NativeRelay } from './native-relay.mjs';

class Socket extends EventEmitter {
  readyState = 1;
  bufferedAmount = 0;
  sent = [];
  send(data, _options, callback) { this.sent.push(Buffer.from(data)); callback?.(); }
  close(code) { if (this.readyState !== 1) return; this.code = code; this.readyState = 3; this.emit('close'); }
  input(data) { this.emit('message', data, true); }
}
const packet = (magic, id = Buffer.alloc(12)) => {
  const value = Buffer.alloc(16); value.writeUInt32BE(magic); id.copy(value, 4); return value;
};
function setup(options) {
  const relay = new NativeRelay(options);
  const host = new Socket();
  relay.attach(host, { roomId: 'one', role: 'host' });
  host.input(packet(0x52415453));
  return { relay, host, id: host.sent[0].subarray(4) };
}

test('native relay links fragmented handshakes and preserves gameplay bytes', () => {
  const { relay, host, id } = setup();
  const guest = new Socket();
  relay.attach(guest, { roomId: 'one', role: 'guest' });
  const join = packet(0x52415453, id);
  guest.input(join.subarray(0, 7)); guest.input(join.subarray(7));
  guest.input(Buffer.from('RANP-client-handshake'));
  const linkId = host.sent[1].subarray(4);
  host.input(packet(0x52415441, linkId));
  assert.equal(host.sent[2].length, 32);
  const link = new Socket();
  relay.attach(link, { roomId: 'one', role: 'host' });
  link.input(packet(0x5241544c, linkId));
  assert.equal(link.sent[0].toString(), 'RANP-client-handshake');
  link.input(Buffer.from('RANP-host-input'));
  assert.equal(guest.sent[0].toString(), 'RANP-host-input');
  relay.close();
  assert.equal(relay.connections.size, 0);
  assert.equal(relay.rooms.size, 0);
});

test('rejects missing admission, wrong room, wrong role and duplicate host', () => {
  const { relay, id } = setup();
  for (const admission of [null, { roomId: 'two', role: 'guest' }, { roomId: 'one', role: 'host' }]) {
    const ws = new Socket(); relay.attach(ws, admission);
    if (ws.readyState === 1) ws.input(packet(0x52415453, id));
    assert.equal(ws.code, 1008);
  }
  const duplicate = new Socket(); relay.attach(duplicate, { roomId: 'one', role: 'host' });
  duplicate.input(packet(0x52415453)); assert.equal(duplicate.code, 1008);
  relay.close();
});

test('bounds guests and drops unlinked buffered data on disconnect', () => {
  const { relay, id } = setup({ maxGuests: 1 });
  const first = new Socket(); relay.attach(first, { roomId: 'one', role: 'guest' });
  first.input(packet(0x52415453, id));
  const excess = new Socket(); relay.attach(excess, { roomId: 'one', role: 'guest' });
  excess.input(packet(0x52415453, id)); assert.equal(excess.code, 1008);
  first.input(Buffer.alloc(2 * 1024 * 1024)); first.input(Buffer.alloc(1));
  assert.equal(first.code, 1009); assert.equal(relay.rooms.get('one').guests.size, 0);
  relay.close();
});

test('host disconnect releases waiting guests and malformed packets fail closed', () => {
  const { relay, host, id } = setup();
  const guest = new Socket(); relay.attach(guest, { roomId: 'one', role: 'guest' });
  guest.input(packet(0x52415453, id));
  host.close(1000); assert.equal(guest.readyState, 3); assert.equal(relay.connections.size, 0);
  const invalid = new Socket(); relay.attach(invalid, { roomId: 'one', role: 'guest' });
  invalid.input(Buffer.alloc(16)); assert.equal(invalid.code, 1008);
  relay.close();
});

test('guest cannot claim a host link and invalid address requests terminate the room', () => {
  const { relay, host, id } = setup();
  const guest = new Socket(); relay.attach(guest, { roomId: 'one', role: 'guest' });
  guest.input(packet(0x52415453, id));
  const attacker = new Socket(); relay.attach(attacker, { roomId: 'one', role: 'guest' });
  attacker.input(host.sent[1]); assert.equal(attacker.code, 1008);
  host.input(packet(0x52415441, Buffer.alloc(12, 9)));
  assert.equal(host.code, 1008); assert.equal(relay.connections.size, 0);
});

test('slow destinations are disconnected before buffers grow', () => {
  const { relay, host, id } = setup();
  const guest = new Socket(); relay.attach(guest, { roomId: 'one', role: 'guest' });
  guest.input(packet(0x52415453, id));
  const link = new Socket(); relay.attach(link, { roomId: 'one', role: 'host' });
  link.input(host.sent[1]);
  guest.bufferedAmount = 2 * 1024 * 1024;
  link.input(Buffer.from([1]));
  assert.equal(guest.code, 1009); assert.equal(link.readyState, 3);
  assert.equal(relay.rooms.get('one').guests.size, 0);
  relay.close();
});

test('rejects text, oversized frames, and room capacity overflow', () => {
  const { relay } = setup({ maxRooms: 1 });
  const extra = new Socket(); relay.attach(extra, { roomId: 'two', role: 'host' });
  extra.input(packet(0x52415453)); assert.equal(extra.code, 1008);
  const text = new Socket(); relay.attach(text, { roomId: 'one', role: 'guest' });
  text.emit('message', Buffer.from('invalid'), false); assert.equal(text.code, 1003);
  const large = new Socket(); relay.attach(large, { roomId: 'one', role: 'guest' });
  large.input(Buffer.alloc(2 * 1024 * 1024 + 1)); assert.equal(large.code, 1009);
  relay.close();
});

test('incomplete handshakes expire and release pending data', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const relay = new NativeRelay();
  const ws = new Socket(); relay.attach(ws, { roomId: 'one', role: 'guest' });
  ws.input(Buffer.from([1]));
  context.mock.timers.tick(15001);
  assert.equal(ws.code, 1008);
  assert.equal(relay.connections.size, 0);
});

test('closing sockets cannot create rooms or forward another message', () => {
  const relay = new NativeRelay();
  const ws = new Socket(); relay.attach(ws, { roomId: 'one', role: 'host' });
  ws.readyState = 2;
  ws.input(packet(0x52415453));
  assert.equal(relay.rooms.size, 0);
  assert.equal(ws.sent.length, 0);
  ws.readyState = 1; ws.close(1000);
  assert.equal(relay.connections.size, 0);
});
