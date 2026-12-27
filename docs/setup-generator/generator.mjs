const MODES = new Set(['lan-http', 'lan-https', 'public-npm']);
const TOKEN = /^[A-Za-z0-9][A-Za-z0-9./:@_-]*$/;
const HOST = /^[A-Za-z0-9][A-Za-z0-9.-]*$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ipv4(value, name) {
  const parts = String(value || '').split('.');
  if (parts.length !== 4 || parts.some(part => !/^\d{1,3}$/.test(part) || Number(part) > 255)) {
    throw new Error(`${name} must be an IPv4 address`);
  }
  return parts.map(Number);
}

function privateAddress(parts) {
  return parts[0] === 10 || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] === 192 && parts[1] === 168);
}

function proxyNetwork(subnetValue, ipValue) {
  const [baseValue, prefixValue, ...extra] = String(subnetValue || '').split('/');
  const base = ipv4(baseValue, 'Proxy subnet');
  const proxy = ipv4(ipValue, 'Proxy IP');
  const prefix = Number(prefixValue);
  if (extra.length || !Number.isInteger(prefix) || prefix < 16 || prefix > 29) throw new Error('Proxy subnet needs a private /16 to /29 IPv4 CIDR');
  if (!privateAddress(base) || !privateAddress(proxy)) throw new Error('Proxy addresses must be private');
  const asNumber = parts => parts.reduce((value, part) => ((value << 8) | part) >>> 0, 0);
  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  const network = (asNumber(base) & mask) >>> 0;
  const peer = asNumber(proxy);
  if (asNumber(base) !== network || ((peer & mask) >>> 0) !== network || peer === network || peer === ((network | (~mask >>> 0)) >>> 0)) {
    throw new Error('Proxy IP must be a usable address inside the chosen subnet');
  }
  return { subnet: `${base.join('.')}/${prefix}`, ip: proxy.join('.') };
}

function port(value, name) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 65535) throw new Error(`${name} must be a port from 1 to 65535`);
  return number;
}

function safeHost(value, name) {
  const host = String(value || '').trim();
  if (!HOST.test(host) || host.includes('..')) throw new Error(`${name} must be a hostname or IPv4 address, without a scheme or port`);
  return host;
}

export function setupAddress(plan) {
  const host = plan.mode === 'public-npm' ? 'localhost' : plan.lanHost;
  // Never send the private fragment to arbitrary domains, non-canonical IP
  // spellings or the public Web Player.
  if (host !== 'localhost' && host !== '127.0.0.1') {
    const parts = ipv4(host, 'Docker host');
    if (!privateAddress(parts) || parts.join('.') !== host) throw new Error('Enter your private LAN IPv4 address or localhost.');
  }
  return plan.mode === 'lan-https' ? 'https://' + host + ':3443' : 'http://' + host + ':' + plan.managementPort;
}

export function makePlan(input, catalog) {
  const verifier = input.setupVerifier || '';
  if (verifier && !/^[0-9a-f]{64}$/.test(verifier)) throw new Error('Invalid setup fingerprint');
  const mode = String(input.mode || 'lan-http');
  if (!MODES.has(mode)) throw new Error('Choose a supported network mode');
  const image = String(input.image || '').trim();
  if (!TOKEN.test(image) || image.includes('//')) throw new Error('Enter an image tag or digest you are authorized to use');
  const lanHost = safeHost(input.lanHost || (mode === 'lan-https' ? '' : 'localhost'), 'LAN host');
  const frontendPort = port(input.frontendPort || 8080, 'Frontend port');
  const managementPort = port(input.managementPort || 3000, 'Management port');
  if (frontendPort === managementPort) throw new Error('Frontend and management ports must differ');
  const selected = new Set(input.systemIds || []);
  if (!Array.isArray(input.systemIds)) throw new Error('System selection must be a list');
  if (!selected.size) throw new Error('Select at least one system');
  const known = new Map(catalog.systems.map(system => [system.id, system]));
  for (const id of selected) if (!known.has(id)) throw new Error(`Unknown system: ${id}`);
  const systems = [...selected].map(id => known.get(id)).sort((a, b) => a.id.localeCompare(b.id));
  for (const system of systems) {
    if (!/^[A-Za-z0-9_-]+$/.test(system.id) || !/^\/roms\/[A-Za-z0-9_/-]+$/.test(system.romPath)) {
      throw new Error(`Unsafe ROM path for ${system.id}`);
    }
  }

  let domain = '';
  let email = '';
  let password = '';
  let proxy = null;
  if (mode === 'public-npm') {
    domain = safeHost(input.domain, 'Public domain');
    if (!domain.includes('.')) throw new Error('Public mode needs a domain you control');
    email = String(input.npmEmail || '').trim();
    password = String(input.npmPassword || '').trim();
    if (!EMAIL.test(email)) throw new Error('Enter an email address for the proxy administrator');
    if (!/^[A-Za-z0-9_-]{20,}$/.test(password)) throw new Error('Generate a 20+ character proxy password');
    proxy = proxyNetwork(input.proxySubnet || '172.30.17.0/24', input.proxyIp || '172.30.17.11');
  }

  const volumes = [
    '  - ./config:/config',
    '  - ./data:/data',
    ...systems.map(s => `  - /mnt/games/${s.id}:${s.romPath}:ro`),
  ].join('\n');
  const https = mode === 'lan-https';
  const publicProxy = mode === 'public-npm';
  const sharedEnvironment = [
    `  LAN_HTTPS_ENABLED: "${https}"`,
    ...(https ? [
      `  LAN_HTTPS_HOSTS: "${lanHost}"`,
      '  FRONTEND_HTTPS_PORT: "8443"',
      '  MANAGEMENT_HTTPS_PORT: "3443"',
      `  FRONTEND_PUBLIC_URL: "https://${lanHost}:8443"`,
    ] : publicProxy ? [] : [`  FRONTEND_PUBLIC_PORT: "${frontendPort}"`]),
    ...(publicProxy ? [
      '  FRONTEND_PUBLIC_URL: "https://${EMUHUB_DOMAIN}"',
      '  TRUSTED_PROXY_IPS: "${EMUHUB_PROXY_IP}"',
    ] : []),
  ].join('\n');
  const frontendPorts = publicProxy ? '' : `    ports:\n      - "${frontendPort}:80"${https ? '\n      - "8443:8443"' : ''}\n`;
  const managementPorts = `    ports:\n      - "${publicProxy ? '127.0.0.1:' : ''}${managementPort}:3000"${https ? '\n      - "3443:3443"' : ''}\n`;
  const network = publicProxy ? '    networks: [emuhub]\n' : '';
  const needsEnv = publicProxy || image !== 'gr33k420/emuhub:beta';
  const imageRef = needsEnv ? '${EMUHUB_IMAGE:?Set EMUHUB_IMAGE in .env}' : '${EMUHUB_IMAGE:-gr33k420/emuhub:beta}';
  const compose = `# Replace /mnt/games/... on the left with full paths on your Docker host.
x-emuhub-volumes: &emuhub-volumes
${volumes}

x-emuhub-environment: &emuhub-environment
${sharedEnvironment}

services:
  frontend:
    image: ${imageRef}
    environment:
      <<: *emuhub-environment
      SERVER_MODE: frontend
      FRONTEND_PORT: "80"
${frontendPorts}    volumes: *emuhub-volumes
${network}    restart: unless-stopped

  management:
    image: ${imageRef}
    environment:
      <<: *emuhub-environment
      SERVER_MODE: management
      MANAGEMENT_PORT: "3000"${verifier ? `\n      EMUHUB_FIRST_ADMIN_SHA256: "${verifier}"` : ''}
${managementPorts}    volumes: *emuhub-volumes
${network}    restart: unless-stopped
${publicProxy ? `
  proxy:
    image: jc21/nginx-proxy-manager:2.16.0
    environment:
      INITIAL_ADMIN_EMAIL: \${NPM_ADMIN_EMAIL:?Set proxy admin email}
      INITIAL_ADMIN_PASSWORD: \${NPM_ADMIN_PASSWORD:?Set proxy admin password}
    ports:
      - "80:80"
      - "443:443"
      - "127.0.0.1:81:81"
    volumes:
      - ./proxy/data:/data
      - ./proxy/letsencrypt:/etc/letsencrypt
    networks:
      emuhub:
        ipv4_address: \${EMUHUB_PROXY_IP:?Choose the proxy address}
    restart: unless-stopped

networks:
  emuhub:
    ipam:
      config:
        - subnet: \${EMUHUB_PROXY_SUBNET:?Choose an unused private subnet}
` : ''}`;
  const env = [
    `EMUHUB_IMAGE=${image}`,
    ...(publicProxy ? [`EMUHUB_DOMAIN=${domain}`, `NPM_ADMIN_EMAIL=${email}`, `NPM_ADMIN_PASSWORD=${password}`, `EMUHUB_PROXY_SUBNET=${proxy.subnet}`, `EMUHUB_PROXY_IP=${proxy.ip}`] : []),
  ].join('\n') + '\n';
  const warnings = [
    ...(mode === 'lan-http' ? [selected.has('psp')
      ? 'Keep both ports private. Playing PSP from another device? Choose Advanced > LAN / HTTPS before downloading. HTTP works for PSP only on localhost.'
      : 'Keep both ports private. Some games need HTTPS.'] : []),
    ...(https ? ['The built-in certificate is self-signed. Each browser/device must trust it once; no software can remove a browser trust warning without a trusted certificate.'] : []),
    ...(publicProxy ? ['The proxy is installed but its host and certificate still require first-run setup. Keep its admin port and EmuHub management private; only forward ports 80/443. Check that your chosen Docker subnet does not overlap your LAN or VPN.'] : []),
  ];
  const folders = ['config', 'data', ...systems.map(s => `/mnt/games/${s.id}`), ...(publicProxy ? ['proxy/data', 'proxy/letsencrypt'] : [])];
  return { compose, env, needsEnv, warnings, folders, mode, lanHost, frontendPort, managementPort, domain };
}
