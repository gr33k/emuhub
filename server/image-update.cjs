'use strict';

// Use the same ordered list as emuhub.sh. Never access the Docker socket or execute a pull.
const channel = 'https://raw.githubusercontent.com/gr33k/emuhub/main/scripts/release/compose-releases.txt';
const version = /^v(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?$/;
const valid = tag => typeof tag === 'string' && tag.length <= 64 && version.test(tag);

function checkList(installed, text) {
  const tags = new Set(), hashes = new Set();
  let latest;
  for (const line of text.trim().split(/\r?\n/)) {
    const [tag, hash, extra] = line.split(/\s+/);
    if (!valid(tag) || !/^sha256:[a-f0-9]{64}$/.test(hash || '') || extra !== undefined ||
        tags.has(tag) || hashes.has(hash)) throw new Error('Invalid release list');
    tags.add(tag);
    hashes.add(hash);
    latest = tag;
  }
  if (!tags.has(installed)) return { status: 'unknown' };
  if (installed === latest) return { status: 'current', installed };
  const parts = tag => version.exec(tag).slice(1).map(n => n === undefined ? Infinity : Number(n));
  const a = parts(installed), b = parts(latest);
  const first = a.findIndex((n,i) => n !== b[i]);
  return first >= 0 && b[first] > a[first]
    ? { status: 'available', installed, latest }
    : { status: 'unknown' };
}

function createImageCheck({ installed = process.env.EMUHUB_RELEASE, request = globalThis.fetch, now = Date.now } = {}) {
  let pending, cached, expires = 0;
  async function refresh() {
    try {
      const response = await request(channel, { redirect: 'error', signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error('Unavailable');
      let text = '';
      for await (const chunk of response.body) {
        text += Buffer.from(chunk).toString('latin1');
        if (text.length > 65536) throw new Error('Oversized release list');
      }
      cached = checkList(installed, text);
    } catch {
      cached = { status: 'unknown' };
    }
    expires = now() + (cached.status === 'unknown' ? 15 * 60000 : 6 * 3600000);
    return cached;
  }
  return async () => {
    if (!valid(installed)) return { status: 'unversioned' };
    if (cached && now() < expires) return cached;
    pending ??= refresh().finally(() => { pending = null; });
    return pending;
  };
}

module.exports = { createImageCheck, checkList };
