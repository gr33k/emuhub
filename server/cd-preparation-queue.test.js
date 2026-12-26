const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const { createCdPreparationQueue } = require('./cd-preparation-queue');

function fakeWorker() {
  const child = new EventEmitter();
  child.messages = [];
  child.send = (message) => child.messages.push(message);
  child.kill = () => child.emit('exit', 1);
  return child;
}

test('serializes different discs and shares same-disc preparation', async () => {
  const child = fakeWorker();
  const queue = createCdPreparationQueue({ workerFile: 'unused', spawnWorker: () => child, maxJobs: 2 });
  const firstInput = { systemId: 'segaCD', rawKey: 'first', wantsDirectChd: false };
  const first = queue.prepare(firstInput);
  assert.equal(queue.prepare(firstInput), first);
  const second = queue.prepare({ ...firstInput, rawKey: 'second' });
  await assert.rejects(queue.prepare({ ...firstInput, rawKey: 'third' }), /queue is full/);
  child.emit('message', { type: 'ready' });
  assert.equal(child.messages.length, 1);
  child.emit('message', { type: 'result', id: child.messages[0].id, result: { normalized: '/data/first.zip' } });
  assert.equal((await first).normalized, '/data/first.zip');
  assert.equal(child.messages.length, 2);
  child.emit('message', { type: 'result', id: child.messages[1].id, result: { normalized: '/data/second.zip' } });
  assert.equal((await second).normalized, '/data/second.zip');
});

test('fails pending work when the worker exits', async () => {
  const child = fakeWorker();
  const queue = createCdPreparationQueue({ workerFile: 'unused', spawnWorker: () => child });
  const first = queue.prepare({ systemId: 'cdi', rawKey: 'first', wantsDirectChd: true });
  const second = queue.prepare({ systemId: 'cdi', rawKey: 'second', wantsDirectChd: true });
  child.emit('message', { type: 'ready' });
  child.emit('exit', 1);
  await assert.rejects(first, /worker exited/);
  await assert.rejects(second, /worker exited/);
});
