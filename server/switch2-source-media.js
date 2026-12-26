'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createSwitch2MediaPreviewBridge } = require('./switch2-media-preview-bridge');
const { createSwitch2AutoMedia } = require('./switch2-auto-media');

const ID = /^[A-F0-9]{16}$/;
const nameOK = value => typeof value === 'string' && value.length > 0 &&
  value.length <= 240 && value !== '.' && value !== '..' &&
  path.basename(value) === value && !/[\\\x00-\x1f]/.test(value);
const statId = stat => ({ dev: String(stat.dev), ino: String(stat.ino),
  size: String(stat.size), mtimeNs: String(stat.mtimeNs), ctimeNs: String(stat.ctimeNs) });

function createSwitch2SourceMedia({ romsDir, configDir, stageRoot, sourceCatalog,
  mediaRoot = '/data/switch2', receiptRoot,
  screenScraperCredentials, fetchImpl = fetch }) {
  if (![romsDir, configDir, stageRoot].every(path.isAbsolute) ||
      typeof sourceCatalog !== 'function' || typeof screenScraperCredentials !== 'function')
    throw new Error('SWITCH2_SOURCE_MEDIA_CONFIG_INVALID');
  const root = path.join(romsDir, 'switch2');
  function candidates() {
    const catalog = sourceCatalog();
    if (!Array.isArray(catalog?.mediaCandidates) || catalog.mediaCandidates.length > 128)
      throw new Error('SWITCH2_SOURCE_CATALOG_INVALID');
    return catalog.mediaCandidates.map(row => {
      if (!ID.test(row?.titleId || '')) return null;
      const primary = row.sourceFile || row.sourceFolder;
      if (!nameOK(primary)) return null;
      const isNup = Boolean(row.sourceFile);
      if (isNup && !/\.nup$/i.test(primary)) return null;
      let stat;
      try { stat = fs.lstatSync(path.join(root, primary), { bigint: true }); }
      catch { return null; }
      if (stat.isSymbolicLink() || (isNup ? !stat.isFile() || stat.nlink !== 1n : !stat.isDirectory()))
        return null;
      return { titleId: row.titleId, sourceFile: primary,
        sourceType: isNup ? 'root-nup-inventory' : 'extracted-folder-inventory',
        sourceStat: statId(stat), query: row.query, playable: false,
        duplicateTitleId: row.preparation === 'duplicate-title-id',
        sourceVariants: row.sourceVariants, preparation: row.preparation,
        mediaReady: row.mediaReady, associationStatus: row.associationStatus };
    }).filter(Boolean);
  }
  const bridge = createSwitch2MediaPreviewBridge({ romsDir, configDir, stageRoot,
    listCandidates: candidates, screenScraperCredentials, fetchImpl });
  const auto = createSwitch2AutoMedia({ sourceRoot: root,
    mediaRoot, receiptRoot: receiptRoot || path.join(configDir, 'switch2-auto-media-receipts'),
    stageRoot });
  return { candidates, search: bridge.search, searchFallback: bridge.searchFallback, preview: bridge.preview,
    existingMedia: auto.existingMedia, verifySource: auto.verifyNupForMedia,
    exactOption: auto.exactOption, publishExact: auto.publish };
}

function mountSwitch2SourceMedia(mgmt, service, guardConfigCheck) {
  const actor = req => req.accountAuth?.user?.id || null;
  const failure = (res, error) => res.status(409).json({ code:
    /^[A-Z0-9_]{3,64}$/.test(error?.message || '') ? error.message : 'SWITCH2_MEDIA_PREVIEW_FAILED' });
  mgmt.get('/api/admin/switch2-source-media', (req, res) => {
    if (!actor(req)) return res.status(401).json({ code: 'UNAUTHORIZED' });
    res.setHeader('Cache-Control', 'no-store');
    try { return res.json({ candidates: service.candidates(), playable: false }); }
    catch (error) { return failure(res, error); }
  });
  mgmt.get('/api/admin/switch2-source-media/:titleId/provider-options', async (req, res) => {
    if (!actor(req)) return res.status(401).json({ code: 'UNAUTHORIZED' });
    res.setHeader('Cache-Control', 'no-store');
    try { return res.json(await service.search(req.params.titleId)); }
    catch (error) { return failure(res, error); }
  });
  mgmt.post('/api/admin/switch2-source-media/:titleId/preview', guardConfigCheck, async (req, res) => {
    if (!actor(req)) return res.status(401).json({ code: 'UNAUTHORIZED' });
    try { return res.status(201).json(await service.preview(req.params.titleId, req.body)); }
    catch (error) { return failure(res, error); }
  });
}
module.exports = { createSwitch2SourceMedia, mountSwitch2SourceMedia };
