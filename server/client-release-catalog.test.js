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

test('returns verified stable release metadata, keeps unknown platforms unavailable, and caches requests', async () => {
  let requests = 0;
  const catalog = createClientReleaseCatalog({
    now: () => Date.parse('2026-10-25T12:00:00Z'),
    fetchImpl: async (url) => {
      requests += 1;
      const repository = new URL(url).pathname.split('/').slice(2, 4).join('/');
      return {
        ok: true,
        json: async () => ({
          tag_name: 'v1.2.3',
          draft: false,
          prerelease: false,
          published_at: '2026-10-25T11:00:00Z',
          assets: [asset(repository, repository.endsWith('emuhub-ios') ? 'EmuHub-iOS-v1.2.3.ipa' : 'source.zip')],
        }),
      };
    },
  });
  const [first, second] = await Promise.all([catalog.load(), catalog.load()]);
  assert.equal(first, second);
  assert.equal(first.schemaVersion, 1);
  assert.equal(first.clients.find((client) => client.id === 'ios').status, 'available');
  assert.equal(first.clients.find((client) => client.id === 'windows').status, 'missing_asset');
  assert.equal(first.clients.find((client) => client.id === 'android').status, 'unconfigured');
  await catalog.load();
  assert.equal(requests, 5);
  await catalog.load({ force: true });
  assert.equal(requests, 10);
});

test('server builds cannot appear as desktop client previews or release links', async () => {
  const requested = [];
  const catalog = createClientReleaseCatalog({
    fetchImpl: async (url) => {
      requested.push(new URL(url).pathname);
      return { ok: false };
    },
  });
  const { clients } = await catalog.load();
  assert(!requested.some((path) => path.startsWith('/repos/gr33k/emuhub/')));
  const mac = clients.find((client) => client.id === 'macos');
  assert.equal(mac.sourceUrl, null);
  assert.equal(mac.status, 'unconfigured');
  assert.equal(mac.latestVersion, undefined);
  assert.equal(mac.asset, undefined);
  assert.equal(clients.find((client) => client.id === 'windows').sourceUrl,
    'https://github.com/gr33k/emuhub-windows/releases');
});

test('does not promote private, missing, or prerelease responses to downloads', async () => {
  const catalog = createClientReleaseCatalog({
    fetchImpl: async (url) => ({
      ok: !url.includes('emuhub-ios'),
      json: async () => ({ tag_name: 'v2.0.0-rc', prerelease: true, assets: [asset('gr33k/emuhub', 'EmuHub-Desktop-v2.exe')] }),
    }),
  });
  const result = await catalog.load();
  assert.equal(result.clients.filter((client) => client.status === 'available').length, 0);
  assert.equal(result.clients.find((client) => client.id === 'ios').status, 'unavailable');
});
