'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const functionStart = serverSource.indexOf('function prettifyRemoteGameTitle(');
const functionEnd = serverSource.indexOf('\nfunction encodeRemoteSimpleLaunchProfile(', functionStart);
assert.ok(functionStart >= 0 && functionEnd > functionStart, 'remote title normalizer was not found');

const context = {};
vm.runInNewContext(serverSource.slice(functionStart, functionEnd), context);
const prettify = context.prettifyRemoteGameTitle;
assert.equal(typeof prettify, 'function');

const ps2DisplayTitle = (rawTitle, fallbackKey) => prettify(rawTitle, fallbackKey)
  .replace(/\s+(?:PS2|PlayStation\s*2)$/i, '')
  .trim();

assert.equal(
  ps2DisplayTitle('Gran.Turismo.3.A.Spec.PS2', 'Gran.Turismo.3.ASpec.PS2'),
  'Gran Turismo 3 A Spec',
);
assert.equal(
  ps2DisplayTitle('Gran.Turismo.4.PS2', 'Gran.Turismo.4.PS2'),
  'Gran Turismo 4',
);
assert.equal(
  ps2DisplayTitle('Gran Turismo.4.PS2', 'GranTurismo.4.PS2'),
  'Gran Turismo 4',
);
assert.equal(
  ps2DisplayTitle('Driver.3.PS2', 'Driver.3.PS2'),
  'Driver 3',
);
assert.equal(prettify('Mr. Driller', 'mr-driller'), 'Mr. Driller');

console.log('remote game title normalization tests passed');
