// Catalog only. Never expose private key files to a paired player.
// The server callback must validate the bearer token, active household pair,
// and direct native LAN transport before this module sees the account.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { buildSwitchWheelCatalog } = require('./build-switch-wheel-catalog.cjs');

const MAX_CATALOG_BYTES = 1024 * 1024;

function readRegularNoFollow(filename, limit) {
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const before = fs.fstatSync(fd);
    if (!before.isFile() || before.size < 1 || before.size > limit) {
      throw new RangeError('Source size or type invalid');
    }
    const bytes = fs.readFileSync(fd);
    const after = fs.fstatSync(fd);
    if (before.dev !== after.dev || before.ino !== after.ino ||
        before.size !== after.size || before.mtimeMs !== after.mtimeMs ||
        bytes.length !== before.size) {
      throw new Error('Source changed during read');
    }
    return bytes;
  } finally {
    fs.closeSync(fd);
  }
}

function readLibrary(configDir) {
  try {
    const bytes = readRegularNoFollow(path.join(configDir, 'switch.json'), MAX_CATALOG_BYTES);
    return JSON.parse(bytes.toString('utf8'));
  } catch (error) {
    // Before the first scan there is no file. A broken volume is not an empty library.
    if (error.code === 'ENOENT' && fs.statSync(configDir).isDirectory()) return { items: {} };
    throw error;
  }
}

function mountPs5SwitchCatalog(server, { configDir, authenticatePaired }) {
  if (!server || typeof server.get !== 'function' || !configDir ||
      typeof authenticatePaired !== 'function') {
    throw new TypeError('Paired PS5 Switch route dependencies missing');
  }
  function auth(req, res) {
    const token = /^Bearer ([A-Za-z0-9._~-]+)$/.exec(String(req.get('Authorization') || ''))?.[1];
    const verified = token && authenticatePaired(req, token);
    if (!verified || verified.device?.revokedAt ||
        verified.device?.platform !== 'ps5' ||
        verified.device?.clientId !== 'ps5-native' ||
        verified.user?.status !== 'active' ||
        String(req.get('X-EmuHub-Client') || '').toLowerCase() !== 'ps5-native') {
      res.status(403).end();
      return false;
    }
    return true;
  }
  function privateHeaders(res) {
    res.set('Cache-Control', 'private, no-store');
    res.set('Pragma', 'no-cache');
    res.set('X-Content-Type-Options', 'nosniff');
  }
  server.get('/api/remote/ps5/switch/catalog', (req, res) => {
    privateHeaders(res);
    if (!auth(req, res)) return;
    try {
      const catalog = buildSwitchWheelCatalog(readLibrary(configDir));
      res.set('Content-Type', 'text/tab-separated-values; charset=utf-8');
      res.set('X-EmuHub-Catalog-SHA256', crypto.createHash('sha256').update(catalog.tsv).digest('hex'));
      res.send(catalog.tsv);
    } catch {
      res.status(503).end();
    }
  });
}

module.exports = { mountPs5SwitchCatalog };
