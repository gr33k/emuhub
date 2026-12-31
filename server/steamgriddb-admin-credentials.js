'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { KEY_FILE, readKey, validKey, createSteamGridDBLogo } = require('./switch2-steamgriddb-logo');

function mountSteamGridCredentials(app, { directory, requireAdminAccount, json, fetchImpl }) {
  const route = '/api/admin/steamgriddb-credentials';
  const file = path.join(directory, KEY_FILE);
  const provider = createSteamGridDBLogo({ configDir: directory, fetchImpl });
  let testing = false;
  app.use(route, (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    if (!requireAdminAccount(req, res)) return;
    if (req.method !== 'GET' && (req.get('X-EmuHub-Credentials') !== 'manage' ||
        req.get('Origin') !== req.protocol + '://' + req.get('Host') ||
        !req.is('application/json'))) return res.sendStatus(403);
    next();
  }, json({ limit: '1kb' }), (err, req, res, next) => {
    res.status(err.status === 413 ? 413 : 400).json({ code: 'INVALID_REQUEST' });
  });

  const unavailable = res => res.status(503).json({ code: 'CREDENTIAL_STORAGE_UNAVAILABLE' });
  const status = res => res.json({ configured: !!readKey(directory) });
  app.get(route, (req, res) => {
    try { return status(res); } catch { return unavailable(res); }
  });

  function change(method, action, suffix = '') {
    app[method](route + suffix, async (req, res) => {
      const body = req.body;
      if (!body || Array.isArray(body) || typeof body !== 'object' ||
          Object.keys(body).some(field => field !== 'apiKey') ||
          (Object.hasOwn(body, 'apiKey') && (method === 'delete' || !validKey(body.apiKey))) ||
          (method === 'put' && !Object.hasOwn(body, 'apiKey')))
        return res.status(400).json({ code: 'INVALID_REQUEST' });
      try {
        const before = readKey(directory);
        return await action(res, before, body.apiKey);
      } catch { return unavailable(res); }
    });
  }

  change('put', (res, before, next) => {
    if (before === next) return status(res);
    const tmp = file + '.' + randomUUID() + '.tmp';
    const fd = fs.openSync(tmp, 'wx', 0o600);
    try {
      try {
        fs.writeFileSync(fd, next + '\n');
        fs.fsyncSync(fd);
      } finally { fs.closeSync(fd); }
      if (readKey(directory) !== before) return res.sendStatus(409);
      fs.renameSync(tmp, file);
      return status(res);
    } finally { fs.rmSync(tmp, { force: true }); }
  });
  change('delete', (res, before) => {
    if (before) fs.unlinkSync(file);
    return status(res);
  });
  change('post', async (res, saved, draft) => {
    if (!saved && !draft) return res.sendStatus(400);
    if (testing) return res.sendStatus(429);
    testing = true;
    try {
      await provider.testConnection(draft || saved);
      return res.json({ verified: true });
    } catch { return res.status(502).json({ code: 'CONNECTION_FAILED' }); }
    finally { testing = false; }
  }, '/test');
}
module.exports = { mountSteamGridCredentials };
