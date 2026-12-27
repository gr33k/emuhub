import assert from 'node:assert/strict';
import test from 'node:test';
import { makePlan } from './generator.mjs';
import { readFileSync } from 'node:fs';
import { SYSTEMS } from '../../src/config/systems.ts';

test('full templates and setup builder mount the registry once per system, read-only', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
  const data = JSON.parse(read('./systems.json'));
  const ids = Object.keys(SYSTEMS);
  assert.deepEqual(data.systems.map(s => s.id).sort(), [...ids].sort());
  const expected = ids.map(id => '/mnt/games/' + id + ':' + SYSTEMS[id].defaultRomPath + ':ro').sort();
  const plan = makePlan({ ...base, systemIds: ids, mode: 'lan-http' }, data);
  for (const yaml of [plan.compose, ...['lan', 'proxy-manager'].map(mode =>
    read('../public-wiki/examples/compose.' + mode + '.all.yml'))]) {
    const mounts = [...yaml.matchAll(/^  - (.*:\/roms\/.*)$/gm)].map(m => m[1]);
    assert.deepEqual(mounts.sort(), expected);
    assert.equal(yaml.match(/volumes: \*emuhub-volumes/g)?.length, 2);
  }
});

const catalog = { systems: [
  { id: 'nes', name: 'NES', romPath: '/roms/nes' },
  { id: 'segaCD', name: 'Sega CD', romPath: '/roms/segaCD' },
] };
const base = { image: 'registry.example/emuhub@sha256:abc123', lanHost: '192.168.1.50', systemIds: ['nes'], frontendPort: 8080, managementPort: 3000 };

test('the public beta image is prefilled and used by both services', () => {
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const image = html.match(/<input id="image"[^>]*value="([^"]+)"/)?.[1];
  assert.equal(image, 'gr33k420/emuhub:beta');
  const plan = makePlan({ ...base, image, mode: 'lan-http' }, catalog);
  assert.equal(plan.env, 'EMUHUB_IMAGE=gr33k420/emuhub:beta\n');
  assert.equal(plan.compose.match(/image: \$\{EMUHUB_IMAGE:/g)?.length, 2);
  assert.doesNotMatch(plan.warnings.join(' '), /not yet a verified public/i);
});

test('LAN output mounts only selected ROM folders and needs no proxy', () => {
  const plan = makePlan({ ...base, mode: 'lan-http' }, catalog);
  assert.match(plan.compose, /\/mnt\/games\/nes:\/roms\/nes:ro/);
  assert.doesNotMatch(plan.compose, /roms\/segaCD|nginx-proxy-manager/);
  assert.match(plan.compose, /"8080:80"/);
  assert.match(plan.compose, /"3000:3000"/);
});

test('LAN HTTPS uses built-in listener and accurately warns about trust', () => {
  const plan = makePlan({ ...base, mode: 'lan-https' }, catalog);
  assert.match(plan.compose, /"8443:8443"/);
  assert.match(plan.compose, /"3443:3443"/);
  assert.ok(plan.warnings.some(warning => warning.includes('self-signed')));
});

test('public proxy keeps admin local and trusts only the proxy peer', () => {
  const plan = makePlan({ ...base, mode: 'public-npm', domain: 'games.example.com', npmEmail: 'owner@example.com', npmPassword: 'A_long_random_password_12345' }, catalog);
  assert.match(plan.compose, /127\.0\.0\.1:3000:3000/);
  assert.match(plan.compose, /127\.0\.0\.1:81:81/);
  assert.match(plan.compose, /TRUSTED_PROXY_IPS: "\$\{EMUHUB_PROXY_IP\}"/);
  assert.match(plan.env, /EMUHUB_PROXY_IP=172\.30\.17\.11/);
  assert.match(plan.env, /NPM_ADMIN_PASSWORD=A_long_random_password_12345/);
  assert.doesNotMatch(plan.compose, /A_long_random_password_12345/);
});

test('rejects unknown systems and config injection', () => {
  assert.throws(() => makePlan({ ...base, systemIds: ['../../../config'] }, catalog), /Unknown system/);
  assert.throws(() => makePlan({ ...base, image: 'image\nports: 443' }, catalog), /image tag/);
  assert.throws(() => makePlan({ ...base, mode: 'public-npm', domain: 'x; rm -rf /', npmEmail: 'owner@example.com', npmPassword: 'A_long_random_password_12345' }, catalog), /Public domain/);
  assert.throws(() => makePlan({ ...base, mode: 'public-npm', domain: 'games.example.com', npmEmail: 'owner@example.com', npmPassword: 'A_long_random_password_12345', proxySubnet: '172.30.17.0/24', proxyIp: '172.30.18.11' }, catalog), /usable address/);
  assert.throws(() => makePlan({ ...base, mode: 'public-npm', domain: 'games.example.com', npmEmail: 'owner@example.com', npmPassword: 'A_long_random_password_12345', proxySubnet: '172.30.17.0/24', proxyIp: '172.30.17.255' }, catalog), /usable address/);
});

test('home setup needs only a Compose file and uses both default ports', () => {
  const plan = makePlan({ image: 'gr33k420/emuhub:beta', systemIds: ['nes'] }, catalog);
  assert.equal(plan.needsEnv, false);
  assert.equal(plan.lanHost, 'localhost');
  assert.match(plan.compose, /"8080:80"/);
  assert.match(plan.compose, /"3000:3000"/);
  assert.equal(plan.compose.split('${EMUHUB_IMAGE:-gr33k420/emuhub:beta}').length, 3);
  assert.equal(makePlan(base, catalog).needsEnv, true);
  assert.throws(() => makePlan({ ...base, systemIds: [] }, catalog), /at least one system/);
});

test('copyable Wiki stacks match the downloadable starters', () => {
  const read = path => readFileSync(new URL('../public-wiki/' + path, import.meta.url), 'utf8').trim();
  const page = read('Setup-Builder.md');
  for (const name of ['lan', 'proxy-manager']) {
    assert.ok(page.includes('```yaml\n' + read('examples/compose.' + name + '.yml') + '\n```'));
  }
  for (const suffix of ['', '.all']) {
    const lan = read('examples/compose.lan' + suffix + '.yml');
    assert.equal(lan.split('${EMUHUB_IMAGE:-gr33k420/emuhub:beta}').length, 3);
    assert.doesNotMatch(lan, /nginx|build:/);
  }
});
