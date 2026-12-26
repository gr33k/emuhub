const RELEASE_CACHE_MS = 10 * 60 * 1000;
const RETRY_CACHE_MS = 60 * 1000;

const CLIENTS = Object.freeze([
  { id: 'windows', name: 'Windows Desktop', repository: 'gr33k/emuhub-windows', asset: /^emuhub[-_. ](?:desktop|windows).*\.(?:exe|msi)$/i, install: 'installer' },
  // The server releases contain Compose files, not a Mac installer.
  { id: 'macos', name: 'Mac Desktop', repository: null, asset: /^emuhub[-_. ](?:desktop|macos|mac).*\.(?:dmg|pkg)$/i, install: 'installer' },
  { id: 'ios', name: 'iPhone and iPad', repository: 'gr33k/emuhub-ios', asset: /^emuhub[-_. ](?:ios|iphone|ipad).*\.ipa$/i, install: 'sideload' },
  { id: 'android', name: 'Android', repository: null, asset: /^emuhub[-_. ]android.*\.apk$/i, install: 'package' },
  { id: 'firetv', name: 'Fire TV', repository: 'gr33k/emuhub-firetv', asset: /^emuhub[-_. ](?:firetv|fire-tv).*\.apk$/i, install: 'package' },
  { id: 'webos', name: 'LG webOS', repository: 'gr33k/emuhub-webos', asset: /^emuhub[-_. ]webos.*\.ipk$/i, install: 'package' },
  { id: 'ps5', name: 'PS5', repository: 'gr33k/emuhub-ps5', asset: /^emuhub[-_. ]ps5.*\.pkg$/i, install: 'manual' },
]);

function verifiedAsset(asset, client) {
  if (!asset || asset.state !== 'uploaded' || !client.asset.test(String(asset.name || ''))) return null;
  const digest = /^sha256:([a-f0-9]{64})$/i.exec(String(asset.digest || ''));
  if (!digest || !Number.isSafeInteger(asset.size) || asset.size <= 0) return null;
  try {
    const url = new URL(String(asset.browser_download_url || ''));
    const prefix = `/${client.repository}/releases/download/`;
    if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.username || url.password || url.port || url.search || url.hash || !url.pathname.startsWith(prefix)) return null;
    if (decodeURIComponent(url.pathname.split('/').at(-1)) !== asset.name) return null;
    return { name: asset.name, url: url.toString(), size: asset.size, sha256: digest[1].toLowerCase() };
  } catch {
    return null;
  }
}

function createClientReleaseCatalog({ fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  let cached = null;
  let expiresAt = 0;
  let pending = null;

  async function load({ force = false } = {}) {
    if (!force && cached && now() < expiresAt) return cached;
    if (pending) return pending;
    pending = (async () => {
      const repositoryResults = new Map();
      const repositories = [...new Set(CLIENTS.map((client) => client.repository).filter(Boolean))];
      await Promise.all(repositories.map(async (repository) => {
        try {
          const response = await fetchImpl(`https://api.github.com/repos/${repository}/releases/latest`, {
            headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'EmuHub-client-release-catalog' },
            signal: AbortSignal.timeout(4000),
          });
          repositoryResults.set(repository, response.ok ? await response.json() : null);
        } catch {
          repositoryResults.set(repository, null);
        }
      }));

      const clients = CLIENTS.map((client) => {
        const sourceUrl = client.repository ? `https://github.com/${client.repository}/releases` : null;
        const base = { id: client.id, name: client.name, install: client.install, sourceUrl };
        if (!client.repository) return { ...base, status: 'unconfigured' };
        const release = repositoryResults.get(client.repository);
        if (!release || release.draft || release.prerelease || !Array.isArray(release.assets)) {
          return { ...base, status: 'unavailable' };
        }
        const asset = release.assets.map((entry) => verifiedAsset(entry, client)).find(Boolean);
        if (!asset) return { ...base, status: 'missing_asset', version: String(release.tag_name || '').slice(0, 80) };
        return {
          ...base,
          status: 'available',
          version: String(release.tag_name || '').slice(0, 80),
          publishedAt: String(release.published_at || '').slice(0, 64),
          releaseUrl: `https://github.com/${client.repository}/releases/tag/${encodeURIComponent(release.tag_name)}`,
          asset,
        };
      });
      cached = { schemaVersion: 1, checkedAt: new Date(now()).toISOString(), clients };
      expiresAt = now() + (clients.some((client) => client.status === 'unavailable') ? RETRY_CACHE_MS : RELEASE_CACHE_MS);
      return cached;
    })().finally(() => { pending = null; });
    return pending;
  }

  return { load };
}

module.exports = { CLIENTS, createClientReleaseCatalog, verifiedAsset };
