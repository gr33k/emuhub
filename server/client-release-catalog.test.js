const test = require('node:test');
const assert = require('node:assert/strict');
const { createClientReleaseCatalog, verifiedAsset, CLIENTS } = require('./client-release-catalog');

const digest = `sha256:${'a'.repeat(64)}`;

function asset(repository, name, overrides = {}) {
  return {
    name,
    state: 'uploaded',
    size: 1234,
    digest,
    browser_download_url: `https://github.com/${repository}/releases/download/v1.2.3/${name}`,
    ...overrides,
  };
}

test('accepts only a matching platform asset from its exact GitHub repository with a digest', () => {
  const ios = CLIENTS.find((client) => client.id === 'ios');
  assert.equal(verifiedAsset(asset(ios.repository, 'EmuHub-iOS-v1.2.3.ipa'), ios).sha256, 'a'.repeat(64));
  assert.equal(verifiedAsset(asset(ios.repository, 'EmuHub-iOS-v1.2.3.apk'), ios), null);
  assert.equal(verifiedAsset(asset(ios.repository, 'EmuHub-iOS-v1.2.3.ipa', { digest: '' }), ios), null);
  assert.equal(verifiedAsset(asset(ios.repository, 'EmuHub-iOS-v1.2.3.ipa', { size: 0 }), ios), null);
  assert.equal(verifiedAsset(asset(ios.repository, 'EmuHub-iOS-v1.2.3.ipa', { browser_download_url: 'https://example.com/installer.ipa' }), ios), null);
  assert.equal(verifiedAsset(asset(ios.repository, 'EmuHub-iOS-v1.2.3.ipa', { browser_download_url: `https://github.com/${ios.repository}/releases/download/v1.2.3/EmuHub-iOS-v1.2.3.ipa?token=unexpected` }), ios), null);
  assert.equal(verifiedAsset(asset('gr33k/another-repo', 'EmuHub-iOS-v1.2.3.ipa'), ios), null);
});

test('returns verified stable release metadata, checks every platform, and caches requests', async () => {
  let requests = 0;
  const catalog = createClientReleaseCatalog({
    now: () => Date.parse('2026-10-25T12:00:00Z'),
    fetchImpl: async url => {
      if (url.endsWith('.atom')) return { status: 200 };
      requests += 1;
      const repository = new URL(url).pathname.split('/').slice(2, 4).join('/');
      return {
        ok: true,
        json: async () => [{
          tag_name: 'v1.2.3',
          draft: false,
          prerelease: false,
          published_at: '2026-10-25T11:00:00Z',
          assets: [asset(repository, repository.endsWith('emuhub-ios') ? 'EmuHub-iOS-v1.2.3.ipa' : 'source.zip')],
        }],
      };
    },
  });
  const [first, second] = await Promise.all([catalog.load(), catalog.load()]);
  assert.equal(first, second);
  assert.equal(first.schemaVersion, 1);
  assert.equal(first.clients.find((client) => client.id === 'ios').status, 'available');
  assert.equal(first.clients.find((client) => client.id === 'windows').status, 'missing_asset');
  assert.equal(first.clients.find((client) => client.id === 'android').status, 'missing_asset');
  await catalog.load();
  assert.equal(requests, 7);
  await catalog.load({ force: true });
  assert.equal(requests, 7);
});

test('server builds cannot appear as desktop client previews or release links', async () => {
  const requested = [];
  const catalog = createClientReleaseCatalog({
    fetchImpl: async url => {
      if (url.endsWith('.atom')) return { status: 200 };
      requested.push(new URL(url).pathname);
      return { ok: false, status: 404 };
    },
  });
  const { clients } = await catalog.load();
  assert(!requested.some((path) => path.startsWith('/repos/gr33k/emuhub/')));
  const mac = clients.find((client) => client.id === 'macos');
  assert.equal(requested.length, 7);
  for (const client of clients) {
    const repo = 'gr33k/emuhub-' + client.id;
    assert(requested.includes('/repos/' + repo + '/releases'));
    assert.equal(client.repositoryUrl, 'https://github.com/' + repo);
    assert.equal(client.visibility, 'private_or_unavailable');
    assert.equal(client.sourceUrl, 'https://github.com/' + repo + '/releases');
  }
  assert.equal(mac.status, 'unavailable');
  assert.equal(mac.latestVersion, undefined);
  assert.equal(mac.asset, undefined);
  assert.equal(clients.find((client) => client.id === 'windows').sourceUrl,
    'https://github.com/gr33k/emuhub-windows/releases');
});

test('links native candidates to their exact tags, not a draft or stable download', async () => {
  const names = {
    windows: ['Pre-alpha', '0.1.0-pre-alpha.1', 'EmuHub-Windows-0.1.0-pre-alpha.1.exe'],
    ps5: ['Beta', '0.1.0-beta.1', 'EmuHub-PS5-0.1.0-beta.1.pkg'],
  };
  const catalog = createClientReleaseCatalog({
    fetchImpl: async url => {
      if (url.endsWith('.atom')) return { status: 200 };
      const client = CLIENTS.find(c => url.includes('/' + c.repository + '/'));
      const candidate = names[client.id];
      if (!candidate) return { ok: true, json: async () => [] };
      const [, version, name] = candidate;
      const path = 'https://github.com/' + client.repository + '/releases/download/v' + version + '/';
      const file = asset(client.repository, name, { browser_download_url: path + name });
      assert.equal(verifiedAsset(file, client)?.name, name);
      assert.equal(verifiedAsset({ ...file, browser_download_url: path + 'extra/' + name }, client), null);
      const release = { tag_name: 'v' + version, prerelease: true, published_at: '2026-12-28T12:00:00Z', assets: [file] };
      return { ok: true, json: async () => [{ ...release, draft: true, tag_name: 'future' }, release] };
    },
  });
  const { clients } = await catalog.load();
  for (const client of clients) {
    assert.equal(client.visibility, 'public');
    assert.equal(client.asset, undefined);
    const candidate = names[client.id];
    if (!candidate) {
      assert.equal(client.latestReleaseUrl, undefined);
      continue;
    }
    const [channel, version] = candidate;
    assert.equal(client.latestChannel, channel);
    assert.equal(client.latestPrerelease, true);
    assert.equal(client.latestReleaseUrl, client.sourceUrl + '/tag/v' + version);
  }
});

test('previews and failures cannot replace a verified stable install', async () => {
  const release = (tag_name, day, extra = {}) => ({
    tag_name, published_at: '2026-12-0' + day + 'T12:00:00Z', assets: [], ...extra,
  });
  const labels = ['nightly', 'alpha1', 'beta.2', 'rc-3', 'preview'];
  const channels = ['Development', 'Alpha', 'Beta', 'Release candidate', 'Preview'];
  const catalog = createClientReleaseCatalog({
    fetchImpl: async url => {
      if (url.endsWith('.atom')) return { status: 200 };
      const id = new URL(url).pathname.split('/')[3].slice(7);
      const index = CLIENTS.findIndex(c => c.id === id);
      if (id === 'ps5') return { ok: false, status: 429 };
      const installer = asset('gr33k/emuhub-' + id, 'EmuHub-' + id + '-v1.2.3.exe');
      return { ok: true, json: async () => [
        release('draft', 8, { draft: true }),
        release('v1.2.3', 1, { assets: [installer] }),
        release('v1.3-' + (labels[index] || 'dev'), 3, { prerelease: index !== 2, assets: [installer] }),
      ] };
    },
  });
  const { clients } = await catalog.load();
  assert.deepEqual(clients.slice(0,5).map(c => c.latestChannel), channels);
  assert.equal(clients[0].version, 'v1.2.3');
  assert.equal(clients[0].status, 'available');
  assert.equal(clients[0].latestVersion, 'v1.3-nightly');
  assert.equal(clients.at(-1).status, 'check_failed');
  assert.equal(clients.filter(c => c.asset).length, 1);
});

test('private feeds use no API quota and refresh clicks coalesce', async () => {
  let time = 1000;
  let calls = 0;
  const catalog = createClientReleaseCatalog({ now: () => time, fetchImpl: async url => {
    calls++;
    assert.match(url, /^https:\/\/github.com\/gr33k\/emuhub-[a-z0-9]+\/releases\.atom$/);
    return { status: 404 };
  } });
  const first = await catalog.load();
  assert(first.clients.every(c => c.status === 'unavailable' && c.sourceUrl));
  await catalog.load({ force: true });
  assert.equal(calls, 7);
  time += 61000;
  await catalog.load({ force: true });
  assert.equal(calls, 14);
});

test('respect API quota reset without claiming public releases are absent', async () => {
  let time = 1000;
  let calls = 0;
  const catalog = createClientReleaseCatalog({ now: () => time, fetchImpl: async url => {
    if (url.endsWith('.atom')) return { status: 200 };
    calls++;
    if (time > 300000) return { ok: true, json: async () => [] };
    return { status: 403, headers: new Headers({'x-ratelimit-remaining':'0','x-ratelimit-reset':'300'}) };
  } });
  const first = await catalog.load();
  assert(first.clients.every(c => c.status === 'check_failed'));
  const before = calls;
  time += 70000;
  await catalog.load({ force: true });
  assert.equal(calls, before);
  time = 301000;
  assert((await catalog.load()).clients.every(c => c.status === 'unavailable'));
});
