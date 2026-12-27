'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { fileEtag, isSafeCatalogKey, isDirectLanRequest } = require('./ps5-ps3-manifest');

const SHA256 = /^[a-f0-9]{64}$/;

class Ps5Managed3DSError extends Error {
  constructor(message, code, statusCode) {
    super(message);
    this.name = 'Ps5Managed3DSError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function createPs5Managed3DSService({ configDir, managed3DS }) {
  const managedRoot = path.resolve(configDir, 'managed', '3ds');
  const manifestDir = path.join(managedRoot, 'manifest');
  const outputDir = path.join(managedRoot, 'output');

  async function get(key) {
    if (!isSafeCatalogKey(key)) {
      throw new Ps5Managed3DSError('Invalid 3DS catalog key', 'PS5_3DS_KEY_INVALID', 400);
    }

    let item;
    try {
      const config = JSON.parse(await fs.promises.readFile(path.join(configDir, '3ds.json'), 'utf8'));
      item = Object.hasOwn(config.items || {}, key) ? config.items[key] : null;
    } catch {
      throw new Ps5Managed3DSError('3DS catalog is unavailable', 'PS5_3DS_CATALOG_UNAVAILABLE', 503);
    }
    const sourceFile = item?.source_file;
    if (typeof sourceFile !== 'string' || !/\.(3ds|cci|cia|cxi|app)$/i.test(sourceFile)) {
      throw new Ps5Managed3DSError('3DS game is not in the managed catalog', 'PS5_3DS_GAME_NOT_FOUND', 404);
    }

    let source;
    try {
      source = managed3DS.getManagedSource(sourceFile);
    } catch (error) {
      if (error.code === 'THREEDS_GBA_VC_UNSUPPORTED') {
        throw new Ps5Managed3DSError(error.message, error.code, 409);
      }
      throw new Ps5Managed3DSError('3DS source could not be verified', 'PS5_3DS_SOURCE_INVALID', 409);
    }
    if (!source || source.original) {
      throw new Ps5Managed3DSError('This game has no current managed 3DS image', 'PS5_3DS_MANAGED_NOT_READY', 409);
    }

    const manifestName = `${crypto.createHash('sha256').update(sourceFile).digest('hex')}.json`;
    let manifest;
    let outputStat;
    try {
      const manifestPath = path.join(manifestDir, manifestName);
      const manifestStat = await fs.promises.lstat(manifestPath);
      if (!manifestStat.isFile() || manifestStat.isSymbolicLink()) throw new Error('unsafe manifest');
      manifest = JSON.parse(await fs.promises.readFile(manifestPath, 'utf8'));
      if (manifest.relative !== sourceFile || !SHA256.test(manifest.outputSha256)) throw new Error('stale manifest');
      const format = source.format === 'gba' ? 'gba' : 'cci';
      if ((manifest.format || 'cci') !== format) throw new Error('wrong format');
      const expectedOutput = path.join(outputDir, `${manifest.sourceSha256}.${format}`);
      if (!SHA256.test(manifest.sourceSha256) || source.sourcePath !== expectedOutput) throw new Error('wrong output');
      outputStat = await fs.promises.lstat(expectedOutput);
      if (!outputStat.isFile() || outputStat.isSymbolicLink() || outputStat.size !== manifest.outputBytes) {
        throw new Error('changed output');
      }
    } catch {
      throw new Ps5Managed3DSError('Managed 3DS image changed; prepare it again', 'PS5_3DS_MANAGED_STALE', 409);
    }

    return {
      version: 1,
      key,
      revision: manifest.outputSha256,
      filename: source.sourceFile,
      format: source.format === 'gba' ? 'gba' : 'cci',
      bytes: outputStat.size,
      etag: fileEtag(outputStat),
      sourcePath: source.sourcePath,
    };
  }

  return { get };
}

function registerPs5Managed3DSRoutes(mgmt, service, lan, logger = () => {}) {
  let activeStreams = 0;

  function allowed(req) {
    return isDirectLanRequest(req, lan.cidr, lan.expectedHost);
  }

  function sendError(res, error) {
    if (error instanceof Ps5Managed3DSError) {
      return res.status(error.statusCode).json({ error: error.message, code: error.code });
    }
    logger('Managed 3DS content is temporarily unavailable');
    return res.status(503).json({ error: 'Managed 3DS content is temporarily unavailable' });
  }

  mgmt.get('/api/ps5-3ds-managed/:catalogKey', async (req, res) => {
    if (!allowed(req)) return res.status(404).json({ error: 'Not found' });
    try {
      const record = await service.get(req.params.catalogKey);
      res.setHeader('Cache-Control', 'private, no-store');
      return res.json({
        version: record.version,
        key: record.key,
        revision: record.revision,
        filename: record.filename,
        format: record.format,
        bytes: record.bytes,
        etag: record.etag,
        contentUrl: `/api/ps5-3ds-managed/${encodeURIComponent(record.key)}/content?revision=${record.revision}`,
      });
    } catch (error) {
      return sendError(res, error);
    }
  });

  mgmt.get('/api/ps5-3ds-managed/:catalogKey/content', async (req, res) => {
    if (!allowed(req)) return res.status(404).json({ error: 'Not found' });
    const revision = req.query.revision;
    if (typeof revision !== 'string' || !SHA256.test(revision)) {
      return res.status(400).json({ error: 'A managed image revision is required', code: 'PS5_3DS_REVISION_REQUIRED' });
    }
    if (activeStreams >= 4) {
      return res.status(503).set('Retry-After', '1').json({ error: 'Managed 3DS streams are busy', code: 'PS5_3DS_STREAM_BUSY' });
    }
    try {
      const record = await service.get(req.params.catalogKey);
      if (record.revision !== revision) {
        return res.status(409).json({ error: 'Managed 3DS image changed; refresh its metadata', code: 'PS5_3DS_REVISION_STALE' });
      }
      if (activeStreams >= 4) {
        return res.status(503).set('Retry-After', '1').json({ error: 'Managed 3DS streams are busy', code: 'PS5_3DS_STREAM_BUSY' });
      }
      activeStreams += 1;
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        activeStreams -= 1;
      };
      res.once('close', release);
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('ETag', record.etag);
      return res.sendFile(record.sourcePath, { acceptRanges: true, cacheControl: false, etag: false, lastModified: false }, (error) => {
        release();
        if (error && !res.headersSent) {
          if (error.status === 416 || error.statusCode === 416) {
            return res.status(416).set('Content-Range', `bytes */${record.bytes}`).end();
          }
          return res.status(503).end();
        }
      });
    } catch (error) {
      return sendError(res, error);
    }
  });
}

module.exports = { createPs5Managed3DSService, registerPs5Managed3DSRoutes, Ps5Managed3DSError };
