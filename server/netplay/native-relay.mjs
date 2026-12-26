import { randomBytes } from 'node:crypto';
import { TrafficBudget } from './traffic-budget.mjs';

// RetroArch MITM framing; gameplay remains the unmodified native RANP stream.
const SESSION = 0x52415453;
const LINK = 0x5241544c;
const ADDRESS = 0x52415441;
const MAX_BUFFER = 2 * 1024 * 1024;
const header = (magic, id) => {
  const bytes = Buffer.alloc(16);
  bytes.writeUInt32BE(magic);
  id.copy(bytes, 4);
  return bytes;
};

export class NativeRelay {
  constructor({ maxRooms = 4, maxGuests = 3 } = {}) {
    this.rooms = new Map();
    this.connections = new Set();
    this.maxRooms = maxRooms;
    this.maxGuests = maxGuests;
  }

  // Admission must come from the authenticated gateway, never from wire claims.
  attach(ws, admission) {
    if (!admission || !['host', 'guest'].includes(admission.role) ||
        typeof admission.roomId !== 'string' || !admission.roomId) {
      ws.close(1008, 'Admission required');
      return;
    }
    const peer = { ws, admission: { ...admission }, pending: Buffer.alloc(0), kind: 'new', partner: null };
    this.connections.add(peer);
    const budget = new TrafficBudget();
    peer.timer = setTimeout(() => ws.close(1008, 'Handshake timed out'), 15000);
    peer.timer.unref?.();
    ws.on('message', (data, binary) => {
      if (ws.readyState !== 1) return;
      if (!binary || !Buffer.isBuffer(data)) return ws.close(1003, 'Binary required');
      if (data.length > MAX_BUFFER) return ws.close(1009, 'Message limit');
      if (!budget.accept(data.length)) return ws.close(1008, 'Traffic limit');
      if (peer.partner) return this.send(peer.partner, data);
      if (peer.pending.length + data.length > MAX_BUFFER) return ws.close(1009, 'Queue limit');
      peer.pending = Buffer.concat([peer.pending, data]);
      if (peer.kind === 'waiting') return;
      while (peer.pending.length >= 16 && !peer.partner && peer.kind !== 'waiting') {
        const packet = peer.pending.subarray(0, 16);
        peer.pending = peer.pending.subarray(16);
        if (!this.handshake(peer, packet)) return ws.close(1008, 'Invalid relay request');
      }
      if (peer.partner && peer.pending.length) this.flush(peer);
    });
    ws.on('close', () => this.detach(peer));
    ws.on('error', () => ws.close(1011, 'Connection failed'));
  }

  send(peer, data) {
    if (peer.ws.readyState !== 1) return;
    if (peer.ws.bufferedAmount + data.length > MAX_BUFFER) {
      peer.ws.close(1009, 'Slow connection');
      return;
    }
    peer.ws.send(data, { binary: true }, (error) => {
      if (error) peer.ws.close(1011, 'Send failed');
    });
  }

  flush(peer) {
    const bytes = peer.pending;
    peer.pending = Buffer.alloc(0);
    if (bytes.length && peer.partner) this.send(peer.partner, bytes);
  }

  handshake(peer, packet) {
    const magic = packet.readUInt32BE(0);
    const id = packet.subarray(4);
    const { roomId, role } = peer.admission;
    const room = this.rooms.get(roomId);
    if (magic === SESSION && peer.kind === 'new') {
      if (role === 'host' && id.equals(Buffer.alloc(12))) {
        if (room || this.rooms.size >= this.maxRooms) return false;
        const created = { id: randomBytes(12), control: peer, guests: new Map() };
        this.rooms.set(roomId, created);
        peer.kind = 'control';
        clearTimeout(peer.timer);
        this.send(peer, header(SESSION, created.id));
        return true;
      }
      if (role !== 'guest' || !room || !id.equals(room.id) || room.guests.size >= this.maxGuests) return false;
      peer.linkId = randomBytes(12);
      peer.kind = 'waiting';
      room.guests.set(peer.linkId.toString('hex'), peer);
      this.send(room.control, header(LINK, peer.linkId));
      return true;
    }
    if (magic === ADDRESS && room?.control === peer) {
      if (!room.guests.has(id.toString('hex'))) return false;
      // Do not disclose guest addresses through the emulator protocol.
      const anonymized = Buffer.alloc(16);
      anonymized[10] = 255;
      anonymized[11] = 255;
      anonymized[12] = 127;
      anonymized[15] = 1;
      this.send(peer, Buffer.concat([header(ADDRESS, id), anonymized]));
      return true;
    }
    if (magic === LINK && role === 'host' && peer.kind === 'new' && room) {
      const guest = room.guests.get(id.toString('hex'));
      if (!guest || guest.partner) return false;
      peer.partner = guest;
      guest.partner = peer;
      peer.kind = guest.kind = 'linked';
      clearTimeout(peer.timer);
      clearTimeout(guest.timer);
      this.flush(guest);
      return true;
    }
    return false;
  }

  detach(peer) {
    if (!this.connections.delete(peer)) return;
    clearTimeout(peer.timer);
    peer.pending = Buffer.alloc(0);
    const room = this.rooms.get(peer.admission.roomId);
    if (room?.control === peer) {
      this.rooms.delete(peer.admission.roomId);
      for (const guest of room.guests.values()) guest.ws.close(1001, 'Host disconnected');
    } else if (peer.linkId && room) {
      room.guests.delete(peer.linkId.toString('hex'));
    }
    const partner = peer.partner;
    peer.partner = null;
    if (partner) {
      partner.partner = null;
      partner.ws.close(1001, 'Peer disconnected');
    }
  }

  close() {
    for (const peer of [...this.connections]) peer.ws.close(1001, 'Relay stopped');
  }
}
