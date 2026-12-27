const assert = require('node:assert/strict');
const test = require('node:test');

const {
  buildCertificateAltNames,
  certificateCoversAltNames,
  getNetworkDeploymentSummary,
  normalizeLanHttpsHosts,
  normalizeTrustedProxyIps,
  resolveGeneratedTrustedProxyIps,
} = require('./network-deployment');

test('normalizes, validates, sorts, and deduplicates trusted proxy peers', () => {
  assert.deepEqual(
    normalizeTrustedProxyIps('172.27.0.1, ::ffff:10.0.0.8, invalid, 172.27.0.1'),
    ['10.0.0.8', '172.27.0.1'],
  );
});

test('Admin and Web share the same LAN names even when the container addresses change', () => {
  const source = require('node:fs').readFileSync(require.resolve('./server.js'), 'utf8');
  const start = source.indexOf('function getLocalCertificateAltNames()');
  const end = source.indexOf('function existingCertificateCoversAltNames', start);
  assert.ok(start >= 0 && end > start);
  const hosts = 'player.example.test,192.168.1.12';
  for (const address of ['172.28.1.2', '172.28.1.3', '172.29.2.8']) {
    const result = require('node:vm').runInNewContext(source.slice(start, end) + 'getLocalCertificateAltNames()', {
      LAN_HTTPS_HOSTS: hosts, buildCertificateAltNames,
      os: { networkInterfaces: () => ({ eth0: [{ address, internal: false }] }) },
    });
    assert.deepEqual(result, buildCertificateAltNames(hosts));
  }
});

test('accepts LAN IPs and FQDNs while rejecting unsafe certificate host input', () => {
  assert.deepEqual(
    normalizeLanHttpsHosts('192.168.10.44, EmuHub.Example.com, https://games.example.com:8443/path, bad host'),
    ['192.168.10.44', 'emuhub.example.com', 'games.example.com'],
  );
  assert.deepEqual(
    buildCertificateAltNames('192.168.10.44,emuhub.example.com', ['172.27.0.2']),
    ['DNS:emuhub.example.com', 'DNS:localhost', 'IP:127.0.0.1', 'IP:172.27.0.2', 'IP:192.168.10.44', 'IP:::1'],
  );
});

test('detects whether an existing certificate covers every required SAN', () => {
  const output = 'X509v3 Subject Alternative Name:\n    DNS:localhost, DNS:emuhub.example.com, IP Address:127.0.0.1, IP Address:0:0:0:0:0:0:0:1, IP Address:192.168.10.44';
  assert.equal(certificateCoversAltNames(output, [
    'DNS:localhost',
    'DNS:emuhub.example.com',
    'IP:::1',
    'IP:192.168.10.44',
  ]), true);
  assert.equal(certificateCoversAltNames(output, ['DNS:missing.example.com']), false);
});

test('returns a safe admin deployment summary without unrelated environment data', () => {
  assert.deepEqual(getNetworkDeploymentSummary({
    LAN_HTTPS_HOSTS: '192.168.10.44,emuhub.example.com',
    TRUSTED_PROXY_IPS: '172.27.0.1,10.0.0.8',
    SOME_SECRET: 'do-not-return',
  }), {
    lanHttpsHosts: ['192.168.10.44', 'emuhub.example.com'],
    trustedProxyIps: ['10.0.0.8', '172.27.0.1'],
    trustedProxyIpsConfigured: true,
  });
  assert.deepEqual(getNetworkDeploymentSummary({}), {
    lanHttpsHosts: [],
    trustedProxyIps: [],
    trustedProxyIpsConfigured: false,
  });
});

test('compose generation preserves an existing trusted peer before runtime fallback', () => {
  assert.equal(
    resolveGeneratedTrustedProxyIps(
      { TRUSTED_PROXY_IPS: '172.30.0.1' },
      { TRUSTED_PROXY_IPS: '172.27.0.1' },
    ),
    '172.30.0.1',
  );
  assert.equal(
    resolveGeneratedTrustedProxyIps({}, { TRUSTED_PROXY_IPS: '172.27.0.1' }),
    '172.27.0.1',
  );
});
