const net = require('node:net');

function normalizeIp(value) {
  let ip = String(value || '').trim().replace(/^"|"$/g, '');
  if (ip.startsWith('for=')) ip = ip.slice(4).replace(/^"|"$/g, '');
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip.startsWith('[') && ip.includes(']')) ip = ip.slice(1, ip.indexOf(']'));
  if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(ip)) ip = ip.slice(0, ip.lastIndexOf(':'));
  const zoneIndex = ip.indexOf('%');
  if (zoneIndex > 0) ip = ip.slice(0, zoneIndex);
  return net.isIP(ip) ? ip : '';
}

function parseTrustedProxyIps(value = '') {
  return new Set(String(value || '')
    .split(',')
    .map(normalizeIp)
    .filter(Boolean));
}

function isTrustedProxyPeer(peerIp, trustedProxyIps) {
  return peerIp === '127.0.0.1'
    || peerIp === '::1'
    || trustedProxyIps.has(peerIp);
}

function resolveTrustedProxySet(value = process.env.TRUSTED_PROXY_IPS || '') {
  return value instanceof Set ? value : parseTrustedProxyIps(value);
}

function resolveRequestPeerIp(req) {
  return normalizeIp(req.socket?.remoteAddress || req.connection?.remoteAddress) || 'unknown';
}

function isRequestFromTrustedProxy(req, trustedProxyValue = process.env.TRUSTED_PROXY_IPS || '') {
  const peerIp = resolveRequestPeerIp(req);
  return isTrustedProxyPeer(peerIp, resolveTrustedProxySet(trustedProxyValue));
}

function firstHeaderValue(req, name) {
  const raw = req.headers?.[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value || '').split(',')[0].trim();
}

function normalizeHttpHost(value) {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 512 || /[\u0000-\u0020\u007f"'`<>\\/@]/.test(raw)) return '';
  try {
    const parsed = new URL(`http://${raw}`);
    if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return '';
    return parsed.host.toLowerCase();
  } catch {
    return '';
  }
}

function resolveSecurityRequestProtocol(req, trustedProxyValue = process.env.TRUSTED_PROXY_IPS || '') {
  if (req.socket?.encrypted === true || req.connection?.encrypted === true) return 'https';
  if (!isRequestFromTrustedProxy(req, trustedProxyValue)) return 'http';
  return firstHeaderValue(req, 'x-forwarded-proto').toLowerCase() === 'https' ? 'https' : 'http';
}

function resolveSecurityRequestHost(req, trustedProxyValue = process.env.TRUSTED_PROXY_IPS || '') {
  const forwardedHost = isRequestFromTrustedProxy(req, trustedProxyValue)
    ? normalizeHttpHost(firstHeaderValue(req, 'x-forwarded-host'))
    : '';
  return forwardedHost || normalizeHttpHost(firstHeaderValue(req, 'host'));
}

function isSecureRequest(req, trustedProxyValue = process.env.TRUSTED_PROXY_IPS || '') {
  return resolveSecurityRequestProtocol(req, trustedProxyValue) === 'https';
}

function forwardedCandidates(req) {
  const values = [];
  const addHeader = (name) => {
    const raw = req.headers?.[name];
    const entries = Array.isArray(raw) ? raw : [raw];
    for (const entry of entries) {
      for (const part of String(entry || '').split(',')) {
        const ip = normalizeIp(part);
        if (ip) values.push({ ip, source: name });
      }
    }
  };
  // Reverse proxies such as nginx-proxy-manager synthesize X-Real-IP from the
  // socket peer. X-Forwarded-For may contain a client-supplied prefix, while
  // Cloudflare-style headers can be supplied by any direct internet client.
  // Prefer the proxy-authored value, but retain the other standard headers as
  // fallbacks for installations that sanitize a different header upstream.
  for (const name of ['x-real-ip', 'x-forwarded-for']) {
    addHeader(name);
  }
  for (const match of String(req.headers?.forwarded || '').matchAll(/for=("?[^;,\s"]+"?)/gi)) {
    const ip = normalizeIp(match[1]);
    if (ip) values.push({ ip, source: 'forwarded' });
  }
  for (const name of ['cf-connecting-ip', 'true-client-ip', 'x-client-ip']) {
    addHeader(name);
  }
  return values;
}

function resolveSecurityClientIpDetails(req, trustedProxyValue = process.env.TRUSTED_PROXY_IPS || '') {
  const peerIp = resolveRequestPeerIp(req);
  const trustedProxyIps = resolveTrustedProxySet(trustedProxyValue);
  const trustedProxy = isTrustedProxyPeer(peerIp, trustedProxyIps);
  if (!trustedProxy) {
    return {
      ip: peerIp,
      source: 'remoteAddress',
      chain: peerIp === 'unknown' ? [] : [peerIp],
      proxyDetected: false,
    };
  }
  const candidates = forwardedCandidates(req);
  const chosen = candidates[0] || { ip: peerIp, source: 'remoteAddress' };
  return {
    ip: chosen.ip,
    source: chosen.source,
    chain: [...new Set([...candidates.map(candidate => candidate.ip), peerIp].filter(ip => ip && ip !== 'unknown'))],
    proxyDetected: candidates.length > 0,
  };
}

function resolveSecurityClientIp(req, trustedProxyValue = process.env.TRUSTED_PROXY_IPS || '') {
  return resolveSecurityClientIpDetails(req, trustedProxyValue).ip;
}

function normalizeLoginUsername(value) {
  const username = String(value || '').normalize('NFKC').trim().toLowerCase().slice(0, 80);
  return username || 'unknown';
}

function buildLoginThrottleKeys(req, username, trustedProxyValue) {
  const ip = resolveSecurityClientIp(req, trustedProxyValue);
  return {
    ip,
    keys: [`ip:${ip}`, `account:${normalizeLoginUsername(username)}`],
  };
}

function createLoginThrottle({
  windowMs = 10 * 60 * 1000,
  maxAttempts = 10,
  maxEntries = 4096,
  now = () => Date.now(),
} = {}) {
  const attempts = new Map();
  const cleanKeys = keys => [...new Set((Array.isArray(keys) ? keys : [keys])
    .map(key => String(key || '').trim())
    .filter(Boolean))];

  function prune(currentTime = now()) {
    for (const [key, state] of attempts) {
      if (!state || state.resetAt <= currentTime) attempts.delete(key);
    }
    while (attempts.size >= maxEntries) {
      const oldestKey = attempts.keys().next().value;
      if (oldestKey === undefined) break;
      attempts.delete(oldestKey);
    }
  }

  function retryAfterSeconds(keys) {
    const currentTime = now();
    let retryAfter = 0;
    for (const key of cleanKeys(keys)) {
      const state = attempts.get(key);
      if (!state) continue;
      if (state.resetAt <= currentTime) {
        attempts.delete(key);
        continue;
      }
      if (state.count >= maxAttempts) {
        retryAfter = Math.max(retryAfter, Math.max(1, Math.ceil((state.resetAt - currentTime) / 1000)));
      }
    }
    return retryAfter;
  }

  function noteFailure(keys) {
    const currentTime = now();
    prune(currentTime);
    for (const key of cleanKeys(keys)) {
      let state = attempts.get(key);
      if (!state || state.resetAt <= currentTime) {
        if (attempts.size >= maxEntries) prune(currentTime);
        state = { count: 0, resetAt: currentTime + windowMs };
      }
      state.count += 1;
      // Refresh insertion order so the bounded eviction favors recently attacked keys.
      attempts.delete(key);
      attempts.set(key, state);
    }
  }

  function clear(keys) {
    for (const key of cleanKeys(keys)) attempts.delete(key);
  }

  return {
    clear,
    noteFailure,
    retryAfterSeconds,
    size: () => attempts.size,
  };
}

function isSameOriginCookieMutation(req) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(String(req.method || '').toUpperCase())) return true;
  const fetchSite = String(req.headers?.['sec-fetch-site'] || '').trim().toLowerCase();
  if (fetchSite === 'same-origin') return true;
  if (fetchSite && fetchSite !== 'same-origin') return false;
  const origin = String(req.headers?.origin || '').trim();
  const requestHost = String(req.headers?.host || '').trim().toLowerCase();
  if (!origin || !requestHost) return false;
  try {
    return new URL(origin).host.toLowerCase() === requestHost;
  } catch {
    return false;
  }
}

const FRONTEND_PUBLIC_AUTH_PATHS = new Set([
  '/api/remote/policy',
  '/api/remote/client-releases',
  '/api/remote/auth/login',
  '/api/remote/auth/refresh',
  '/api/remote/auth/logout',
]);
const FRONTEND_PLAY_API_PREFIXES = [
  '/api/rom-alias',
  '/api/dos-image-bundle',
  '/api/dolphin-system-bundle',
  '/api/bios-bundle',
  '/api/retroarch-assets-bundle',
  '/api/scummvm-system-bundle',
];

function frontendRequestNeedsAccount(requestPathValue, policy) {
  const requestPath = String(requestPathValue || '/');
  if (FRONTEND_PUBLIC_AUTH_PATHS.has(requestPath)) return false;
  if (policy === 'anonymous_play') return false;
  const playAsset = requestPath === '/roms'
    || requestPath.startsWith('/roms/')
    || requestPath.startsWith('/home/web_user/scummvm/games/')
    || requestPath === '/emulatorjs'
    || requestPath.startsWith('/emulatorjs/')
    || requestPath === '/emulatorjs-3do'
    || requestPath.startsWith('/emulatorjs-3do/')
    || /\/(?:emulator|dreamcast|segacd|3do|cdi|pcecd|pcfx|dolphin)-player\.html$/.test(requestPath)
    || FRONTEND_PLAY_API_PREFIXES.some(prefix => requestPath === prefix || requestPath.startsWith(`${prefix}/`));
  if (policy === 'public_browse_auth_to_play') return playAsset;
  if (policy !== 'auth_required') return true;
  return requestPath.startsWith('/api/')
    || playAsset
    || requestPath === '/data'
    || requestPath.startsWith('/data/')
    || requestPath === '/bundled-theme'
    || requestPath.startsWith('/bundled-theme/');
}

module.exports = {
  buildLoginThrottleKeys,
  createLoginThrottle,
  frontendRequestNeedsAccount,
  isRequestFromTrustedProxy,
  isSameOriginCookieMutation,
  isSecureRequest,
  normalizeIp,
  parseTrustedProxyIps,
  resolveSecurityClientIp,
  resolveSecurityClientIpDetails,
  resolveSecurityRequestHost,
  resolveSecurityRequestProtocol,
};
