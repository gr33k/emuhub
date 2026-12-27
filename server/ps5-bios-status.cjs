'use strict';

const fs = require('node:fs/promises');
const { isTrustedHouseholdRequest } = require('./household-security');

// Presence is not a checksum verdict or a statement about the console's local files.
async function present(entry, paths) {
  let unknown = false;
  for (const file of paths) {
    try {
      const stat = await fs.lstat(file);
      if (!stat.isFile() || !stat.size || (entry.size && stat.size !== entry.size)) continue;
      if (await fs.realpath(file) !== file) continue;
      await fs.access(file, fs.constants.R_OK);
      return true;
    } catch (error) {
      if (error.code !== 'ENOENT') unknown = true;
    }
  }
  return unknown ? null : false;
}

async function group(entries, candidates) {
  if (!entries.length) return null;
  let result = true;
  for (const entry of entries) {
    const status = await present(entry, candidates(entry.filename));
    if (status === false) return false;
    if (status === null) result = null;
  }
  return result;
}

function mountBiosStatus(server, { authenticatePaired, systems, entries, candidates }) {
  // Resolve only server-registered IDs. Keep the registry's case (e.g. segaCD).
  const allowed = new Set(systems);
  server.get('/api/remote/ps5/bios-status/:systemId', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    const auth = isTrustedHouseholdRequest(req) &&
      req.get('X-EmuHub-Client') === 'ps5-native' &&
      /^Bearer [A-Za-z0-9._~-]+$/.test(req.get('Authorization') || '') &&
      authenticatePaired(req);
    if (!auth?.payload?.pairId || auth.device?.revokedAt || auth.device?.platform !== 'ps5' ||
        auth.device.clientId !== 'ps5-native' || !auth.user?.id || auth.user.status !== 'active') {
      return res.status(403).end();
    }
    const { systemId } = req.params;
    if (!allowed.has(systemId)) return res.status(404).end();
    try {
      const files = entries(systemId).filter(file => !file.clientOnly);
      if (!files.length) return res.status(404).end();
      const paths = name => candidates(systemId, name);
      const requiredPresent = await group(files.filter(f => f.required), paths);
      const optionalPresent = await group(files.filter(f => !f.required), paths);
      return res.json({ version: 1, systemId, requiredPresent, optionalPresent });
    } catch {
      return res.status(503).end();
    }
  });
}

module.exports = { mountBiosStatus };
