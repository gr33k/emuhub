const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'server', 'server.js'), 'utf8');
const settingsSource = fs.readFileSync(path.join(root, 'src', 'pages', 'admin', 'AdminSettings.tsx'), 'utf8');
const composeSource = fs.readFileSync(path.join(root, 'docker-compose.yml'), 'utf8');

test('uses the built-in administrator account instead of legacy Basic Auth', () => {
  assert.equal(serverSource.includes('if (process.env.ADMIN_PASSWORD)'), false);
  assert.equal(serverSource.includes("emitEnvLine('ADMIN_PASSWORD'"), false);
  assert.equal(serverSource.includes('managementPasswordProtected:'), false);
  assert.match(serverSource, /DEPRECATED_ENV_KEYS = new Set\(\['ADMIN_PASSWORD'\]\)/);
  assert.match(settingsSource, /Account login active/);
});

test('lists effective trusted proxy peers and preserves them in generated Compose', () => {
  assert.match(serverSource, /_deployment: deployment/);
  assert.match(serverSource, /resolveGeneratedTrustedProxyIps\(existing\.env, process\.env\)/);
  assert.match(serverSource, /emitEnvLine\('TRUSTED_PROXY_IPS', trustedProxyIps/);
  assert.match(settingsSource, /networkDeployment\.trustedProxyIps\.map/);
  assert.equal(composeSource.split('\n').filter(line => line === '      TRUSTED_PROXY_IPS: "${TRUSTED_PROXY_IPS:-}"').length, 2);
});

test('keeps complete Nginx, Caddy, and Traefik blocks individually copyable', () => {
  assert.match(settingsSource, /const NGINX_PROXY_CONFIG/);
  assert.match(settingsSource, /proxy_set_header X-Forwarded-Host \$host;/);
  assert.match(settingsSource, /CopyableCodeBlock title="Nginx \/ Nginx Proxy Manager advanced configuration"/);
  assert.match(settingsSource, /CopyableCodeBlock title="Caddyfile — automatic HTTPS and renewal"/);
  assert.match(settingsSource, /CopyableCodeBlock title="Traefik Docker labels"/);
  assert.match(settingsSource, /aria-label={`Copy \${title}`}/);
});

test('supports explicit LAN certificate names and authenticated certificate download', () => {
  assert.match(serverSource, /const LAN_HTTPS_HOSTS = normalizeLanHttpsHosts/);
  assert.match(serverSource, /existingCertificateCoversAltNames/);
  assert.match(serverSource, /\/api\/admin\/network\/lan-certificate/);
  assert.match(settingsSource, /LAN certificate names/);
  assert.match(settingsSource, /Download certificate/);
  assert.equal(composeSource.split('\n').filter(line => line === '      LAN_HTTPS_HOSTS: "${LAN_HTTPS_HOSTS:-}"').length, 2);
});
