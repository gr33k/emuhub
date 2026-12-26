'use strict';
const crypto = require('node:crypto');
const path = require('node:path');
const { searchInventoryCandidate, stageUnverifiedPreview } = require('../verified-media-adapter/preview');
const { createScreenScraper, createIgdb, createIgdbFileAuth, createAssetFetcher } =
  require('../verified-media-adapter/providers');
const { createSteamGridDBLogo } = require('./switch2-steamgriddb-logo');

const ID = /^[0-9A-F]{16}$/;
const sha = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

function createSwitch2MediaPreviewBridge({ romsDir, configDir, listCandidates,
  screenScraperCredentials, stageRoot, fetchImpl = fetch }) {
  if (![romsDir, configDir, stageRoot].every(path.isAbsolute) ||
      typeof listCandidates !== 'function' || typeof screenScraperCredentials !== 'function')
    throw new Error('SWITCH2_MEDIA_BRIDGE_CONFIG_INVALID');

  const sourceRoot = path.join(romsDir, 'switch2');
  const auth = createIgdbFileAuth({ configDir, fetchImpl });
  const screenScraper = createScreenScraper({ credentials: screenScraperCredentials, fetchImpl });
  const igdb = createIgdb({ auth: auth.credentials, available: auth.available, fetchImpl });
  const steamGridDB = createSteamGridDBLogo({ configDir, fetchImpl });
  const fetchAsset = createAssetFetcher(fetchImpl);

  function candidateFor(titleId) {
    if (!ID.test(titleId || '')) throw new Error('SWITCH2_TITLE_ID_INVALID');
    const matches = listCandidates().filter(row => row.titleId === titleId);
    if (matches.length !== 1 || matches[0].duplicateTitleId)
      throw new Error('SWITCH2_SOURCE_AMBIGUOUS');
    const row = matches[0];
    if (!['root-nup-inventory', 'extracted-folder-inventory'].includes(row.sourceType) ||
        !row.sourceStat || typeof row.sourceFile !== 'string' ||
        row.sourceFile !== path.basename(row.sourceFile))
      throw new Error('SWITCH2_SOURCE_INVALID');
    const sourceKind = row.sourceType === 'root-nup-inventory' ? 'nup' : 'extracted';
    const sourcePath = path.join(sourceRoot, row.sourceFile);
    const data = { sourceKind, sourcePath, sourceStat: row.sourceStat,
      observedTitleId: sourceKind === 'nup' ? titleId : null,
      titleHint: row.query };
    return { ...data, sourceSnapshotSha256: sha(data) };
  }

  async function verifyInventory(candidate) {
    const current = candidateFor(candidate.observedTitleId ||
      listCandidates().find(row => path.join(sourceRoot, row.sourceFile) === candidate.sourcePath)?.titleId);
    return { current: current.sourceSnapshotSha256 === candidate.sourceSnapshotSha256,
      sourcePath: current.sourcePath,
      sourceSnapshotSha256: current.sourceSnapshotSha256 };
  }

  function deps() {
    return { sourceRoot, verifyInventory, screenScraper, igdb, steamGridDB,
      fetchAsset, stageRoot };
  }

  async function search(titleId) {
    return searchInventoryCandidate(candidateFor(titleId), deps());
  }

  async function searchFallback(titleId) {
    return searchInventoryCandidate(candidateFor(titleId), deps(), { igdbOnly: true });
  }

  async function preview(titleId, selection) {
    return stageUnverifiedPreview(candidateFor(titleId), selection, deps());
  }

  return { search, searchFallback, preview, candidateFor };
}

module.exports = { createSwitch2MediaPreviewBridge };
