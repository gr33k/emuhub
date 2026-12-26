'use strict';

// Candidate for the EmuHub NAS server. Register before generic /data assets.
// A missing PS2 disc image queues one bounded ScreenScraper job on the NAS;
// the PS5 image worker retries after 30 seconds. No request waits for scraping.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { isDirectNativeLanRequest } = require('./native-lan-guard');

function mountPs2DiscMedia(server, options = {}) {
  const dataDir = options.dataDir || '/data';
  const catalogPath = options.catalogPath || '/config/ps2-disc-serial-titles.tsv';
  const scraperPath = options.scraperPath || path.join(__dirname, 'ps2_disc_media_once.js');
  const retryMs = 6 * 60 * 60 * 1000;
  const titles = new Map();
  const cooldown = new Map();
  const pending = [];
  const queued = new Set();
  let active = null;

  // The same public serial/title catalog is shipped in the PS5 title. This
  // is loaded once at server start; a malformed line cannot become a path.
  try {
    const content = fs.readFileSync(catalogPath, 'utf8');
    if (content.length > 2 * 1024 * 1024) throw new Error('catalog too large');
    for (const line of content.split(/\r?\n/)) {
      const tab = line.indexOf('\t');
      if (tab < 0) continue;
      const serial = line.slice(0, tab);
      const title = line.slice(tab + 1);
      if (/^[A-Z]{4}-[0-9]{5}$/.test(serial) && title &&
          title.length <= 120 && !/[\x00-\x1f]/.test(title))
        titles.set(serial, title);
    }
  } catch (error) {
    // Missing catalog disables scraping; existing art remains servable.
    options.log?.('warn', 'ps2-disc-art', `Serial catalog unavailable: ${error.message}`);
  }

  function startNext() {
    if (active || pending.length === 0) return;
    const serial = pending.shift();
    const title = titles.get(serial);
    if (!title) { queued.delete(serial); return startNext(); }
    const child = (options.spawn || spawn)(process.execPath, [scraperPath, serial, title], {
      stdio: 'ignore',
      env: process.env,
    });
    active = { serial, child };
    const killTimer = setTimeout(() => child.kill('SIGTERM'), 120000);
    const finish = (status) => {
      if (active?.child !== child) return;
      clearTimeout(killTimer);
      active = null;
      queued.delete(serial);
      options.log?.(status === 0 ? 'info' : 'warn', 'ps2-disc-art',
        `Disc art job ${serial} exited ${status}`);
      startNext();
    };
    child.once('error', () => finish(-1));
    child.once('exit', code => finish(code ?? -1));
  }

  server.get('/data/ps2-disc/:folder/:filename', (req, res, next) => {
    const { folder, filename } = req.params;
    if (!['logos', 'backgrounds', 'corners'].includes(folder) ||
        !/^[A-Z]{4}-[0-9]{5}\.png$/.test(filename)) return next();
    const serial = filename.slice(0, -4);
    const asset = path.join(dataDir, 'ps2-disc', folder, filename);
    try { if (fs.statSync(asset).size > 64) return next(); } catch {}
    if (req.headers['x-emuhub-client'] !== 'ps5-native' ||
        !isDirectNativeLanRequest(req) || !titles.has(serial))
      return res.status(404).end();
    const now = Date.now();
    if (!queued.has(serial) && now >= (cooldown.get(serial) || 0)) {
      cooldown.set(serial, now + retryMs);
      queued.add(serial);
      pending.push(serial);
      startNext();
    }
    return res.status(202).end();
  });
}

module.exports = { mountPs2DiscMedia };
