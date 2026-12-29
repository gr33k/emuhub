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

function verifiedAsset(asset, client, tag) {
  if (!asset || asset.state !== 'uploaded' || typeof asset.name !== 'string' ||
      !client.asset.test(asset.name) || /[\x00-\x1f\x7f]/.test(asset.name) ||
      typeof asset.digest !== 'string' || typeof asset.browser_download_url !== 'string') return null;
  const digest = /^sha256:([a-f0-9]{64})$/i.exec(String(asset.digest || ''));
  if (!digest || !Number.isSafeInteger(asset.size) || asset.size <= 0) return null;
  try {
    const url = new URL(String(asset.browser_download_url || ''));
    const prefix = `/${client.repository}/releases/download/`;
    if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.username || url.password || url.port || url.search || url.hash || !url.pathname.startsWith(prefix)) return null;
    const parts = url.pathname.slice(prefix.length).split('/');
    if (parts.length !== 2 || !parts[0] || /[\\/]/.test(asset.name) || decodeURIComponent(parts[1]) !== asset.name) return null;
    if (tag !== undefined && decodeURIComponent(parts[0]) !== tag) return null;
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

function installerFor(client, release) {
  if (!release) return null;
  const version = release.tag_name;
  for (const candidate of release.assets) {
    const asset = verifiedAsset(candidate, client, version);
    if (asset) return {
      version,
      releaseUrl: 'https://github.com/' + client.repository + '/releases/tag/' + encodeURIComponent(version),
      publishedAt: release.published_at,
      asset,
    };
  }
  return null;
}

// Native update offers must be unambiguous. A display title alone cannot opt a
// build into a channel, and a missing upload must not revive an older release.
function channelOffer(client, release, installer, channel) {
  if (!installer || installer.version.length > 80 || typeof installer.publishedAt !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(installer.publishedAt)) return;
  const tag = /^v?\d+\.\d+\.\d+(-beta\.\d+)?$/i.exec(installer.version);
  if (!tag || Boolean(tag[1]) !== (channel === 'beta')) return;
  if (release.assets.filter(a => typeof a?.name === 'string' && client.asset.test(a.name)).length !== 1) return;
  const { name, url } = installer.asset;
  if (url !== 'https://github.com/' + client.repository + '/releases/download/' +
      installer.version + '/' + encodeURIComponent(name)) return;
  const embedded = name.match(/\d+\.\d+\.\d+(?:-[a-z]+(?:[.-]\d+)?)?/ig);
  if (embedded && (embedded.length !== 1 || embedded[0] !== installer.version.replace(/^v/i, ''))) return;
  return installer;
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
        // Keep schema v1's top-level fields stable-only for Admin and older clients.
        const release = releases.find(entry => releaseChannel(entry) === 'Release');
        const preview = releases.find(entry => releaseChannel(entry) === 'Beta');
        const installer = installerFor(client, release);
        const stable = channelOffer(client, release, installer, 'stable');
        const beta = channelOffer(client, preview, installerFor(client, preview), 'beta');
        if (stable || beta) metadata.channels = { ...(stable && { stable }), ...(beta && { beta }) };
        if (!release) return { ...metadata, status: 'unavailable' };
        if (!installer) return { ...metadata, status: 'missing_asset', version: String(release.tag_name).slice(0, 80) };
        return {
          ...metadata,
          status: 'available',
          ...installer,
          version: installer.version.slice(0, 80),
          publishedAt: String(installer.publishedAt).slice(0, 64),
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
