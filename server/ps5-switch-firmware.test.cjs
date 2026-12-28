'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { Writable, Readable } = require('node:stream');
const { storeFirmware } = require('./switch-firmware');
const { mountFirmware, mountFirmwareAdmin } = require('./ps5-switch-firmware.cjs');

const id = 'abcd1234-1234-5678-1234-000000009999';
const name = '1'.repeat(32);
const first = name + '.nca';
const second = '2'.repeat(32) + '.cnmt.nca';
const data = [Buffer.alloc(524288, 1), Buffer.alloc(1048576, 2)];
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// ZIP with a deflated file and a stored one. All bytes are synthetic.
function archive(names, payloads = data) {
  const locals = [], central = [];
  let offset = 0;
  names.forEach((key, i) => {
    const filename = Buffer.from(key);
    const raw = payloads[i];
    const packed = i ? raw : zlib.deflateRawSync(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(i ? 0 : 8, 8);
    local.writeUInt32LE(zlib.crc32(raw), 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(filename.length, 26);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50);
    local.copy(header, 6, 4, 30);
    header.writeUInt32LE(offset, 42);
    central.push(header, filename);
    locals.push(local, filename, packed);
    offset += local.length + filename.length + packed.length;
  });
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(names.length, 8);
  end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(Buffer.concat(central).length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...central, end]);
}

function fixture(t) {
  const previous = process.env.NATIVE_GUEST_LAN_CIDR;
  process.env.NATIVE_GUEST_LAN_CIDR = '127.0.0.0/8';
  t.after(() => {
    if (previous == null) delete process.env.NATIVE_GUEST_LAN_CIDR;
    else process.env.NATIVE_GUEST_LAN_CIDR = previous;
  });
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ps5-firmware-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const routes = {};
  const server = { get(route, fn) { routes[route.split('/').pop()] = fn; }, put(_, fn) { routes.approve = fn; } };
  const device = { id, name: 'Test PS5', clientId: 'ps5-native', platform: 'ps5' };
  const auth = { device, authSource: 'bearer', payload: { pairId: id, clientId: 'ps5-native', authOrigin: 'lan_pair' },
    user: { status: 'active', id: 'test' } };
  mountFirmwareAdmin(server, { configDir: dir, devices: () => [device],
    requireAdminAccount(req, res) { if (req.admin) return true; res.status(403).end(); return false; } });
  mountFirmware(server, { configDir: dir, authenticatePaired: () => auth });
  async function call(route, changes = {}) {
    const headers = { authorization: 'Bearer fixture', 'x-emuhub-client': 'ps5-native', ...changes.extra };
    const req = { params: { id }, method: 'GET', socket: { encrypted: true, remoteAddress: '127.0.0.1' },
      originalUrl: '/file', ...changes, headers, get: k => headers[k.toLowerCase()] };
    const parts = [];
    const res = new Writable({write(chunk, _, cb) { parts.push(chunk); cb(); }});
    Object.assign(res, { code: 200, set(key, value) { this[key] = value; }, removeHeader(k) { delete this[k]; },
      status(code) { this.code = code; return this; }, json(body) { this.body = body; this.end(); } });
    await routes[route](req, res);
    assert.match(res['Cache-Control'], /private, no-store/);
    res.bytes = Buffer.concat(parts);
    return res;
  }
  const approve = allowed => call('approve', { admin: true, body: { allowed } });
  const get = (digest, query = '') => call(':digest', { params: { digest }, originalUrl: '/file' + query });
  const upload = (buf, version = '22.5.0') => storeFirmware(Readable.from([buf]), dir, buf.length, version);
  return { dir, auth, device, call, approve, get, upload };
}

test('only Admin can grant or revoke one paired PS5; direct TLS is mandatory', async t => {
  const { auth, device, call, approve } = fixture(t);
  assert.equal((await call('ps5')).code, 403);
  assert.equal((await call('approve', { body: { allowed: true } })).code, 403);
  assert.equal((await call('approve', { admin:true, params:{id:'../other'}, body:{ allowed:true } })).code,404);
  assert.equal((await call('manifest')).code, 403);
  assert.equal((await approve(true)).body.allowed, true);
  assert.equal((await call('ps5', { admin:true })).body.devices[0].allowed, true);
  for (const extra of [{ authorization: '' }, { 'x-forwarded-for': '127.0.0.1' }, { 'x-emuhub-client':'web' }])
    assert.equal((await call('manifest', { extra })).code, 403);
  assert.equal((await call('manifest', { socket:{ encrypted:false, remoteAddress:'127.0.0.1' } })).code,403);
  assert.equal((await call('manifest')).code,404);
  auth.payload.pairId = crypto.randomUUID();
  assert.equal((await call('manifest')).code,403);
  auth.payload.pairId = id;
  device.revokedAt = 1;
  assert.equal((await call('manifest')).code,403);
  assert.equal((await call('ps5', { admin:true })).body.devices.length,0);
});

test('fresh upload serves both member types, exact lengths, digest and bounded slices', async t => {
  const { call, get, approve, upload } = fixture(t);
  await approve(true);
  await upload(archive(['contents/' + second, first]));
  const hashes = data.map(sha);
  const result = await call('manifest');
  assert.equal(result.code,200);
  assert.deepEqual(result.body, { version:1, systemId:'switch', firmwareVersion:'22.5.0',
    files:[{name:first,size:data[1].length,sha256:hashes[1]}, {name:second,size:data[0].length,sha256:hashes[0]}] });
  for (const [i,digest] of hashes.entries()) {
    const all = await get(digest);
    assert.equal(all['Content-Type'], 'application/octet-stream');
    assert.equal(all['Content-Length'], String(data[i].length));
    assert.equal(sha(all.bytes),digest);
    const slice = await get(digest,'?offset=8&length=32');
    assert.equal(slice.bytes.length,32);
    assert.deepEqual(slice.bytes,data[i].subarray(8,40));
  }
  for (const q of ['?offset=0','?length=1&offset=-1','?offset=1&length=0','?offset=0&length=8388609',
    '?offset=524288&length=1','?offset=0&length=1&length=2']) assert.equal((await get(hashes[0],q)).code,400);
  assert.equal((await get('0'.repeat(64))).code,404);
  await approve(false);
  assert.equal((await get(hashes[0])).code,403);
});

test('indexes a console-sized directory and reads every member without losing the suffix', async t => {
  const { call, upload, get, approve } = fixture(t);
  await approve(true);
  const names = Array.from({ length: 223 }, (_, i) =>
    (223 - i).toString(16).padStart(32, '0') + (i < 110 ? '.nca' : '.cnmt.nca'));
  const buffers = names.map((_, i) => Buffer.alloc(8192, i));
  await upload(archive(names, buffers));
  const [a, b] = await Promise.all([call('manifest'), call('manifest')]);
  assert.equal(a.code, 200);
  assert.deepEqual(a.body, b.body);
  assert.deepEqual(a.body.files.map(f => f.name), [...names].sort());
  for (const { name, sha256, size } of a.body.files) {
    const file = await get(sha256);
    assert.equal(file.code, 200);
    assert.equal(file.bytes.length, size);
    assert.deepEqual(file.bytes, buffers[names.indexOf(name)]);
  }
});

test('rejects wrong member type, duplicate IDs, inconsistent local names and damaged bytes', async t => {
  const { call, upload, approve } = fixture(t);
  await approve(true);
  const wrongName = archive([first, second]);
  wrongName[30] = 51;
  const broken = archive([first, second]);
  broken[3000] ^= 1;
  for (const bytes of [archive([first,'other.txt']),archive([first,name+'.cnmt.nca']),wrongName,broken]) {
    await upload(bytes, null);
    assert.equal((await call('manifest')).code,503);
  }
});

test('an updated upload invalidates stale downloads and never reuses an old manifest', async t => {
  const { call, upload, get, approve } = fixture(t);
  await approve(true);
  await upload(archive([first,second]), null);
  assert.equal((await call('manifest')).body.firmwareVersion,null);
  await upload(archive([first,second],[Buffer.alloc(1048576,9),data[1]]));
  assert.equal((await get(sha(data[0]))).code,404);
  assert.equal((await call('manifest')).body.firmwareVersion,'22.5.0');
  assert.equal((await get(sha(data[0]))).code,404);
});
