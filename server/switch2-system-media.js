'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_VIDEO_BYTES = 64 * 1024 * 1024;
const VIDEO_URL = '/data/main/videos/switch2.mp4';

function sameFile(a, b) {
  return a.dev === b.dev && a.ino === b.ino && a.size === b.size &&
    a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}

function createSwitch2SystemMedia({ dataDir }) {
  if (typeof dataDir !== 'string' || !path.isAbsolute(dataDir))
    throw new Error('SWITCH2_SYSTEM_MEDIA_ROOT_INVALID');
  const source = path.join(dataDir, 'main', 'videos', 'switch2.mp4');
  let cached = null;
  async function manifest() {
    let file;
    try {
      file = await fs.promises.open(source, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    } catch (error) {
      if (error.code === 'ENOENT') return {
        schema: 'emuhub.system-media.v1', systemId: 'switch2', available: false,
        reason: 'SOURCE_VIDEO_MISSING',
      };
      throw error;
    }
    try {
      const before = await file.stat({ bigint: true });
      if (!before.isFile() || before.nlink !== 1n || before.size < 12n ||
          before.size > BigInt(MAX_VIDEO_BYTES)) throw new Error('SYSTEM_VIDEO_SOURCE_INVALID');
      if (cached && sameFile(cached.stat, before)) return cached.body;
      const hash = crypto.createHash('sha256');
      const chunk = Buffer.allocUnsafe(1024 * 1024);
      let at = 0;
      let header = Buffer.alloc(0);
      while (at < Number(before.size)) {
        const { bytesRead } = await file.read(chunk, 0,
          Math.min(chunk.length, Number(before.size) - at), at);
        if (bytesRead <= 0) throw new Error('SYSTEM_VIDEO_SOURCE_CHANGED');
        if (at === 0) header = Buffer.from(chunk.subarray(0, Math.min(bytesRead, 12)));
        hash.update(chunk.subarray(0, bytesRead));
        at += bytesRead;
      }
      if (header.toString('ascii', 4, 8) !== 'ftyp')
        throw new Error('SYSTEM_VIDEO_NOT_MP4');
      const after = await file.stat({ bigint: true });
      const named = await fs.promises.lstat(source, { bigint: true });
      if (!sameFile(before, after) || !sameFile(before, named) || named.isSymbolicLink())
        throw new Error('SYSTEM_VIDEO_SOURCE_CHANGED');
      const digest = hash.digest('hex');
      const body = { schema: 'emuhub.system-media.v1', systemId: 'switch2', available: true,
        video: { url: VIDEO_URL, contentType: 'video/mp4', bytes: Number(before.size),
          sha256: digest } };
      cached = { stat: before, body };
      return body;
    } finally { await file.close(); }
  }
  return { manifest };
}

function mountSwitch2SystemMedia(app, service) {
  app.get('/api/system-media/switch2', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!req.accountAuth?.user?.id)
      return res.status(401).json({ schema: 'emuhub.system-media.v1',
        systemId: 'switch2', available: false, reason: 'ACCOUNT_AUTH_REQUIRED' });
    try { return res.json(await service.manifest()); }
    catch { return res.status(503).json({ schema: 'emuhub.system-media.v1',
      systemId: 'switch2', available: false, reason: 'SOURCE_VIDEO_UNVERIFIED' }); }
  });
}

module.exports = { createSwitch2SystemMedia, mountSwitch2SystemMedia };
