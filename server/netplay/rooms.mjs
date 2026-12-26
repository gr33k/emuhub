import { createHash, randomUUID } from 'node:crypto';
export class RoomError extends Error {
  constructor(code, message, status = 400) { super(message); Object.assign(this, { code, status }); }
}
const fail = (code, message, status) => { throw new RoomError(code, message, status); };
export class Rooms {
  constructor({ candidate, now = Date.now, maxRooms = 4 }) {
    this.candidate = candidate; this.now = now; this.maxRooms = maxRooms; this.rooms = new Map();
  }
  sweep() {
    for (const [id, room] of this.rooms) {
      if (room.expiresAt <= this.now() || room.hostDeadline <= this.now()) this.rooms.delete(id);
      else {
        for (const [id, request] of room.requests) if (request.expiresAt <= this.now()) room.requests.delete(id);
        room.members = room.members.filter(member => !member.disconnectDeadline || member.disconnectDeadline > this.now());
      }
    }
  }
  get(id) { this.sweep(); return this.rooms.get(id); }
  create(auth, { visibility = 'instance' } = {}, candidate = this.candidate) {
    this.sweep();
    if (auth.user.role !== 'admin') fail('QUALIFICATION_ONLY', 'An administrator must host this qualification build.', 403);
    if (!['instance', 'private'].includes(visibility)) fail('VISIBILITY', 'Choose instance or private.');
    if (this.rooms.size >= this.maxRooms) fail('CAPACITY', 'All Netplay rooms are in use.', 429);
    if ([...this.rooms.values()].some(room => room.host.userId === auth.user.id && room.host.deviceId === auth.device.id)) {
      fail('ALREADY_HOSTING', 'End your current room before hosting another.', 409);
    }
    const time = this.now(); const id = randomUUID();
    const room = { id, state: 'active', visibility, qualificationOnly: true,
      candidateId: candidate.id, systemId: candidate.systemId, gameId: candidate.gameId,
      title: candidate.title, compatibility: candidate.compatibility,
      build: { lane: 'stable', qualified: false, qualification: 'browser-lab' }, capacity: 2,
      createdAt: time, expiresAt: time + 2 * 60 * 60 * 1000, hostDeadline: time + 120000,
      host: this.participant(auth, 0, candidate.compatibility), members: [], requests: new Map(), connections: new Map() };
    this.rooms.set(id, room); return room;
  }
  participant(auth, port, compatibility = this.candidate.compatibility) {
    return { participantId: randomUUID(), userId: auth.user.id, deviceId: auth.device.id,
      name: String(auth.user.nickname || auth.user.username || 'Player').slice(0, 80),
      avatarUrl: auth.user.avatarPath ? `/api/remote/avatar/${encodeURIComponent(auth.user.id)}` : '',
      avatarSeed: createHash('sha256').update(auth.user.id).digest('hex').slice(0, 12),
      kind: 'player', port, approved: true, compatibility };
  }
  host(room, auth) {
    if (!room || room.host.userId !== auth.user.id || room.host.deviceId !== auth.device.id) {
      fail('ROOM_NOT_FOUND', 'Room not found.', 404);
    }
  }
  request(room, auth) {
    if (!room) fail('ROOM_NOT_FOUND', 'Room not found.', 404);
    const member = room.members.find(item => item.userId === auth.user.id && item.deviceId === auth.device.id);
    if (member) return { approved: true, participantId: member.participantId };
    const existing = [...room.requests.values()].find(item => item.userId === auth.user.id && item.deviceId === auth.device.id);
    if (existing) return { requestId: existing.id, approved: false };
    if (room.requests.size >= 16) fail('REQUEST_LIMIT', 'This room has too many pending requests.', 429);
    const item = { ...this.participant(auth, 1, room.compatibility), id: randomUUID(), expiresAt: this.now() + 120000 };
    room.requests.set(item.id, item); return { requestId: item.id, approved: false };
  }
  participation(room, auth) {
    if (!room) fail('ROOM_NOT_FOUND', 'Room not found.', 404);
    const member = room.members.find(item => item.userId === auth.user.id && item.deviceId === auth.device.id);
    const request = [...room.requests.values()].find(item => item.userId === auth.user.id && item.deviceId === auth.device.id);
    return { approved: Boolean(member), participantId: member?.participantId, requestId: request?.id };
  }
  decide(room, auth, requestId, approve) {
    this.host(room, auth); const request = room.requests.get(requestId);
    if (!request) fail('REQUEST_NOT_FOUND', 'Join request expired.', 404);
    if (approve && room.members.length >= room.capacity - 1) fail('ROOM_FULL', 'This game supports two players.', 409);
    room.requests.delete(requestId);
    if (approve) room.members.push({ ...request, approved: true, disconnectDeadline: this.now() + 120000 });
  }
  end(room, auth) { this.host(room, auth); this.rooms.delete(room.id); }
  leave(room, auth) {
    if (!room) fail('ROOM_NOT_FOUND', 'Room not found.', 404);
    const own = item => item.userId === auth.user.id && item.deviceId === auth.device.id;
    if (own(room.host)) { this.end(room, auth); return room.host.participantId; }
    const member = room.members.find(own);
    room.members = room.members.filter(item => !own(item));
    for (const [id, request] of room.requests) if (own(request)) room.requests.delete(id);
    return member?.participantId;
  }
  connected(room, participantId) {
    const count = room.connections.get(participantId) || 0;
    room.connections.set(participantId, count + 1);
    if (room.host.participantId === participantId) room.hostDeadline = Infinity;
    const member = room.members.find(item => item.participantId === participantId);
    if (member) delete member.disconnectDeadline;
  }
  disconnected(room, participantId) {
    const count = Math.max(0, (room.connections.get(participantId) || 0) - 1);
    if (count) room.connections.set(participantId, count); else room.connections.delete(participantId);
    if (room.host.participantId === participantId && !count) room.hostDeadline = this.now() + 30000;
    const member = room.members.find(item => item.participantId === participantId);
    if (member && !count) member.disconnectDeadline = this.now() + 30000;
  }
  view(room, auth) {
    const owner = room.host.userId === auth.user.id && room.host.deviceId === auth.device.id;
    const member = room.members.find(item => item.userId === auth.user.id && item.deviceId === auth.device.id);
    const request = [...room.requests.values()].find(item => item.userId === auth.user.id && item.deviceId === auth.device.id);
    return { id: room.id, title: room.title, systemId: room.systemId, candidateId: room.candidateId,
      visibility: room.visibility, capacity: room.capacity,
      players: [room.host, ...room.members].filter(item => room.connections.has(item.participantId)).length,
      reservedPlayers: 1 + room.members.length,
      host: { name: room.host.name, avatarUrl: room.host.avatarUrl, avatarSeed: room.host.avatarSeed }, qualificationOnly: true, owner,
      player: member ? { name: member.name, avatarUrl: member.avatarUrl, avatarSeed: member.avatarSeed } : undefined,
      participantId: owner ? room.host.participantId : member?.participantId,
      requestId: request?.id, approved: owner || Boolean(member),
      requests: owner ? [...room.requests.values()].map(item => ({ id: item.id, name: item.name, avatarUrl: item.avatarUrl, avatarSeed: item.avatarSeed })) : undefined,
      members: owner ? room.members.map(item => ({ participantId: item.participantId, name: item.name, avatarUrl: item.avatarUrl, avatarSeed: item.avatarSeed, connected: room.connections.has(item.participantId) })) : undefined,
      hostConnected: room.connections.has(room.host.participantId), expiresAt: room.expiresAt };
  }
  list(auth) {
    this.sweep();
    return [...this.rooms.values()].filter(room => room.visibility === 'instance' ||
      room.host.userId === auth.user.id || room.members.some(item => item.userId === auth.user.id))
      .map(room => this.view(room, auth));
  }
}
