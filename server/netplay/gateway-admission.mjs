// Policy boundary for the future HTTPS gateway. No listener or timer is created
// until an enabled gateway admits a socket; production wiring remains gated.
const HASH = /^[a-f0-9]{64}$/;
const ID = /^[a-zA-Z0-9_-]{1,96}$/;
const deny = () => { throw new Error('Netplay admission denied'); };

export function createGatewayAdmission({
  enabled = () => false,
  allowQualification = () => false,
  origins = [],
  resolveRequest,
  authenticate,
  accountsReady,
  isBlocked,
  authorizeContent,
  getRoom,
  now = Date.now,
  recheckMs = 5000,
  maxConnections = 32,
} = {}) {
  const allowedOrigins = new Set(origins);
  if (origins.some(origin => {
    try { const url = new URL(origin); return url.origin !== origin || url.protocol !== 'https:'; }
    catch { return true; }
  })) throw new Error('Explicit HTTPS origins required');
  if (!Number.isInteger(maxConnections) || maxConnections < 1 || maxConnections > 128 ||
      !Number.isInteger(recheckMs) || recheckMs < 1000 || recheckMs > 10000) {
    throw new Error('Invalid gateway resource limits');
  }
  const active = new Set();
  let timer;
  let pending = 0;
  let closed = false;

  async function authorize(req, roomId, participantId) {
    if (closed || enabled() !== true || !ID.test(roomId || '') || accountsReady?.() !== true) deny();
    if (req.method !== 'GET' || !allowedOrigins.has(req.headers?.origin)) deny();
    // The shared helper short-circuits on accountAuth. Never reuse an earlier
    // HTTP middleware identity for a long-lived connection's revocation check.
    const fresh = Object.create(Object.getPrototypeOf(req));
    Object.assign(fresh, req, { accountAuth: undefined, netplayLibraryViews: undefined, headers: { ...req.headers } });
    const request = await resolveRequest(fresh);
    if (!request || request.secure !== true || request.origin !== fresh.headers.origin ||
        !request.ip || await isBlocked(request.ip) !== false) deny();
    const auth = await authenticate(fresh);
    const { user, device, payload } = auth || {};
    if (!user?.id || user.id === 'owner' || user.status !== 'active' || user.mustChangePassword ||
        !device?.id || device.revokedAt || device.clientId !== 'web' ||
        !Number.isFinite(payload?.exp) || payload.exp * 1000 <= now()) deny();
    const room = await getRoom(roomId);
    if (!room || room.id !== roomId || room.state !== 'active' ||
        !(room.build?.qualified === true || (allowQualification() === true && room.qualificationOnly === true &&
          room.build?.qualification === 'browser-lab')) || room.build.lane !== 'stable' ||
        !HASH.test(room.compatibility || '') || room.expiresAt <= now() ||
        !Number.isFinite(room.expiresAt)) deny();
    if (await authorizeContent(auth, room.systemId, room.gameId, fresh) !== true) deny();
    const host = room.host?.userId === user.id && room.host?.deviceId === device.id &&
      (!room.host.participantId || room.host.participantId === participantId);
    const member = host ? room.host : room.members?.find(item =>
      item.userId === user.id && item.deviceId === device.id && item.approved === true &&
      (!item.participantId || item.participantId === participantId));
    // Initial browser qualification permits players only. Spectator admission
    // stays closed until native input suppression is independently qualified.
    if (!member || member.kind !== 'player' || member.compatibility !== room.compatibility ||
        !Number.isInteger(member.port) || member.port < 0 || member.port >= room.capacity ||
        !Number.isInteger(room.capacity) || room.capacity < 2 || room.capacity > 4) deny();
    return Object.freeze({ roomId, userId: user.id, deviceId: device.id,
      role: host ? 'host' : 'guest', port: member.port,
      participantId: member.participantId,
      compatibility: room.compatibility, ip: request.ip });
  }

  async function boundedAuthorization(req, roomId, participantId) {
    let timeout;
    try {
      return await Promise.race([
        authorize(req, roomId, participantId),
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Netplay authorization timed out')), 5000);
          timeout.unref?.();
        }),
      ]);
    } finally { clearTimeout(timeout); }
  }

  function remove(entry) {
    active.delete(entry);
    if (!active.size && timer) { clearInterval(timer); timer = undefined; }
  }

  async function revalidate(entry) {
    if (entry.checking || !active.has(entry)) return;
    entry.checking = true;
    const checkedRequest = entry.req;
    try {
      const next = await boundedAuthorization(checkedRequest, entry.admission.roomId, entry.admission.participantId);
      for (const key of ['userId', 'deviceId', 'role', 'port', 'compatibility', 'ip']) {
        if (next[key] !== entry.admission[key]) deny();
      }
    } catch {
      // A successfully authorized renewal may replace the old token while this
      // check is in flight. The next check must use the renewed request.
      if (entry.req === checkedRequest) {
        remove(entry);
        entry.ws.close(1008, 'Netplay access ended');
      }
    } finally { entry.checking = false; }
  }

  async function admitSocket(ws, req, roomId, attach, participantId) {
    if (closed || pending >= maxConnections || active.size >= maxConnections) {
      ws.close(1008, 'Netplay capacity reached'); return null;
    }
    pending += 1;
    try {
      const admission = await boundedAuthorization(req, roomId, participantId);
      if (closed || active.size >= maxConnections || ws.readyState !== 1) deny();
      if (admission.role === 'guest' && [...active].some(entry =>
        entry.admission.role === 'guest' && entry.admission.roomId === roomId && entry.admission.userId === admission.userId &&
        entry.admission.deviceId === admission.deviceId)) deny();
      const entry = { ws, req, admission, checking: false };
      active.add(entry);
      ws.once('close', () => remove(entry));
      try {
        // IP and account metadata stay at the gateway, never in emulator wire
        // messages or the private relay admission payload.
        attach(ws, { roomId: admission.roomId, role: admission.role });
      } catch {
        remove(entry); throw new Error('Relay attachment failed');
      }
      if (active.has(entry) && !timer) {
        timer = setInterval(() => { for (const peer of active) void revalidate(peer); }, recheckMs);
        timer.unref?.();
      }
      return admission;
    } catch {
      ws.close(1008, 'Netplay access denied');
      return null;
    } finally { pending -= 1; }
  }

  return {
    authorize: boundedAuthorization,
    admitSocket,
    async renew(req, roomId, participantId) {
      const next = await boundedAuthorization(req, roomId, participantId);
      if (closed) deny();
      let count = 0;
      for (const entry of active) {
        if (entry.admission.roomId !== roomId || entry.admission.participantId !== participantId) continue;
        for (const key of ['userId', 'deviceId', 'role', 'port', 'compatibility', 'ip']) {
          if (entry.admission[key] !== next[key]) deny();
        }
        entry.req = req; count += 1;
      }
      return count;
    },
    revalidate: async () => { for (const entry of [...active]) await revalidate(entry); },
    get connectionCount() { return active.size; },
    close() {
      closed = true;
      for (const entry of [...active]) { remove(entry); entry.ws.close(1001, 'Gateway stopped'); }
    },
  };
}
