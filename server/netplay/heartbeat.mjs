// Keep reverse proxies from expiring idle host-control tunnels. WebSocket
// ping/pong frames never enter the native RetroArch gameplay stream.
export function heartbeat(ws, intervalMs = 20000) {
  let alive = true;
  const pong = () => { alive = true; };
  ws.on('pong', pong);
  const timer = setInterval(() => {
    if (ws.readyState !== 1 || !alive) { ws.terminate(); return; }
    alive = false; ws.ping();
  }, intervalMs);
  timer.unref?.();
  const stop = () => { clearInterval(timer); ws.off('pong', pong); };
  ws.once('close', stop); return stop;
}
