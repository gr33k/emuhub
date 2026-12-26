const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { keyPath, keyStatus, storeKeyFile, validateKeyFile } = require('./switch-keys');

test('stores valid Switch keys privately and reports presence without contents', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'switch-keys-'));
  try {
    assert.deepEqual(keyStatus(dir), { 'prod.keys': false, 'title.keys': false });
    const content = Buffer.from('header_key = aabbccddeeff00112233445566778899\n');
    storeKeyFile(dir, 'prod.keys', content);
    assert.deepEqual(keyStatus(dir), { 'prod.keys': true, 'title.keys': false });
    assert.equal(fs.statSync(keyPath(dir, 'prod.keys')).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.dirname(keyPath(dir, 'prod.keys'))).mode & 0o777, 0o700);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('rejects unexpected names, oversize and malformed files', () => {
  assert.throws(() => keyPath('/tmp', '../prod.keys'), RangeError);
  assert.throws(() => validateKeyFile('prod.keys', Buffer.alloc(128 * 1024 + 1)), RangeError);
  assert.throws(() => validateKeyFile('prod.keys', Buffer.from('not a key file with enough bytes\n')), RangeError);
});
