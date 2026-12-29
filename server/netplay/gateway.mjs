import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { createGatewayAdmission } from './gateway-admission.mjs';
import { issueRelayTicket } from './relay-ticket.mjs';
import { Rooms, RoomError } from './rooms.mjs';
import { TrafficBudget } from './traffic-budget.mjs';
import { heartbeat } from './heartbeat.mjs';
import { loadCatalog } from './catalog.mjs';
import { summarizeNetplaySystems } from './system-list.mjs';
const own = path.dirname(fileURLToPath(import.meta.url));
const LIMIT = 2 * 1024 * 1024;
const ID = /^[a-zA-Z0-9_-]{1,96}$/;
const MIME = { '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json',
  '.html': 'text/html', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };

export function readWebNetplaySetup(configDir) {
  try {
    const file = path.join(configDir, 'netplay.json');
    if (fs.statSync(file).size > 8192) return {};
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (value.enabled === true && value.qualificationOnly === true &&
        ID.test(value.candidateId || '') && Array.isArray(value.origins) &&
        value.origins.length > 0 && value.origins.length <= 8) return value;
  } catch { /* Netplay is optional. */ }
  return {};
}

export function netplayPreferences(value, previous = {}) {
  const result = {};
  for (const key of ['webEnabled', 'nativeEnabled']) {
    if (Object.hasOwn(value ?? {}, key)) result[key] = value[key] === true;
    else if (Object.hasOwn(previous ?? {}, key)) result[key] = previous[key] === true;
  }
  return result;
}

export function webNetplayAllowed(settings) {
  // Existing configured servers predate the switch. Only an absent flag inherits their setup.
  return !!settings && typeof settings === 'object' && !Array.isArray(settings) &&
    (settings.netplay?.webEnabled === undefined || settings.netplay.webEnabled === true);
}

export function createNetplayGateway(deps) {
  const { configDir, dataDir, authenticate, resolveRequest, accountsReady, isBlocked, authorizeContent, listWebSystems } = deps;
  let cachedSettings = {}; let settingsUntil = 0; let state; let socketServer; let upgrades = 0;
  const limits = new Map(); const clients = new Set();
  function settings() {
    if (Date.now() < settingsUntil) return cachedSettings;
    settingsUntil = Date.now() + 1000;
    cachedSettings = readWebNetplaySetup(configDir);
    return cachedSettings;
  }
  // Pause admission without invalidating already connected players' relay leases.
  function acceptingPlayers() {
    return settings().enabled === true && (!deps.allowWebNetplay || deps.allowWebNetplay() === true);
  }
  function ready() {
    const config = settings(); if (!config.enabled) throw new RoomError('DISABLED', 'Netplay is not enabled.', 404);
    if (state) {
      if (state.candidate.id !== config.candidateId || state.catalogId !== config.catalogId || JSON.stringify(state.origins) !== JSON.stringify(config.origins)) {
        throw new RoomError('RESTART_REQUIRED', 'Netplay settings changed; end rooms and restart the service.', 503);
      }
      return state;
    }
    const catalog = loadCatalog(dataDir, config);
    const { candidate, root } = catalog.initial;
    const rooms = new Rooms({ candidate });
    const admission = createGatewayAdmission({ origins: config.origins,
      enabled: () => { try { return ready() === state; } catch { return false; } },
      allowQualification: () => settings().qualificationOnly === true,
      resolveRequest, authenticate, accountsReady, isBlocked,
      authorizeContent: (auth, system, game, req) => {
        const entry = catalog.entries.find(item => item.systemId === system && item.gameId === game);
        return entry ? authorizeContent(auth, system, game, req, entry) : false;
      },
      getRoom: id => rooms.get(id), maxConnections: 32 });
    state = { candidate, root, catalog, catalogId: config.catalogId, rooms, admission, origins: config.origins };
    return state;
  }
  async function session(req, mutation = false) {
    const current = ready();
    const info = await resolveRequest(req);
    if (!info.secure || !current.origins.includes(info.origin) ||
        (mutation && req.headers.origin !== info.origin) || await isBlocked(info.ip) !== false) {
      throw new RoomError('FORBIDDEN', 'A trusted HTTPS EmuHub session is required.', 403);
    }
    const fresh = Object.assign(Object.create(Object.getPrototypeOf(req)), req, { accountAuth: undefined });
    const auth = await authenticate(fresh);
    if (!accountsReady() || !auth?.user?.id || auth.user.id === 'owner' || auth.user.status !== 'active' ||
        auth.user.mustChangePassword || !auth.device?.id || auth.device.revokedAt || auth.device.clientId !== 'web' ||
        !Number.isFinite(auth.payload?.exp) || auth.payload.exp * 1000 <= Date.now()) {
      throw new RoomError('AUTH_REQUIRED', 'Sign in with an active account and complete any password change.', 401);
    }
    return { ...current, auth, ip: info.ip };
  }
  async function allowed(ctx, req, candidate) {
    return await authorizeContent(ctx.auth, candidate.systemId, candidate.gameId, req, candidate) === true;
  }
  async function requireGame(ctx, req, candidate) {
    if (!await allowed(ctx, req, candidate)) throw new RoomError('GAME_UNAVAILABLE', 'This game is not available to this client.', 403);
  }
  function rate(ip) {
    const now = Date.now();
    for (const [key, value] of limits) if (value.until <= now) limits.delete(key);
    let value = limits.get(ip);
    if (!value) { if (limits.size >= 2048) throw new RoomError('BUSY', 'Try again shortly.', 429); value = { count: 0, until: now + 60000 }; limits.set(ip, value); }
    if (++value.count > 120) throw new RoomError('RATE_LIMIT', 'Too many room requests. Try again shortly.', 429);
  }
  function disconnectRoom(id) { for (const client of clients) if (client.roomId === id) client.ws.close(1001, 'Room ended'); }
  function mount(app, json) {
    const route = (handler, activeRoom = false) => async (req, res) => {
      res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
      try {
        if (!activeRoom && !acceptingPlayers()) throw new RoomError('DISABLED', 'Web Netplay is turned off.', 404);
        const ctx = await session(req, !['GET', 'HEAD'].includes(req.method));
        if (req.params.id) {
          const room = ctx.rooms.get(req.params.id);
          if (!room) throw new RoomError('ROOM_NOT_FOUND', 'Room ended or expired.', 404);
          await requireGame(ctx, req, ctx.catalog.get(room.candidateId).candidate);
        }
        await handler(req, res, ctx);
      }
      catch (error) { res.status(error instanceof RoomError ? error.status : 503).json({
        error: error instanceof RoomError ? error.message : 'Netplay is unavailable.',
        code: error instanceof RoomError ? error.code : 'NETPLAY_UNAVAILABLE' }); }
    };
    app.get('/api/netplay/qualification', route((_req, res) => res.sendFile(path.join(own, 'qualification.html'))));
    app.get('/api/netplay/qualification.js', route((_req, res) => res.sendFile(path.join(own, 'qualification.js'))));
    app.get('/api/netplay/session-renewal.mjs', route((_req, res) => res.sendFile(path.join(own, 'session-renewal.mjs'))));
    app.get('/api/netplay/session-dialog.mjs', route((_req, res) => res.sendFile(path.join(own, 'session-dialog.mjs'))));
    app.get('/api/netplay/avatar.mjs', route((_req, res) => res.sendFile(path.join(own, 'avatar.mjs'))));
    app.get('/api/netplay/presentation.mjs', route((_req, res) => res.sendFile(path.join(own, 'presentation.mjs'))));
    app.get('/api/netplay/runtime-ui.mjs', route((_req, res) => res.sendFile(path.join(own, 'runtime-ui.mjs'))));
    app.get('/api/netplay/join-flow.mjs', route((_req, res) => res.sendFile(path.join(own, 'join-flow.mjs'))));
    app.get('/api/netplay/toolbar.mjs', route((_req, res) => {
      const bundled = path.join(own, '../dist/emuhub-netplay-toolbar.mjs');
      const source = path.join(own, '../../public/emuhub-netplay-toolbar.mjs');
      res.sendFile(fs.existsSync(bundled) ? bundled : source);
    }));
    app.get('/api/netplay/lobby-ui.mjs', route((_req, res) => res.sendFile(path.join(own, 'lobby-ui.mjs'))));
    app.get('/api/netplay/menu-input.mjs', route((_req, res) => res.sendFile(path.join(own, 'menu-input.mjs'))));
    app.get('/api/netplay/startup-error.mjs', route((_req, res) => res.sendFile(path.join(own, 'startup-error.mjs'))));
    app.get('/api/netplay/qualification-pair', route((_req, res, ctx) => {
      if (ctx.auth.user.role !== 'admin') throw new RoomError('ADMIN_REQUIRED', 'Administrator qualification only.', 403);
      res.sendFile(path.join(own, 'qualification-pair.html'));
    }));
    app.get('/api/netplay/qualification-pair.js', route((_req, res) => res.sendFile(path.join(own, 'qualification-pair.js'))));
    app.get('/api/netplay/status', route(async (req, res, ctx) => {
      const games = [];
      for (const item of ctx.catalog.entries) if (await allowed(ctx, req, item)) games.push({ id: item.id,
        title: item.title, systemId: item.systemId, gameId: item.gameId, core: item.core, capacity: 2,
        tested: item.tested === true, available: item.available !== false });
      if (!games.length) throw new RoomError('GAME_UNAVAILABLE', 'No Netplay games are available to this client.', 403);
      const systems = summarizeNetplaySystems(
        typeof listWebSystems === 'function' ? await listWebSystems(ctx.auth, req) : [], games,
      );
      res.json({ enabled: true, qualificationOnly: true, games, systems,
        candidate: games.find(item => item.id === ctx.candidate.id) || games[0], canHost: ctx.auth.user.role === 'admin' });
    }));
    app.get('/api/netplay/candidates/:candidate', route(async (req, res, ctx) => {
      const { candidate } = ctx.catalog.get(req.params.candidate); await requireGame(ctx, req, candidate);
      res.json({ id: candidate.id, core: candidate.core, gameFile: candidate.gameFile,
        biosFile: candidate.biosFile, title: candidate.title, systemId: candidate.systemId, gameId: candidate.gameId });
    }));
    app.get('/api/netplay/report.json', route((_req, res) => res.json({})));
    const asset = route(async (req, res, ctx) => {
      const { candidate, root } = ctx.catalog.get(req.params.candidate || ctx.candidate.id);
      await requireGame(ctx, req, candidate);
      const relative = req.params[0];
      // Only the pinned common runtime may be shared. Content/core assets remain candidate-specific.
      const source = relative.startsWith('runtime/') && candidate.runtimeId === ctx.candidate.id ? ctx.catalog.initial : { candidate, root };
      const entry = Object.hasOwn(source.candidate.files, relative) && source.candidate.files[relative];
      if (!entry) return res.status(404).end();
      const file = fs.realpathSync(path.join(source.root, relative));
      if (!file.startsWith(fs.realpathSync(source.root) + path.sep) || fs.statSync(file).size !== entry.bytes) return res.status(404).end();
      if (relative === candidate.biosFile) res.set('Cache-Control', 'private, no-store');
      res.type(MIME[path.extname(file)] || 'application/octet-stream'); res.sendFile(file);
    });
    app.get('/api/netplay/assets/*', asset);
    app.get('/api/netplay/candidates/:candidate/assets/*', asset);
    app.get('/api/netplay/rooms', route(async (req, res, ctx) => {
      // Connected players poll the list before polling their own room.
      if (!acceptingPlayers()) return res.json({ rooms: [] });
      const rooms = [];
      for (const room of ctx.rooms.list(ctx.auth)) if (await allowed(ctx, req, ctx.catalog.get(room.candidateId).candidate)) rooms.push(room);
      res.json({ rooms });
    }, true));
    app.post('/api/netplay/rooms', json({ limit: '4kb', strict: true }), route(async (req, res, ctx) => {
      rate(ctx.ip); const { candidate } = ctx.catalog.get(req.body?.candidateId || ctx.candidate.id);
      await requireGame(ctx, req, candidate);
      const room = ctx.rooms.create(ctx.auth, req.body, candidate);
      res.status(201).json(ctx.rooms.view(room, ctx.auth));
    }));
    app.get('/api/netplay/rooms/:id', route((req, res, ctx) => {
      const room = ctx.rooms.get(req.params.id); if (!room) throw new RoomError('ROOM_NOT_FOUND', 'Room ended or expired.', 404);
      const view = ctx.rooms.view(room, ctx.auth);
      res.json({ ...view, session: view.approved ? room.nativeSession || '' : undefined });
    }, true));
    app.post('/api/netplay/rooms/:id/join', json({ limit: '4kb', strict: true }), route((req, res, ctx) => {
      rate(ctx.ip); res.json(ctx.rooms.request(ctx.rooms.get(req.params.id), ctx.auth));
    }));
    app.get('/api/netplay/rooms/:id/participation', route((req, res, ctx) => {
      res.json(ctx.rooms.participation(ctx.rooms.get(req.params.id), ctx.auth));
    }));
    app.post('/api/netplay/rooms/:id/requests/:request/decision', json({ limit: '4kb', strict: true }), route(async (req, res, ctx) => {
      rate(ctx.ip); if (typeof req.body?.approve !== 'boolean') throw new RoomError('DECISION', 'Choose allow or deny.');
      ctx.rooms.decide(ctx.rooms.get(req.params.id), ctx.auth, req.params.request, req.body.approve);
      await ctx.admission.revalidate(); res.json({ success: true });
    }));
    app.post('/api/netplay/rooms/:id/end', json({ limit: '4kb', strict: true }), route((req, res, ctx) => {
      ctx.rooms.end(ctx.rooms.get(req.params.id), ctx.auth); disconnectRoom(req.params.id); res.json({ success: true });
    }, true));
    app.post('/api/netplay/rooms/:id/leave', json({ limit: '4kb', strict: true }), route(async (req, res, ctx) => {
      const participantId = ctx.rooms.leave(ctx.rooms.get(req.params.id), ctx.auth);
      if (!ctx.rooms.get(req.params.id)) disconnectRoom(req.params.id);
      else for (const client of clients) {
        if (client.roomId === req.params.id && client.participantId === participantId) client.ws.close(1000, 'Player left');
      }
      await ctx.admission.revalidate(); res.json({ success: true });
    }, true));
    app.post('/api/netplay/rooms/:id/participants/:participant/renew', json({ limit: '4kb', strict: true }), route(async (req, res, ctx) => {
      rate(ctx.ip);
      const fresh = Object.assign(Object.create(Object.getPrototypeOf(req)), req,
        { method: 'GET', accountAuth: undefined, headers: { ...req.headers } });
      try {
        const connections = await ctx.admission.renew(fresh, req.params.id, req.params.participant);
        res.json({ connections });
      } catch { throw new RoomError('RENEWAL_DENIED', 'Netplay access could not be renewed.', 403); }
    }, true));
  }
  function attach(listener) {
    listener.on('upgrade', async (req, socket, head) => {
      let url; try { url = new URL(req.url, 'http://internal'); } catch { socket.destroy(); return; }
      if (!url.pathname.startsWith('/api/netplay/')) { if (listener.listenerCount('upgrade') === 1) socket.destroy(); return; }
      const match = /^\/api\/netplay\/rooms\/([a-zA-Z0-9_-]{1,96})\/participants\/([a-zA-Z0-9_-]{1,96})\/relay$/.exec(url.pathname);
      if (upgrades >= 32) { socket.destroy(); return; }
      upgrades += 1;
      try {
        if (!match || url.search || req.headers['sec-websocket-protocol'] !== 'binary' || !acceptingPlayers()) throw new Error('Invalid upgrade');
        req.get = name => req.headers[String(name).toLowerCase()];
        const ctx = ready();
        const identity = await ctx.admission.authorize(req, match[1], match[2]); rate(identity.ip);
        socketServer ||= new WebSocketServer({ noServer: true, maxPayload: LIMIT, perMessageDeflate: false, handleProtocols: () => 'binary' });
        socketServer.handleUpgrade(req, socket, head, ws => {
          ws.pause();
          void ctx.admission.admitSocket(ws, req, match[1], (peer, admission) => {
            const room = ctx.rooms.get(match[1]); if (!room) throw new Error('Room ended');
            const token = issueRelayTicket(fs.readFileSync(path.join(configDir, 'netplay-relay.key')), admission);
            const upstream = new WebSocket('ws://emuhub-netplay-relay:8787/relay', 'binary', {
              headers: { Authorization: `Bearer ${token}` }, maxPayload: LIMIT, perMessageDeflate: false, handshakeTimeout: 5000 });
            const client = { ws: peer, roomId: room.id, participantId: match[2] }; clients.add(client);
            const pending = []; let pendingBytes = 0; let closed = false;
            const budget = new TrafficBudget();
            const stopHeartbeat = heartbeat(peer);
            ctx.rooms.connected(room, match[2]);
            const close = () => { if (closed) return; closed = true; pending.length = 0; stopHeartbeat();
              clients.delete(client); ctx.rooms.disconnected(room, match[2]); peer.close(1001, 'Connection ended'); upstream.close(); };
            const send = (destination, bytes) => {
              if (destination.readyState !== 1 || destination.bufferedAmount + bytes.length > LIMIT) { close(); return; }
              destination.send(bytes, { binary: true }, error => { if (error) close(); });
            };
            peer.on('message', (bytes, binary) => {
              if (closed || peer.readyState !== 1) return;
              if (!binary || bytes.length > LIMIT) { close(); return; }
              if (!budget.accept(bytes.length)) { close(); return; }
              if (upstream.readyState === 0) {
                if ((pendingBytes += bytes.length) > LIMIT) close(); else pending.push(bytes);
              } else send(upstream, bytes);
            });
            upstream.on('open', () => { for (const bytes of pending) send(upstream, bytes); pending.length = 0; pendingBytes = 0; });
            upstream.on('message', (bytes, binary) => {
              if (!binary || bytes.length > LIMIT) { close(); return; }
              if (admission.role === 'host' && bytes.length === 16 && bytes.readUInt32BE(0) === 0x52415453) room.nativeSession = bytes.subarray(4).toString('base64');
              send(peer, bytes);
            });
            peer.on('close', close); peer.on('error', close); upstream.on('close', close); upstream.on('error', close);
          }, match[2]).finally(() => { if (ws.readyState === 1) ws.resume(); });
        });
      } catch { if (!socket.destroyed) socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); }
      finally { upgrades -= 1; }
    });
    listener.on('close', () => { state?.admission.close(); socketServer?.close(); });
  }
  return { mount, attach };
}
