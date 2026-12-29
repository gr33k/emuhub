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

const installers = {
  windows: 'Windows.exe', macos: 'macOS.dmg', ios: 'iOS.ipa', android: 'Android.apk',
  firetv: 'FireTV.apk', webos: 'webOS.ipk', ps5: 'PS5.pkg',
};

function published(client, version, day) {
  const [platform, suffix] = installers[client.id].split('.');
  const tag_name = 'v' + version;
  const name = 'EmuHub-' + platform + '-' + version + '.' + suffix;
  return {
    tag_name, draft: false, prerelease: version.includes('-'),
    published_at: '2026-12-' + day + 'T10:11:12Z',
    assets: [asset(client.repository, name, {
      digest: 'sha256:' + (version.includes('-') ? 'B' : 'a').repeat(64),
      size: day * 100,
      browser_download_url: 'https://github.com/' + client.repository + '/releases/download/' + tag_name + '/' + name,
    })],
  };
}

async function feed(entries) {
  const catalog = createClientReleaseCatalog({fetchImpl: async url => {
    if (url.endsWith('/releases.atom')) return {status: 200};
    const client = CLIENTS.find(c => url === 'https://api.github.com/repos/' + c.repository + '/releases?per_page=100');
    assert.ok(client, 'metadata request only');
    return {ok: true, json: async () => entries(client)};
  }});
  return (await catalog.load()).clients;
}

test('stable and beta stay bound to their own tag, file, date and digest across all platforms', async () => {
  const rows = await feed(c => [
    published(c, '0.1.0-beta.1', 20), published(c, '0.1.0', 21),
    published(c, '0.2.0-beta.2', 24), published(c, '0.3.0-pre-alpha.1', 25),
    {...published(c, '0.4.0-beta.1', 26), draft: true},
  ]);
  for (const [i, row] of rows.entries()) {
    assert.equal(row.status, 'available');
    assert.equal(row.latestChannel, 'Pre-alpha');
    assert.deepEqual(Object.keys(row.channels).sort(), ['beta', 'stable']);
    for (const [key, version, day, hex] of [['stable', '0.1.0', 21, 'a'], ['beta', '0.2.0-beta.2', 24, 'b']]) {
      const entry = published(CLIENTS[i], version, day);
      assert.deepEqual(row.channels[key], {
        version: entry.tag_name,
        releaseUrl: row.sourceUrl + '/tag/' + entry.tag_name,
        publishedAt: entry.published_at,
        asset: {name: entry.assets[0].name, url: entry.assets[0].browser_download_url,
          size: day * 100, sha256: hex.repeat(64)},
      });
    }
    const { version, asset, releaseUrl, publishedAt } = row;
    assert.deepEqual({version, asset, releaseUrl, publishedAt}, row.channels.stable);
  }
});

test('beta-only native offers never enable the legacy Admin action', async () => {
  for (const row of await feed(c => [published(c, '0.1.0-beta.1', 20)])) {
    assert.equal(row.channels.beta.version, 'v0.1.0-beta.1');
    assert.equal(row.channels.stable, undefined);
    assert.equal(row.status, 'unavailable');
    for (const field of ['asset', 'releaseUrl', 'version', 'publishedAt']) assert.equal(row[field], undefined);
  }
});

test('invalid newest beta does not fall back, borrow stable assets or damage other clients', async () => {
  for (const change of [
    a => { a.digest = ''; }, a => { a.size = 0; }, a => { a.state = 'pending'; },
    a => { a.browser_download_url = a.browser_download_url.replace('download/v0.2.0-beta.1', 'download/v0.1.0'); },
    a => { a.browser_download_url = a.browser_download_url.replace('github.com', 'invalid.example'); },
    a => { a.browser_download_url += '?download=1'; },
    a => { a.browser_download_url = a.browser_download_url.replace('/download/v0.2.0-beta.1/', '/download/%ZZ/'); },
    a => { a.browser_download_url = a.browser_download_url.replace(a.name, 'EmuHub-PS5-0.1.0.pkg'); a.name = 'EmuHub-PS5-0.1.0.pkg'; },
    (a, r) => r.assets.push({...a}),
  ]) {
    const rows = await feed(c => {
      const candidate = published(c, '0.2.0-beta.1', 25);
      if (c.id === 'ps5') change(candidate.assets[0], candidate);
      return [published(c, '0.1.0', 21), published(c, '0.1.0-beta.1', 20), candidate];
    });
    for (const row of rows) {
      assert.equal(row.channels.stable.version, 'v0.1.0');
      assert.equal(row.channels.beta?.version, row.id === 'ps5' ? undefined : 'v0.2.0-beta.1');
    }
  }
});

test('no verified channel for development stages, title-only beta, unknown previews or failed checks', async () => {
  const rows = await feed(c => [
    published(c, '0.2.0-rc.1', 23), published(c, '0.2.0-alpha.1', 24),
    {...published(c, '0.3.0', 25), name: 'Beta', prerelease: true},
    published(c, '0.4.0-nightly', 26),
  ]);
  assert(rows.every(c => !c.channels && !c.asset));
  for (const status of [404, 500]) {
    const result = await createClientReleaseCatalog({fetchImpl: async () => ({status, ok:false})}).load();
    assert(result.clients.every(c => !c.channels));
  }
});

test('bad stable asset URL cannot suppress a valid beta or crash the catalog', async () => {
  for (const row of await feed(c => {
    const stable = published(c,'1.2.3',25);
    stable.assets[0].browser_download_url = stable.assets[0].browser_download_url.replace('/v1.2.3/', '/%FF/');
    return [stable, published(c,'1.3.0-beta.1',24)];
  })) {
    assert.equal(row.status, 'missing_asset');
    assert.equal(row.channels.stable, undefined);
    assert.equal(row.channels.beta.version, 'v1.3.0-beta.1');
  }
});
