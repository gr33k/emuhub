'use strict';

const { setTimeout: sleep } = require('node:timers/promises');

class MediaBackoff extends Error {
  constructor(until) {
    super('installed media busy');
    this.until = until;
  }
}

// Capacity includes running tasks. Readers never wait in the provider queue.
function pool(concurrency, capacity, now) {
  let active = 0;
  const queue = [];
  return async task => {
    if (active + queue.length >= capacity) throw new MediaBackoff(now() + 5000);
    if (active < concurrency) active++;
    else await new Promise(resolve => queue.push(resolve));
    try {
      return await task();
    } finally {
      if (queue.length) queue.shift()();
      else active--;
    }
  };
}

// Local minimum spacing between starts, not assertions about account quotas.
// Store, metadata and CDN requests for one provider share one budget.
function budget(url) {
  const host = new URL(url).hostname;
  if (host === 'api.screenscraper.fr') return ['screen', 1000];
  if (host === 'api.igdb.com' || host === 'images.igdb.com' || host === 'id.twitch.tv')
    return ['igdb', 500];
  if (host.endsWith('.steamgriddb.com')) return ['grid', 1000];
  if (host.endsWith('.playstation.com')) return ['sony', 1000];
  if (host === 'store.steampowered.com' || host.endsWith('.steamstatic.com'))
    return ['steam', 2000];
  throw new Error('unknown installed media provider');
}

function retryDeadline(value, time) {
  const raw = value?.trim();
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) return Math.min(Number.MAX_SAFE_INTEGER, time + Number(raw) * 1000);
  const date = Date.parse(raw);
  return Number.isFinite(date) ? date : 0;
}

// The scraper runs serially. Keep provider pauses across titles, but report
// only throttles encountered by this title when all of its fallbacks fail.
function pacedScraper(create, { fetcher = fetch, now = Date.now, wait = sleep } = {}) {
  const states = new Map();
  let retryAt = 0;
  const scrape = create(async (url, options) => {
    const [key, interval] = budget(url);
    const state = states.get(key) || { next: 0, paused: 0 };
    states.set(key, state);
    function throttle() {
      retryAt = Math.max(retryAt, state.paused);
      throw new MediaBackoff(state.paused);
    }
    if (state.paused > now()) throttle();
    const delay = state.next - now();
    if (delay > 0) await wait(delay);
    options?.signal?.throwIfAborted();
    state.next = now() + interval;
    const response = await fetcher(url, options);
    const time = now();
    const deadline = retryDeadline(response.headers.get('retry-after'), time);
    if (response.status === 429 || response.status === 503 || (!response.ok && deadline > time)) {
      state.paused = Math.max(state.next, deadline > time ? deadline : time + 60000);
      await response.body?.cancel().catch(() => {});
      throttle();
    }
    return response;
  });
  return async (...args) => {
    retryAt = 0;
    try {
      const assets = await scrape(...args);
      if (assets.size || !retryAt) return assets;
    } catch (err) {
      if (!retryAt) throw err;
    }
    throw new MediaBackoff(retryAt);
  };
}

module.exports = { MediaBackoff, pool, pacedScraper };
