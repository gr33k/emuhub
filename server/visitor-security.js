const HIGH_CONFIDENCE_PROBE_RULES = [
  { id: 'environment-secret', pattern: /(?:^|\/)\.env(?:$|[./_-])/i },
  { id: 'source-control-secret', pattern: /(?:^|\/)\.(?:git|svn|hg)(?:$|\/)/i },
  { id: 'source-control-secret', pattern: /(?:^|\/)\.git(?:config|[-_]credentials)(?:$|[/?])/i },
  { id: 'unix-account-file', pattern: /(?:^|\/)etc\/(?:passwd|shadow|group)(?:$|[/?])/i },
  { id: 'process-environment', pattern: /(?:^|\/)proc\/(?:self|\d+)\/environ(?:$|[/?])/i },
  { id: 'private-key', pattern: /(?:^|\/)(?:id_(?:rsa|dsa|ecdsa|ed25519)|authorized_keys|known_hosts)(?:$|[.?/])/i },
  { id: 'cloud-credential', pattern: /(?:^|\/)\.aws\/credentials(?:$|[/?])|(?:^|\/)\.docker\/config\.json(?:$|[/?])/i },
  { id: 'wordpress-config', pattern: /(?:^|\/)wp-config(?:\.[a-z0-9_-]+)?\.php(?:\.[a-z0-9_-]+)?(?:$|[/?])/i },
  { id: 'credential-config', pattern: /(?:^|\/)(?:\.htpasswd|\.npmrc|\.pypirc|credentials\.json)(?:$|[/?])/i },
  { id: 'phpunit-exploit', pattern: /(?:^|\/)vendor\/phpunit(?:$|\/)/i },
  { id: 'spring-actuator-secret', pattern: /(?:^|\/)actuator\/(?:env|configprops|heapdump|jolokia)(?:$|[/?])/i },
  { id: 'laravel-telescope-exploit', pattern: /(?:^|\/)telescope\/requests(?:$|\/)/i },
  { id: 'php-info', pattern: /(?:^|\/)(?:phpinfo|info)\.php(?:$|[/?])/i },
  { id: 'web-shell', pattern: /(?:^|\/)(?:webshell|shell|cmd|c99|r57|wso)(?:\.[a-z0-9]+)?(?:$|[/?])/i },
  { id: 'embedded-router-exploit', pattern: /(?:^|\/)(?:cgi-bin|boaform)(?:$|\/)/i },
  { id: 'wordpress-admin', pattern: /(?:^|\/)(?:wp-(?:admin|content|includes|json)|wp-login\.php|xmlrpc\.php|wlwmanifest\.xml)(?:$|[/?])/i },
  { id: 'database-admin', pattern: /(?:^|\/)(?:phpmyadmin|adminer)(?:$|[./?])/i },
  { id: 'unexpected-php', pattern: /\.php(?:$|[./])/i },
  { id: 'database-dump', pattern: /(?:^|\/)(?:backup|dump|database|db)(?:[-_.][^/?]+)?\.(?:sql|sqlite|bak|old)(?:$|[/?])/i },
  { id: 'exposed-project-file', pattern: /(?:^|\/)(?:\.ds_store|\.idea(?:\/|$)|\.vscode(?:\/|$)|composer\.(?:json|lock)|package(?:-lock)?\.json|yarn\.lock|pnpm-lock\.ya?ml|docker-compose\.ya?ml|dockerfile|gemfile(?:\.lock)?|application\.(?:properties|ya?ml)|appsettings(?:\.[^/]+)?\.json)(?:$|[/.])/i },
  { id: 'server-diagnostics', pattern: /(?:^|\/)(?:server-status|server-info|jmx-console|debug|console|jenkins|hudson|solr|kibana|elasticsearch)(?:$|[/?])/i },
  { id: 'api-discovery', pattern: /(?:^|\/)(?:swagger(?:-ui)?|api-docs|openapi|graphql|graphiql)(?:$|[./?])/i },
  { id: 'admin-console', pattern: /(?:^|\/)(?:manager\/html|host-manager\/html|owa\/auth|autodiscover\/autodiscover\.xml|remote\/login|vpn\/index\.html)(?:$|[/?])/i },
  { id: 'backup-archive', pattern: /(?:^|\/)(?:backup|site|www|web|database|db|config|env)(?:[-_.][^/?]+)?\.(?:zip|tar|tar\.gz|tgz|7z|rar|bak|old)(?:$|[/?])/i },
  { id: 'unexpected-server-script', pattern: /\.(?:asp|aspx|ashx|jsp|jspx|cgi|pl)(?:$|[/?])/i },
];

const HIGH_CONFIDENCE_METHODS = new Set(['CONNECT', 'DEBUG', 'PROPFIND', 'TRACE', 'TRACK']);
const INJECTION_PAYLOAD_PATTERN = /(?:union(?:%20|\s|\+)+select|sleep(?:%28|\()|benchmark(?:%28|\()|<script|%3cscript|\$\{jndi:|(?:%3b|;)(?:cat|wget|curl|bash|sh)(?:%20|\s|\+))/i;

function normalizeProbeTarget(value) {
  let target = String(value || '/').slice(0, 4096).normalize('NFKC');
  target = target.replace(/[\\\u2215\u2044\uff0f]/g, '/');
  for (let pass = 0; pass < 3; pass += 1) {
    try {
      const decoded = decodeURIComponent(target);
      if (decoded === target) break;
      target = decoded.normalize('NFKC').replace(/[\\\u2215\u2044\uff0f]/g, '/');
    } catch {
      break;
    }
  }
  return target.replace(/[\u0000-\u001f\u007f]/g, '').toLowerCase();
}

function isTraversalTarget(target) {
  return /(?:^|\/)\.\.(?:\/|$)|\.\.\/|\.\.\\|\.{4,}\/{1,2}/.test(target);
}

function looksLikeAutomatedRootNoise(target) {
  if (!target.startsWith('/?')) return false;
  let params;
  try {
    params = new URL(`http://emuhub.invalid${target}`).searchParams;
  } catch {
    return false;
  }
  if (params.size < 2 || params.size > 8) return false;
  let randomish = 0;
  for (const [key, value] of params) {
    if (/^(?:_|_?[a-z0-9]{1,12})$/i.test(key) && /^[a-z0-9_-]{4,32}$/i.test(value)) randomish += 1;
  }
  return randomish >= 2;
}

function isKnownFrontendClientBootstrapTarget(target) {
  if (!target.startsWith('/?')) return false;
  let params;
  try {
    params = new URL(`http://emuhub.invalid${target}`).searchParams;
  } catch {
    return false;
  }
  const allowedKeys = new Set(['client', 'shell', 'source', 'fps']);
  if ([...params.keys()].some(key => !allowedKeys.has(key))) return false;
  if (params.getAll('client').length !== 1 || params.get('client') !== 'webos') return false;
  if (params.getAll('shell').length !== 1 || params.get('shell') !== 'lg-webos') return false;
  if (params.getAll('source').some(value => !/^(?:webos-app|webos-smoke)$/.test(value))) return false;
  if (params.getAll('fps').some(value => !/^(?:show|hide)$/.test(value))) return false;
  return params.size >= 2 && params.size <= 4;
}

function classifyFrontendProbe(requestTarget, { referrer = '', method = 'GET' } = {}) {
  const target = normalizeProbeTarget(requestTarget);
  const pathEnd = target.search(/[?#]/);
  const targetPath = pathEnd === -1 ? target : target.slice(0, pathEnd);
  // RetroAchievements clients intentionally use this PHP-compatible route.
  // Keep the exception exact so unrelated PHP probes remain classified.
  if (/^\/api\/ra\/dorequest\.php$/i.test(targetPath)) {
    return { severity: 'none', rule: '', target };
  }

  const requestMethod = String(method || '').trim().toUpperCase();
  // Native desktop streams are authenticated WebDAV endpoints. Rclone must
  // PROPFIND the root and nested folders before it can mount a game.
  if (requestMethod === 'PROPFIND'
    && /^\/api\/desktop-native\/session\/[0-9a-f-]{36}\/stream(?:\/|$)/i.test(targetPath)
    && !INJECTION_PAYLOAD_PATTERN.test(target)
    && !isTraversalTarget(targetPath)
    && !HIGH_CONFIDENCE_PROBE_RULES.some(rule => rule.pattern.test(targetPath))) {
    return { severity: 'none', rule: '', target };
  }

  if (HIGH_CONFIDENCE_METHODS.has(requestMethod)) {
    return { severity: 'high', rule: 'unexpected-http-method', target };
  }

  if (INJECTION_PAYLOAD_PATTERN.test(target)) {
    return { severity: 'high', rule: 'injection-payload', target };
  }

  for (const rule of HIGH_CONFIDENCE_PROBE_RULES) {
    if (rule.pattern.test(targetPath)) {
      return { severity: 'high', rule: rule.id, target };
    }
  }

  if (isTraversalTarget(targetPath) && /(?:passwd|shadow|\.ssh|credentials|\.env|\.git|wp-config)/i.test(targetPath)) {
    return { severity: 'high', rule: 'sensitive-path-traversal', target };
  }

  const normalizedReferrer = normalizeProbeTarget(referrer);
  if (
    /(?:google\.[^/]+\/search|bing\.com\/search|duckduckgo\.com\/)(?:[^#]*[?&](?:q|query)=)/i.test(normalizedReferrer)
    && /(?:\.env|\.git|wp-config|wp-login|phpmyadmin|etc\/passwd|id_rsa|aws\/credentials|webshell)/i.test(normalizedReferrer)
  ) {
    return { severity: 'medium', rule: 'malicious-search-referrer', target };
  }

  if (!isKnownFrontendClientBootstrapTarget(target) && looksLikeAutomatedRootNoise(target)) {
    return { severity: 'noise', rule: 'random-root-query', target };
  }
  return { severity: 'none', rule: '', target };
}

function summarizeFrontendVisitorThreat(visitor, { blocked = false, privateAddress = false } = {}) {
  const paths = [...new Set([...(Array.isArray(visitor?.paths) ? visitor.paths : []), visitor?.lastPath].filter(Boolean))];
  const referrer = visitor?.lastReferrer || '';
  const evidence = [];
  const seen = new Set();
  for (const requestTarget of paths) {
    const classification = classifyFrontendProbe(requestTarget, { referrer });
    if (classification.severity === 'none') continue;
    const key = `${classification.severity}:${classification.rule}:${classification.target}`;
    if (seen.has(key)) continue;
    seen.add(key);
    evidence.push(classification);
  }
  evidence.sort((left, right) => {
    const rank = { high: 3, medium: 2, noise: 1, none: 0 };
    return (rank[right.severity] || 0) - (rank[left.severity] || 0);
  });

  const primary = evidence[0] || { severity: 'none', rule: '', target: '' };
  let status = 'allowed';
  if (blocked) status = 'blocked';
  else if (primary.severity !== 'none' && privateAddress) status = 'local-review';
  else if (primary.severity === 'high') status = 'action-required';
  else if (primary.severity !== 'none') status = 'watching';

  return {
    status,
    severity: primary.severity,
    rule: primary.rule,
    target: primary.target,
    evidenceCount: evidence.length,
    rules: [...new Set(evidence.map(entry => entry.rule).filter(Boolean))].slice(0, 6),
  };
}

function createVisitorOffenseTracker({
  windowMs = 10 * 60 * 1000,
  mediumThreshold = 3,
  noiseThreshold = 20,
  maxEntries = 8192,
  now = () => Date.now(),
} = {}) {
  const entries = new Map();

  function prune(currentTime = now()) {
    for (const [ip, state] of entries) {
      if (!state || state.resetAt <= currentTime) entries.delete(ip);
    }
    while (entries.size >= maxEntries) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
  }

  function note(ip, severity) {
    if (severity === 'high') return { shouldBlock: true, count: 1, threshold: 1 };
    const threshold = severity === 'medium' ? mediumThreshold : severity === 'noise' ? noiseThreshold : Infinity;
    if (!Number.isFinite(threshold)) return { shouldBlock: false, count: 0, threshold };
    const currentTime = now();
    prune(currentTime);
    let state = entries.get(ip);
    if (!state || state.resetAt <= currentTime) {
      state = { medium: 0, noise: 0, resetAt: currentTime + windowMs };
    }
    state[severity] += 1;
    entries.delete(ip);
    entries.set(ip, state);
    return { shouldBlock: state[severity] >= threshold, count: state[severity], threshold };
  }

  function clear(ip) {
    entries.delete(ip);
  }

  return { clear, note, size: () => entries.size };
}

module.exports = {
  classifyFrontendProbe,
  createVisitorOffenseTracker,
  isKnownFrontendClientBootstrapTarget,
  looksLikeAutomatedRootNoise,
  normalizeProbeTarget,
  summarizeFrontendVisitorThreat,
};
