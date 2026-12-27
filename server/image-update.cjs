'use strict';

// Use the same ordered list as emuhub.sh. Never access the Docker socket or execute a pull.
const channel = 'https://raw.githubusercontent.com/gr33k/emuhub/main/scripts/release/compose-releases.txt';
const version = /^v(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?$/;
const valid = tag => typeof tag === 'string' && tag.length <= 64 && version.test(tag);

function checkList(installed, text) {
  const tags = new Set(), hashes = new Set();
  let latest, digest;
  for (const line of text.trim().split(/\r?\n/)) {
    const [tag, hash, extra] = line.split(/\s+/);
    if (!valid(tag) || !/^sha256:[a-f0-9]{64}$/.test(hash || '') || extra !== undefined ||
        tags.has(tag) || hashes.has(hash)) throw new Error('Invalid release list');
    tags.add(tag);
    hashes.add(hash);
    latest = tag;
    digest = hash;
  }
  if (!tags.has(installed)) return { status: 'unknown' };
  if (installed === latest) return { status: 'current', installed };
  const parts = tag => version.exec(tag).slice(1).map(n => n === undefined ? Infinity : Number(n));
  const a = parts(installed), b = parts(latest);
  const first = a.findIndex((n,i) => n !== b[i]);
  return first >= 0 && b[first] > a[first]
    ? { status: 'available', installed, latest, digest }
    : { status: 'unknown' };
}

const contents = 'https://api.github.com/repos/gr33k/emuhub/contents/scripts/release/compose-releases.txt?ref=main';

async function readChannel(request, track, installed) {
  // Retry a failed transfer, never a complete but invalid manifest.
  for (const base of [channel, contents]) {
    let url = track === 'nightly' ? base.replace('compose-releases', 'nightly-releases') : base;
    // An upgrade can inherit the old build's cached list before the new entry propagates.
    if (track === 'nightly' && base === channel) url += '?installed=' + installed;
    let text = '';
    try {
      const response = await request(url, {
        redirect: 'error', signal: AbortSignal.timeout(4000),
        headers: { 'User-Agent': 'EmuHub-Admin', Accept: 'application/vnd.github.raw+json' },
      });
      if (!response.ok) {
        await response.body?.cancel();
        continue;
      }
      for await (const chunk of response.body) {
        text += Buffer.from(chunk).toString('latin1');
        if (text.length > 65536) break;
      }
    } catch {
      continue;
    }
    if (text.length > 65536) throw new Error('Oversized release list');
    return text;
  }
  throw new Error('Unavailable');
}

function createImageCheck({ installed = process.env.EMUHUB_RELEASE, track = process.env.EMUHUB_UPDATE_CHANNEL ?? 'beta',
  request = globalThis.fetch, now = Date.now } = {}) {
  let pending, cached, expires = 0;
  async function refresh() {
    try {
      cached = checkList(installed, await readChannel(request, track, installed));
      if (track === 'nightly') cached = { ...cached, channel: track };
    } catch {
      cached = { status: 'unknown' };
    }
    expires = now() + (cached.status === 'unknown' ? 60000 : 3600000);
    return cached;
  }
  return async () => {
    if (!valid(installed)) return { status: 'unversioned' };
    if (track !== 'nightly' && track !== 'beta') return { status: 'unknown' };
    if (cached && now() < expires) return cached;
    pending ??= refresh().finally(() => { pending = null; });
    return pending;
  };
}

// Only the host helper can service this socket. Never send commands, paths
// or URLs. A new random challenge replaces the old one after each request.
function exchange(message) {
  return new Promise(resolve => {
    const socket = require('node:net').connect('\0emuhub-update-v1');
    let result = '';
    socket.setTimeout(2000, () => socket.destroy());
    socket.on('error', () => resolve(''));
    socket.on('close', () => resolve(''));
    socket.on('data', chunk => {
      result += chunk.toString();
      if (result.length > 48) socket.destroy();
    });
    socket.on('end', () => resolve(result));
    socket.end(message);
  });
}

async function offer(update, send = exchange) {
  if (update.status !== 'available') return update;
  const challenge = await send('check');
  return /^[a-f0-9]{48}$/.test(challenge) ? { ...update, challenge } : update;
}

async function confirm(update, body, send = exchange) {
  if (update.status !== 'available' || body?.confirmed !== true ||
      body.installed !== update.installed || body.latest !== update.latest ||
      body.digest !== update.digest || typeof body.challenge !== 'string' ||
      !/^[a-f0-9]{48}$/.test(body.challenge)) return false;
  return await send([body.challenge, update.installed, update.latest, update.digest].join(' ')) === 'accepted';
}

module.exports = { createImageCheck, checkList, offer, confirm };
