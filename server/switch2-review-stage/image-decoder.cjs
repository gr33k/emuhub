'use strict';
const { execFileSync } = require('node:child_process');
const { normalizePng, identifyPng } = require('../../verified-media-adapter/adapter');

function validateImage(raw, role) {
  const pngInput = Buffer.isBuffer(raw) &&
    raw.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  if (role === 'logo' && !pngInput) throw new Error('WHEEL_PNG_REQUIRED');
  const bytes = normalizePng(raw);
  const info = identifyPng(bytes);
  const transparent = execFileSync('identify', [
    '-limit', 'memory', '96MiB', '-limit', 'disk', '0',
    '-format', '%[opaque]', 'png:-',
  ], { input: bytes, timeout: 5000, maxBuffer: 64 })
    .toString('ascii').trim().toLowerCase() === 'false';
  if (role === 'logo' && !transparent) throw new Error('WHEEL_TRANSPARENCY_REQUIRED');
  return { bytes, width: info.width, height: info.height, transparent };
}
module.exports = { validateImage };
