const RELEASE_CACHE_MS = 10 * 60 * 1000;
const RETRY_CACHE_MS = 60 * 1000;

const CLIENTS = Object.freeze([
  { id: 'windows', name: 'Windows Desktop', repository: 'gr33k/emuhub-windows', asset: /^emuhub[-_. ](?:desktop|windows).*\.(?:exe|msi)$/i, install: 'installer' },
  { id: 'macos', name: 'Mac Desktop', repository: 'gr33k/emuhub-macos', asset: /^emuhub[-_. ](?:desktop|macos|mac).*\.(?:dmg|pkg)$/i, install: 'installer' },
  { id: 'ios', name: 'iPhone and iPad', repository: 'gr33k/emuhub-ios', asset: /^emuhub[-_. ](?:ios|iphone|ipad).*\.ipa$/i, install: 'sideload' },
  { id: 'android', name: 'Android', repository: 'gr33k/emuhub-android', asset: /^emuhub[-_. ]android.*\.apk$/i, install: 'package' },
  { id: 'firetv', name: 'Fire TV', repository: 'gr33k/emuhub-firetv', asset: /^emuhub[-_. ](?:firetv|fire-tv).*\.apk$/i, install: 'package' },
  { id: 'webos', name: 'LG webOS', repository: 'gr33k/emuhub-webos', asset: /^(?:emuhub[-_. ]webos|com\.thec0de\.emuhub\.webos_).*\.ipk$/i, install: 'package' },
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
    const parts = url.pathname.slice(prefix.length).split('/');
    if (parts.length !== 2 || !parts[0] || /[\\/]/.test(asset.name) || decodeURIComponent(parts[1]) !== asset.name) return null;
    return { name: asset.name, url: url.toString(), size: asset.size, sha256: digest[1].toLowerCase() };
  } catch {
    return null;
  }
}

function releaseChannel(entry) {
  const tag = String(entry.tag_name);
  const label = tag + ' ' + (entry.name || '');
  if (/(?:^|[^a-z])(?:dev(?:elopment)?|nightly|snapshot|canary)(?![a-z])/i.test(label)) return 'Development';
  if (/(?:^|[^a-z])pre[ ._-]?alpha(?![a-z])/i.test(label)) return 'Pre-alpha';
  if (/(?:^|[^a-z])alpha(?![a-z])/i.test(label)) return 'Alpha';
  if (/(?:^|[^a-z])beta(?![a-z])/i.test(label)) return 'Beta';
  if (/(?:^|[^a-z])(?:rc|release[ -]candidate)(?![a-z])/i.test(label)) return 'Release candidate';
  return entry.prerelease ? 'Preview' : 'Release';
}

function createClientReleaseCatalog({ fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  let cached = null;
  let expiresAt = 0;
  let pending = null;
  let refreshAfter = 0;
  let apiRetryAt = 0;

  async function load({ force = false } = {}) {
    if (pending) return pending;
    if (cached && now() < (force ? refreshAfter : expiresAt)) return cached;
    pending = (async () => {
      const repositoryResults = new Map();
      const notPublic = new Set();
      const repositories = [...new Set(CLIENTS.map((client) => client.repository).filter(Boolean))];
      await Promise.all(repositories.map(async (repository) => {
        try {
          // Private client projects have no public feed. Don't spend a REST request on them.
          const feed = await fetchImpl(`https://github.com/${repository}/releases.atom`, {
            headers: { Accept: 'application/atom+xml', 'User-Agent': 'EmuHub-client-release-catalog' },
            redirect: 'manual',
            signal: AbortSignal.timeout(4000),
          }).catch(() => null);
          await feed?.body?.cancel();
          if (feed?.status === 404) {
            notPublic.add(repository);
            repositoryResults.set(repository, []);
            return;
          }
          if (now() < apiRetryAt) return;
          const response = await fetchImpl(`https://api.github.com/repos/${repository}/releases?per_page=100`, {
            headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'EmuHub-client-release-catalog' },
            redirect: 'manual',
            signal: AbortSignal.timeout(4000),
          });
          if (response.status === 429 || (response.status === 403 && response.headers?.get('x-ratelimit-remaining') === '0')) {
            const reset = Number(response.headers?.get('x-ratelimit-reset')) * 1000;
            const delay = Number(response.headers?.get('retry-after')) * 1000;
            apiRetryAt = Math.max(apiRetryAt, reset || 0, now() + (delay || RETRY_CACHE_MS));
          }
          if (response.status === 404) notPublic.add(repository);
          repositoryResults.set(repository, response.ok ? await response.json() : response.status === 404 ? [] : null);
        } catch {
          repositoryResults.set(repository, null);
        }
      }));

      const clients = CLIENTS.map((client) => {
        const repositoryUrl = client.repository ? `https://github.com/${client.repository}` : null;
        const sourceUrl = repositoryUrl ? `${repositoryUrl}/releases` : null;
        const base = { id: client.id, name: client.name, install: client.install, sourceUrl, repositoryUrl };
        if (!client.repository) return { ...base, status: 'unconfigured' };
        const results = repositoryResults.get(client.repository);
        if (!Array.isArray(results)) return { ...base, status: 'check_failed' };
        base.visibility = notPublic.has(client.repository) ? 'private_or_unavailable' : 'public';
        const releases = results.filter(entry => entry && !entry.draft && typeof entry.tag_name === 'string' &&
          entry.tag_name.length > 0 && entry.tag_name !== '.' && entry.tag_name !== '..' &&
          Number.isFinite(Date.parse(entry.published_at)) && Array.isArray(entry.assets))
          .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
        const latest = releases[0];
        if (!latest) return { ...base, status: 'unavailable' };
        const latestChannel = releaseChannel(latest);
        const metadata = {
          ...base,
          latestChannel,
          latestVersion: String(latest.tag_name).slice(0, 80),
          latestReleaseUrl: `https://github.com/${client.repository}/releases/tag/${encodeURIComponent(latest.tag_name)}`,
          latestPrerelease: latestChannel !== 'Release',
        };
        // Preview builds are discoverable, but never take the place of a verified stable installer.
        const release = releases.find(entry => releaseChannel(entry) === 'Release');
        if (!release) return { ...metadata, status: 'unavailable' };
        const asset = release.assets.map(entry => verifiedAsset(entry, client)).find(item =>
          item && decodeURIComponent(new URL(item.url).pathname.split('/').at(-2)) === release.tag_name);
        if (!asset) return { ...metadata, status: 'missing_asset', version: String(release.tag_name).slice(0, 80) };
        return {
          ...metadata,
          status: 'available',
          version: String(release.tag_name || '').slice(0, 80),
          publishedAt: String(release.published_at || '').slice(0, 64),
          releaseUrl: `https://github.com/${client.repository}/releases/tag/${encodeURIComponent(release.tag_name)}`,
          asset,
        };
      });
      cached = { schemaVersion: 1, checkedAt: new Date(now()).toISOString(), clients };
      refreshAfter = now() + RETRY_CACHE_MS;
      expiresAt = now() + (clients.some((client) => client.status === 'check_failed') ? RETRY_CACHE_MS : RELEASE_CACHE_MS);
      return cached;
    })().finally(() => { pending = null; });
    return pending;
  }

  return { load };
}

module.exports = { CLIENTS, createClientReleaseCatalog, verifiedAsset };
