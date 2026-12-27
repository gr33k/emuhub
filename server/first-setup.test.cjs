const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const { validSetupLink, terminalProof } = require('./first-setup.cjs');

const token = randomBytes(32).toString('hex');
const now = Date.now();
const digest = link => createHash('sha256').update(link).digest('hex');
test('builder proof is bound to its verifier, including the one-hour deadline', () => {
  const proof = 'b.' + (now + 3600000) + '.' + randomBytes(32).toString('hex');
  const hash = digest(proof);
  assert.ok(validSetupLink(proof, token, hash, now));
  for (const invalid of [undefined, {}, [], '', hash, 'b.' + (now + 3600000) + '.' + hash, proof + '.', proof.replace('b.', 't.')]) {
    assert.equal(validSetupLink(invalid, token, hash, now), false);
  }
  for (const other of [undefined, '', digest('other'), token]) assert.equal(validSetupLink(proof, token, other, now), false);
  assert.equal(validSetupLink(proof, token, hash, now + 3600000), false);
  assert.equal(validSetupLink(proof, token, hash, now - 1), false);
});
test('terminal proof needs local token, original deadline and a 15 minute window', () => {
  const proof = terminalProof(token, now + 900000);
  assert.ok(validSetupLink(proof, token, undefined, now));
  assert.equal(validSetupLink(proof, digest('other'), undefined, now), false);
  assert.equal(validSetupLink(proof.replace(now + 900000, now + 800000), token, undefined, now), false);
  assert.equal(validSetupLink(proof, token, undefined, now + 900000), false);
  assert.equal(validSetupLink(proof, token, undefined, now - 1), false);
});
