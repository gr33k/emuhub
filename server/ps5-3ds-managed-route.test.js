'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fileEtag } = require('./ps5-ps3-manifest');
const { registerPs5Managed3DSRoutes } = require('./ps5-3ds-managed-content');

let express;
try { express = require('express'); } catch {}

test('LAN-only managed content supports exact revision and byte ranges', { skip: !express }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5-3ds-route-'));
  const file = path.join(root, 'test.cci');
  fs.writeFileSync(file, Buffer.from('0123456789abcdef'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const revision = 'b'.repeat(64);
  const etag = fileEtag(fs.statSync(file));
  const service = { get: async (key) => ({
    version: 1, key, revision, filename: 'test.cci', bytes: 16, etag, sourcePath: file,
  }) };
  const app = express();
  const lan = { cidr: '127.0.0.0/8', expectedHost: '' };
  registerPs5Managed3DSRoutes(app, service, lan);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/ps5-3ds-managed/Test%20Game`;
  lan.expectedHost = `127.0.0.1:${server.address().port}`;
  const headers = {};

  const metadataResponse = await fetch(base, { headers });
  assert.equal(metadataResponse.status, 200);
  const metadata = await metadataResponse.json();
  assert.equal(metadata.revision, revision);
  assert.equal(metadata.etag, etag);
  assert.equal(metadata.bytes, 16);
  assert.equal('sourcePath' in metadata, false);

  const range = await fetch(`${base}/content?revision=${revision}`, {
    headers: { ...headers, Range: 'bytes=4-7' },
  });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get('content-range'), 'bytes 4-7/16');
  assert.equal(range.headers.get('etag'), etag);
  assert.equal(await range.text(), '4567');

  const resumed = await fetch(`${base}/content?revision=${revision}`, {
    headers: { ...headers, Range: 'bytes=8-11', 'If-Range': etag },
  });
  assert.equal(resumed.status, 206);
  assert.equal(await resumed.text(), '89ab');
  const invalidRange = await fetch(`${base}/content?revision=${revision}`, {
    headers: { ...headers, Range: 'bytes=99-' },
  });
  assert.equal(invalidRange.status, 416);
  assert.equal(invalidRange.headers.get('content-range'), 'bytes */16');

  const stale = await fetch(`${base}/content?revision=${'a'.repeat(64)}`, { headers });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, 'PS5_3DS_REVISION_STALE');
  const missing = await fetch(`${base}/content`, { headers });
  assert.equal(missing.status, 400);
  const wrongHostStatus = await new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port: server.address().port,
      path: '/api/ps5-3ds-managed/Test%20Game', headers: { Host: 'public.example' } }, (response) => {
      response.resume();
      response.once('end', () => resolve(response.statusCode));
    }).once('error', reject);
  });
  assert.equal(wrongHostStatus, 404);
  const forwarded = await fetch(base, { headers: { ...headers, 'X-Forwarded-For': '127.0.0.1' } });
  assert.equal(forwarded.status, 404);
});
