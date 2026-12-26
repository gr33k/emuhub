import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { heartbeat } from './heartbeat.mjs';

test('idle tunnels ping, missed pongs terminate, and close releases the timer', context => {
  context.mock.timers.enable({ apis: ['setInterval'] });
  const ws = new EventEmitter(); ws.readyState = 1; let pings = 0; let closed = 0;
  ws.ping = () => { pings++; }; ws.terminate = () => { closed++; ws.readyState = 3; ws.emit('close'); };
  heartbeat(ws);
  context.mock.timers.tick(20000); assert.equal(pings, 1);
  ws.emit('pong'); context.mock.timers.tick(20000); assert.equal(pings, 2);
  context.mock.timers.tick(20000); assert.equal(closed, 1);
  context.mock.timers.tick(60000); assert.equal(closed, 1); assert.equal(pings, 2);
});
