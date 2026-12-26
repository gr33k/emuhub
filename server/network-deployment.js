const net = require('node:net');
const { normalizeIp, parseTrustedProxyIps } = require('./auth-security');

function normalizeTrustedProxyIps(value) {
  return [...parseTrustedProxyIps(value)].sort();
}

function normalizeIpv6(value) {
  if (net.isIP(value) !== 6) return value;
  try {
    return new URL(`http://[${value}]/`).hostname.replace(/^\[|\]$/g, '');
  } catch {
    return value.toLowerCase();
  }
}

function normalizeLanHttpsHost(value) {
  let host = String(value || '').trim();
  if (!host) return '';
  if (/^https?:\/\//i.test(host)) {
    try { host = new URL(host).hostname; } catch { return ''; }
  }
  host = host.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  const ip = normalizeIp(host);
  if (ip) return normalizeIpv6(ip);
  if (host.length > 253 || !host.includes('.')) return host === 'localhost' ? host : '';
  const labels = host.split('.');
  if (!labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return '';
  return host;
}

function normalizeLanHttpsHosts(value) {
  return [...new Set(String(value || '').split(',').map(normalizeLanHttpsHost).filter(Boolean))].sort();
}

function buildCertificateAltNames(configuredHosts = '', interfaceAddresses = []) {
  const hosts = new Set(['localhost', '127.0.0.1', '::1']);
  for (const value of [...normalizeLanHttpsHosts(configuredHosts), ...interfaceAddresses]) {
    const host = normalizeLanHttpsHost(value);
    if (host) hosts.add(host);
  }
  return [...hosts]
    .map(host => (net.isIP(host) ? `IP:${normalizeIpv6(host)}` : `DNS:${host}`))
    .sort();
}

function parseOpenSslAltNames(output = '') {
  const names = new Set();
  for (const match of String(output).matchAll(/DNS:([^,\s]+)|IP Address:([^,\s]+)/g)) {
    if (match[1]) names.add(`DNS:${match[1].toLowerCase()}`);
    if (match[2]) names.add(`IP:${normalizeIpv6(match[2])}`);
  }
  return names;
}

function certificateCoversAltNames(output, requiredAltNames) {
  const present = parseOpenSslAltNames(output);
  return requiredAltNames.every(name => present.has(name));
}

function getNetworkDeploymentSummary(env = process.env) {
  const trustedProxyIps = normalizeTrustedProxyIps(env.TRUSTED_PROXY_IPS || '');
  const lanHttpsHosts = normalizeLanHttpsHosts(env.LAN_HTTPS_HOSTS || '');
  return {
    lanHttpsHosts,
    trustedProxyIps,
    trustedProxyIpsConfigured: trustedProxyIps.length > 0,
  };
}

function resolveGeneratedTrustedProxyIps(existingEnv = {}, env = process.env) {
  const source = existingEnv.TRUSTED_PROXY_IPS || env.TRUSTED_PROXY_IPS || '';
  return normalizeTrustedProxyIps(source).join(',');
}

module.exports = {
  buildCertificateAltNames,
  certificateCoversAltNames,
  getNetworkDeploymentSummary,
  normalizeLanHttpsHosts,
  normalizeTrustedProxyIps,
  resolveGeneratedTrustedProxyIps,
};
