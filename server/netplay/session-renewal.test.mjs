import test from 'node:test';
import assert from 'node:assert/strict';
import { isTemporaryRenewalFailure, renewWithRetry, refreshSessionAccess } from './session-renewal.mjs';

test('temporary renewal timeout retries with bounded delays then succeeds', async () => {
  let attempts = 0; const delays = [];
  const result = await renewWithRetry(async () => {
    if (++attempts < 3) throw Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    return { connections: 2 };
  }, { sleep: async ms => delays.push(ms) });
  assert.deepEqual(result, { connections: 2 });
  assert.deepEqual(delays, [2000, 5000]);
  assert.equal(attempts, 3);
});

test('authorization denial never retries even when its text resembles a timeout', async () => {
  for (const status of [400, 401, 403, 404, 409]) {
    let attempts = 0;
    await assert.rejects(renewWithRetry(async () => {
      attempts++; throw Object.assign(new TypeError('timed out'), { status });
    }, { sleep: async () => assert.fail('must not retry') }));
    assert.equal(attempts, 1);
  }
});

test('transient server failure stops after three attempts', async () => {
  let attempts = 0;
  await assert.rejects(renewWithRetry(async () => {
    attempts++; throw Object.assign(new Error('unavailable'), { status: 503 });
  }, { sleep: async () => {} }), { status: 503 });
  assert.equal(attempts, 3);
});

test('ending the session cancels further renewal attempts', async () => {
  let stopped = false; let attempts = 0;
  await renewWithRetry(async () => {
    attempts++; throw new TypeError('network failure');
  }, { sleep: async () => { stopped = true; }, shouldStop: () => stopped });
  assert.equal(attempts, 1);
});

test('only explicit transient statuses and transport failures are retryable', () => {
  for (const status of [408, 429, 500, 502, 503, 504]) assert.equal(isTemporaryRenewalFailure({ status }), true);
  assert.equal(isTemporaryRenewalFailure(new TypeError('fetch failed')), true);
  assert.equal(isTemporaryRenewalFailure(new SyntaxError('bad JSON')), false);
  assert.equal(isTemporaryRenewalFailure(new Error('unknown failure')), false);
});

test('account refresh finishes before authenticated room access under the shared lock', async () => {
  const calls = [];
  await refreshSessionAccess({
    locks: { request: async (name, options, action) => {
      assert.equal(name, 'emuhub-netplay-session'); assert.ok(options.signal);
      calls.push('lock'); await action(); calls.push('unlock');
    } },
    fetchSession: async (url, options) => {
      assert.equal(url, '/api/remote/auth/refresh');
      assert.equal(options.credentials, 'same-origin'); assert.equal(options.method, 'POST');
      calls.push('refresh'); return { ok: true, body: { cancel: async () => calls.push('body') } };
    },
    afterRefresh: async () => calls.push('room'),
  });
  assert.deepEqual(calls, ['lock', 'refresh', 'body', 'room', 'unlock']);
});

test('revoked login never reaches room access or retries', async () => {
  let attempts = 0;
  await assert.rejects(refreshSessionAccess({ locks: null,
    fetchSession: async () => { attempts++; return { ok: false, status: 401 }; },
    afterRefresh: async () => assert.fail('revoked login must not access room'),
    sleep: async () => assert.fail('authorization denial must not retry'),
  }), { status: 401 });
  assert.equal(attempts, 1);
});

test('transport timeout can recover before room access', async () => {
  let attempts = 0; let roomCalls = 0;
  await refreshSessionAccess({ locks: null,
    fetchSession: async () => {
      if (++attempts === 1) throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
      return { ok: true };
    }, afterRefresh: async () => roomCalls++, sleep: async () => {},
  });
  assert.equal(attempts, 2); assert.equal(roomCalls, 1);
});
