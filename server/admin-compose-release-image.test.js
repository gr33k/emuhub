'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const start = source.indexOf('function emitEnvLine(');
const end = source.indexOf("mgmt.get('/api/admin/network/lan-certificate'", start);
assert.ok(start >= 0 && end > start);

function generate(query = {}) {
  let handler;
  const env = {
    mgmt: { get(route, call) { assert.equal(route, '/api/admin/generate-compose'); handler = call; } },
    parseExistingCompose: () => ({
      activeIds: new Set(['nes']),
      volumes: { _config: './config', _data: './data', nes: './roms/nes' },
      env: { FRONTEND_PORT: '80', MANAGEMENT_PORT: '3000' },
      customEnv: {}, volumesCommented: {}, customVolumes: [], ports: { frontend: '8080', management: '3001' },
    }),
    SYSTEM_CATEGORIES: { nintendo: { label: 'Nintendo', ids: ['nes'] } },
    COMPOSE_SYSTEM_META: { nes: { host: '/path/to/roms/NES' } },
    EXTRA_CORE_SYSTEM_MAP: {}, hasRomsOnDisk: () => false,
    normalizeComposeHostPath: (_, host) => host,
    normalizeLanHttpsHosts: () => [],
    loadPersistedAppSettings: () => ({}),
    resolveGeneratedTrustedProxyIps: () => '',
    process: { env: {} },
  };
  vm.runInNewContext(source.slice(start, end), env);
  const response = {
    statusCode: 200, headers: new Map(),
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers.set(name, value); },
    send(body) { this.body = body; },
    json(body) { this.body = body; },
  };
  handler({ query }, response);
  return response;
}

test('both Compose services use the reviewed image, retaining mode and ROM mounts', () => {
  for (const image of [
    'publisher/emuhub:0.1.0-beta.1',
    `registry.example:5000/emuhub/server@sha256:${'a'.repeat(64)}`,
    `publisher/emuhub:stable@sha256:${'b'.repeat(64)}`,
  ]) {
    const response = generate({ image });
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers.get('Content-Type'), 'text/plain');
    assert.equal(response.body.split('\n').filter(line => line === `    image: "${image}"`).length, 2);
    assert.doesNotMatch(response.body, /^\s*build:/m);
    assert.match(response.body, /SERVER_MODE: frontend/);
    assert.match(response.body, /SERVER_MODE: management/);
    assert.match(response.body, /\.\/roms\/nes:\/roms\/nes:ro/);
    assert.match(response.body, /"8080:80"/);
    assert.match(response.body, /"3001:3000"/);
  }
});

test('no image preserves the existing source-build mode', () => {
  const response = generate();
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.match(/^    build: \.$/gm).length, 2);
  assert.equal(response.body.match(/^    image: emuhub:latest$/gm).length, 2);
});

test('invalid image produces no Compose output or echoed raw input', () => {
  for (const image of [
    '', [], ['publisher/emuhub:beta', 'publisher/emuhub:next'], {}, 'publisher/emuhub',
    'https://publisher/emuhub:beta', 'registry.example//emuhub:beta', 'reference with spaces:tag',
    'publisher/emuhub:beta\n', 'publisher/emuhub:beta\n    privileged: true',
    'publisher/emuhub:${VERSION}', 'publisher/emuhub:beta#comment',
    'publisher/emuhub@sha256:1234', 'user:password@registry/emuhub:beta',
  ]) {
    const response = generate({ image });
    assert.equal(response.statusCode, 400, JSON.stringify(image));
    assert.equal(response.headers.has('Content-Type'), false);
    assert.equal(response.body.error, 'Enter a container image with a tag or SHA-256 digest.');
  }
});

test('Docker Compose resolves a generated digest install without build contexts', {
  skip: process.env.EMUHUB_TEST_DOCKER_COMPOSE !== '1',
}, () => {
  const image = `publisher/emuhub@sha256:${'a'.repeat(64)}`;
  const config = JSON.parse(execFileSync('docker', ['compose', '-f', '-', 'config', '--format', 'json'], {
    input: generate({ image }).body, encoding: 'utf8', timeout: 10_000,
  }));
  for (const name of ['emuhub-frontend', 'emuhub-admin']) {
    assert.equal(config.services[name].image, image);
    assert.equal(config.services[name].build, undefined);
    assert.ok(config.services[name].volumes.some(volume => volume.target === '/roms/nes' && volume.read_only));
  }
});
