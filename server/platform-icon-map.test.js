'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');

test('native console icons are mapped and bundled as 32x32 PNGs', () => {
  const map = fs.readFileSync(path.join(root, 'src/config/platformIcons.ts'), 'utf8');
  for (const systemId of ['switch', 'switch2', 'xbox360']) {
    assert.match(map, new RegExp(`'${systemId}'`));
    const image = fs.readFileSync(path.join(root, 'public/default-theme/icons', `${systemId}.png`));
    assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(image.readUInt32BE(16), 32);
    assert.equal(image.readUInt32BE(20), 32);
  }
});
