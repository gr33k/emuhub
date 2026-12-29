'use strict';

const { BlockList, isIP } = require('node:net');
const { parseTrustedProxyIps } = require('./auth-security');

const local = new BlockList();
for (const [network, prefix] of [
  ['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12],
  ['192.168.0.0', 16], ['169.254.0.0', 16],
]) local.addSubnet(network, prefix);
local.addAddress('::1', 'ipv6');
local.addSubnet('fc00::', 7, 'ipv6');
local.addSubnet('fe80::', 10, 'ipv6');

function privateAddress(address) {
  const family = isIP(address);
  return family !== 0 && local.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

const clientHeaders = ['x-real-ip', 'x-forwarded-for', 'cf-connecting-ip', 'true-client-ip', 'x-client-ip'];

function managementNetwork(trusted = process.env.TRUSTED_PROXY_IPS) {
  const proxies = parseTrustedProxyIps(trusted);
  function trust(address) {
    return privateAddress(address) && proxies.has(address.replace(/^::ffff:/i, ''));
  }

  function allowed(req) {
    const peer = req.socket?.remoteAddress;
    if (!privateAddress(peer)) return false;
    const headers = req.headers;
    const forwarded = clientHeaders.some(key => key in headers)
      || 'forwarded' in headers || 'x-forwarded-host' in headers || 'x-forwarded-proto' in headers;
    // A configured proxy must positively identify the private client. A private
    // proxy socket by itself says nothing about the address of the visitor.
    if (!trust(peer)) return !forwarded;
    if ('forwarded' in headers) return false;
    if (!('x-real-ip' in headers || 'x-forwarded-for' in headers)) return false;
    return clientHeaders.every(key => !(key in headers) || (
      typeof headers[key] === 'string' && headers[key].split(',').every(ip => privateAddress(ip.trim()))
    ));
  }

  function guard(req, res, next) {
    if (allowed(req)) return next();
    return res.status(403).set('Cache-Control', 'no-store').end();
  }
  return { trust, guard };
}

module.exports = { managementNetwork };
