'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const {
  getCompiledScreenScraperDeveloperCredentials,
} = require('./screenscraper-developer-credentials');

const repoRoot = path.resolve(__dirname, '..');
const embedderSource = path.join(__dirname, 'screenscraper-credential-embedder.c');
const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const backfillSource = fs.readFileSync(
  path.join(repoRoot, 'scripts', 'backfill_authentic_media.mjs'),
  'utf8',
);
const dockerfileSource = fs.readFileSync(path.join(repoRoot, 'Dockerfile'), 'utf8');
const composeSource = fs.readFileSync(path.join(repoRoot, 'docker-compose.yml'), 'utf8');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options });
  assert.equal(result.status, 0, `${command} failed: ${result.stderr || result.stdout}`);
  return result;
}

test('native credential helper round-trips secrets without embedding their plaintext', (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ss-credentials-'));
  t.after(() => fs.rmSync(tempDir, { recursive: true, force: true }));
  const secrets = {
    devId: 'developer-fixture-731',
    devPass: 'password-fixture-928-not-plaintext',
    softname: 'EmuHubFixture',
  };
  const secretPaths = Object.fromEntries(Object.entries(secrets).map(([name, value]) => {
    const secretPath = path.join(tempDir, name);
    fs.writeFileSync(secretPath, `${value}\n`, { mode: 0o600 });
    return [name, secretPath];
  }));
  const embedder = path.join(tempDir, 'embedder');
  const generatedSource = path.join(tempDir, 'generated.c');
  const helper = path.join(tempDir, 'helper');

  run('cc', ['-O2', embedderSource, '-o', embedder]);
  run(embedder, [secretPaths.devId, secretPaths.devPass, secretPaths.softname, generatedSource]);
  run('cc', ['-Os', generatedSource, '-o', helper]);
  run(embedder, ['--verify', secretPaths.devId, secretPaths.devPass, secretPaths.softname, helper]);

  const first = fs.readFileSync(generatedSource);
  run(embedder, [secretPaths.devId, secretPaths.devPass, secretPaths.softname, generatedSource]);
  assert.ok(!first.equals(fs.readFileSync(generatedSource)), 'each build needs fresh masking');
  assert.match(first.toString(), /payload\[6144\]/);
  const file = path.join(tempDir, 'redirected');
  const fd = fs.openSync(file, 'wx', 0o600);
  try {
    for (const stdio of [['ignore', 'pipe', 'pipe'], ['ignore', 'pipe', 'pipe', fd]]) {
      const direct = spawnSync(helper, [], { stdio });
      assert.equal(direct.status, 1);
      assert.equal(direct.stdout.length + direct.stderr.length, 0);
    }
    assert.equal(fs.statSync(file).size, 0);
  } finally {
    fs.closeSync(fd);
  }

  const binary = fs.readFileSync(helper);
  for (const value of Object.values(secrets)) {
    assert.equal(binary.includes(Buffer.from(value)), false, `compiled helper exposed ${value}`);
  }
  assert.deepEqual(
    getCompiledScreenScraperDeveloperCredentials({ helperPath: helper, useCache: false }),
    secrets,
  );
});

test('backend rejects persisted developer credentials and Docker uses BuildKit secrets', () => {
  assert.doesNotMatch(serverSource, /persisted\.(?:devId|devPass)/);
  assert.doesNotMatch(serverSource, /existingSs\.(?:devId|devPass)/);
  assert.doesNotMatch(serverSource, /process\.env\.(?:SCREENSCRAPER|SS)_DEV/);
  assert.doesNotMatch(backfillSource, /process\.env\.(?:SCREENSCRAPER|SS)_DEV/);
  assert.match(serverSource, /getCompiledScreenScraperDeveloperCredentials\(\)/);
  assert.match(dockerfileSource, /--mount=type=secret,id=screenscraper_dev_id/);
  assert.match(dockerfileSource, /--mount=type=tmpfs,target=\/tmp\/screenscraper-build/);
  assert.match(dockerfileSource, /screenscraper-credential-embedder --verify/);
  assert.doesNotMatch(dockerfileSource, /ARG SCREENSCRAPER|ENV SCREENSCRAPER/);
  assert.match(composeSource, /screenscraper_dev_id:[\s\S]*SCREENSCRAPER_DEV_ID_FILE/);
  assert.match(composeSource, /screenscraper_dev_pass:[\s\S]*SCREENSCRAPER_DEV_PASS_FILE/);
});
