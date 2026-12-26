const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function hasSegaCdBootHeaderBytes(head) {
  return head.toString('ascii', 0, 16).startsWith('SEGADISCSYSTEM') ||
    head.toString('ascii', 16, 32).startsWith('SEGADISCSYSTEM');
}

function hasSegaCdBootHeader(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(64);
    fs.readSync(fd, head, 0, head.length, 0);
    return hasSegaCdBootHeaderBytes(head);
  } finally { fs.closeSync(fd); }
}

function segaCdCueDataTrack(cuePath) {
  const text = fs.readFileSync(cuePath, 'utf8');
  const image = /^\s*FILE\s+"([^"/\\]+)"\s+BINARY/im.exec(text)?.[1];
  if (!image || !/^\s*TRACK\s+01\s+MODE1(?:\/2048|\/2352)?/im.test(text)) return null;
  const target = path.join(path.dirname(cuePath), image);
  return fs.existsSync(target) && fs.statSync(target).isFile() ? target : null;
}

function cachedSegaCdZipHasBootHeader(zipPath) {
  const entries = execFileSync('unzip', ['-Z1', zipPath], {
    encoding: 'utf8', timeout: 30000, maxBuffer: 64 * 1024,
  }).trim().split('\n');
  const cue = entries.find(name => /^[^/\\]+\.cue$/i.test(name));
  if (!cue) return false;
  const cueText = execFileSync('unzip', ['-p', zipPath, cue], {
    encoding: 'utf8', timeout: 30000, maxBuffer: 64 * 1024,
  });
  const image = /^\s*FILE\s+"([^"/\\]+)"\s+BINARY/im.exec(cueText)?.[1];
  if (!image || !entries.includes(image) ||
      !/^\s*TRACK\s+01\s+MODE1(?:\/2048|\/2352)?/im.test(cueText)) return false;
  const head = execFileSync('sh', ['-c', 'unzip -p "$1" "$2" | head -c 64', '_', zipPath, image], {
    timeout: 30000, maxBuffer: 1024,
  });
  return hasSegaCdBootHeaderBytes(head);
}

module.exports = { hasSegaCdBootHeader, segaCdCueDataTrack, cachedSegaCdZipHasBootHeader };
