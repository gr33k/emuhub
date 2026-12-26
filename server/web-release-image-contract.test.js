'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdtempSync, mkdirSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { validateReference, validateImage, verifyPayload } = require('../scripts/release/web-release-image-contract.cjs');

const digest = 'sha256:' + 'a'.repeat(64);
const id = 'sha256:' + 'b'.repeat(64);
const revision = 'c'.repeat(40);
const ref = 'owner/emuhub@' + digest;
const credentials = { devId: 'fixture-developer-id', devPass: 'fixture-developer-password', softname: 'EmuHub' };
function image() {
  return [{ Id: id, Os: 'linux', Architecture: 'amd64',
    RepoDigests: [ref],
    Config: { Labels: { 'org.emuhub.release': 'web-admin-beta', 'org.opencontainers.image.revision': revision },
      Env: ['FRONTEND_PORT=80'] } }];
}
const validate = (value, imageRef = ref) => validateImage(JSON.stringify(value), imageRef, revision);

test('requires the review commit and an immutable namespaced repository digest', () => {
  assert.doesNotThrow(() => validateReference(ref, revision));
  assert.doesNotThrow(() => validateReference('localhost:5000/ns/emuhub@' + digest, revision));
  for (const bad of ['owner/emuhub:beta', 'emuhub@' + digest, 'https://' + ref, '--' + ref, ref + '\n', ref + '\nignored']) {
    assert.throws(() => validateReference(bad, revision), /immutable sha256 digest/);
  }
  assert.throws(() => validateReference(ref, 'main'), /complete reviewed Git commit/);
  assert.throws(() => validateReference(ref, revision + '\n'), /complete reviewed Git commit/);
});

test('accepts only the pulled identity and exact revision, not a digest in another namespace', () => {
  assert.equal(validate(image()), id);
  assert.equal(validate(image(), 'docker.io/' + ref), id);
  assert.throws(() => validate(image(), 'other/emuhub@' + digest), /digest was not pulled locally/);
  const old = image();
  old[0].Config.Labels['org.opencontainers.image.revision'] = 'd'.repeat(40);
  assert.throws(() => validate(old), /revision does not match/);
  const noRepoDigest = image();
  noRepoDigest[0].RepoDigests = [];
  assert.throws(() => validate(noRepoDigest), /digest was not pulled locally/);
});

test('refuses old local images, QA labels and a baked user credential without printing the value', () => {
  const old = image();
  delete old[0].Config.Labels;
  assert.throws(() => validate(old), /unlabeled, QA, or operator/);
  const qa = image();
  qa[0].Config.Labels['org.emuhub.release'] = 'qa-only-nonfunctional-provider-fixture';
  assert.throws(() => validate(qa), /unlabeled, QA, or operator/);
  const dirty = image();
  dirty[0].Config.Env.push('IGDB_CLIENT_SECRET=fixture-value-should-not-leak');
  assert.throws(() => validate(dirty), { message: 'An account or provider setting was baked into the image environment.' });
});

test('checks file bytes in the image and refuses a relabeled QA helper', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'web-release-image-contract-'));
  try {
    const target = 'server/server.js';
    const bytes = 'const entryPoint = "release fixture";\n';
    const expected = { [target]: createHash('sha256').update(bytes).digest('hex') };
    mkdirSync(path.join(root, 'server'));
    writeFileSync(path.join(root, target), bytes);
    assert.doesNotThrow(() => verifyPayload(root, expected, credentials));
    assert.throws(() => verifyPayload(root, expected, { ...credentials, devId: 'emuhub-nonfunctional-qa-dev_id-abc' }),
      /missing a real developer identity or contains a QA fixture/);
    assert.throws(() => verifyPayload(root, expected, { ...credentials, softname: '' }), /provider helper/);
    writeFileSync(path.join(root, target), 'live-only overlay\n');
    assert.throws(() => verifyPayload(root, expected, credentials), /Packaged file differs/);
    assert.throws(() => verifyPayload(root, { 'server/../../file': expected[target] }, credentials),
      /Unexpected packaged-file verification path/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
