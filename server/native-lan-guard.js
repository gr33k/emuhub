'use strict';

function ipv4Number(value) {
  const ip = String(value || '').replace(/^::ffff:/, '');
  const parts = ip.split('.');
  if (parts.length !== 4 || parts.some(part => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return null;
  return parts.reduce((result, part) => ((result << 8) | Number(part)) >>> 0, 0);
}

function isDirectNativeLanRequest(req, cidr = process.env.NATIVE_GUEST_LAN_CIDR || '') {
  const [network, widthText] = String(cidr || '').split('/');
  const networkValue = ipv4Number(network);
  const peerValue = ipv4Number(req.socket?.remoteAddress);
  const width = Number(widthText);
  if (networkValue === null || peerValue === null || !Number.isInteger(width) || width < 8 || width > 32) return false;
  const headers = req.headers || {};
  if (['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'cf-connecting-ip', 'true-client-ip', 'x-client-ip']
    .some(name => headers[name])) return false;
  const mask = width === 32 ? 0xffffffff : (0xffffffff << (32 - width)) >>> 0;
  return (networkValue & mask) === (peerValue & mask);
}

module.exports = { isDirectNativeLanRequest };
