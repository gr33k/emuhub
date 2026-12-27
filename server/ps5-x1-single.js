'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawn} = require('node:child_process');
const manifest = require('./native-media-catalog.cjs').load('x1-single-media-manifest.json');
const bySource = new Map(manifest.map((row) => [row.source, row]));
const MAX_ARCHIVE = 2 * 1024 * 1024;
const MAX_MEMBER = 8 * 1024 * 1024;

function sha(bytes) { return crypto.createHash('sha256').update(bytes).digest('hex'); }
function resolvePS5X1(romsRoot, sourceName) {
  const pin = bySource.get(sourceName);
  if (!pin || typeof sourceName !== 'string' || sourceName.length > 200 ||
      /[\\/\0]/.test(sourceName) || sourceName === '.' || sourceName === '..' ||
      !['d88','2d','tap'].includes(pin.extension) ||
      !Number.isSafeInteger(pin.member_bytes) || pin.member_bytes < 1 || pin.member_bytes > MAX_MEMBER ||
      !Number.isSafeInteger(pin.archive_bytes) || pin.archive_bytes < 1 || pin.archive_bytes > MAX_ARCHIVE) return null;
  try {
    const directory = fs.realpathSync(path.join(romsRoot, 'x1'));
    const archivePath = path.join(directory, sourceName);
    const st = fs.lstatSync(archivePath);
    if (!st.isFile() || st.isSymbolicLink() || st.size !== pin.archive_bytes ||
        path.dirname(fs.realpathSync(archivePath)) !== directory) return null;
    if (sha(fs.readFileSync(archivePath)) !== pin.archive_sha256) return null;
    return {archivePath, pin};
  } catch { return null; }
}

function extractPS5X1(selected) {
  return new Promise((resolve, reject) => {
    const {archivePath, pin} = selected;
    const child = spawn('7z', ['x','-so','-bd','-mmt=1','-spd',archivePath,pin.member],
      {stdio:['ignore','pipe','ignore']});
    const chunks = [];
    let size = 0, failed = false;
    const timer = setTimeout(() => { failed = true; child.kill(); }, 15000);
    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      if (size > pin.member_bytes || size > MAX_MEMBER) { failed = true; child.kill(); return; }
      chunks.push(chunk);
    });
    child.on('error', (err) => { failed = true; clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (failed || code !== 0 || size !== pin.member_bytes) return reject(new Error('X1 extraction failed'));
      const bytes = Buffer.concat(chunks, size);
      if (sha(bytes) !== pin.member_sha256) return reject(new Error('X1 member hash mismatch'));
      resolve(bytes);
    });
  });
}
module.exports = {resolvePS5X1, extractPS5X1};
