import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { WebSocketServer } from 'ws';
import { NativeRelay } from './native-relay.mjs';
import { createRelayTicketVerifier } from './relay-ticket.mjs';

process.title = 'EmuHub-Netplay';

const verify = createRelayTicketVerifier(readFileSync(process.env.NETPLAY_RELAY_KEY_FILE || '/run/secrets/netplay-relay.key'));
const relay = new NativeRelay({ maxRooms: 8, maxGuests: 3 });
const sockets = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024, perMessageDeflate: false });
const server = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') res.writeHead(200).end('ok');
  else res.writeHead(404).end();
});
server.on('upgrade', (req, socket, head) => {
  const admission = req.method === 'GET' && req.url === '/relay' && !req.headers.origin &&
    relay.connections.size < 64 && verify(String(req.headers.authorization || '').replace(/^Bearer /, ''));
  if (!admission) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
  sockets.handleUpgrade(req, socket, head, ws => relay.attach(ws, admission));
});
// This port is internal to Docker only. The public browser never connects here.
server.listen(8787, '0.0.0.0');
function stop() { relay.close(); sockets.close(); server.close(); }
process.on('SIGTERM', stop); process.on('SIGINT', stop);
