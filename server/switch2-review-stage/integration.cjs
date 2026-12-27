'use strict';
const { createReviewStore } = require('./review-store.cjs');
const { mountReviewRoute } = require('./review-route.cjs');
const { existingStatus } = require('./existing-status.cjs');
const { createAcquisition } = require('./acquisition.cjs');
const { createPublishFlow } = require('./publish-flow.cjs');
const { validateImage } = require('./image-decoder.cjs');
const { createScreenScraper, createIgdb, createAssetFetcher,
  createIgdbFileAuth } = require('../../verified-media-adapter/providers');
const { createSteamGridDBLogo } = require('./switch2-steamgriddb-logo.cjs');

function providerClients(configDir, credentials) {
  if (typeof credentials !== 'function') throw new Error('SS_CREDENTIAL_PROVIDER_REQUIRED');
  const igdbAuth = createIgdbFileAuth({ configDir });
  return { screenScraper: createScreenScraper({ credentials }),
    steamGridDB: createSteamGridDBLogo({ configDir }),
    igdb: createIgdb({ auth: igdbAuth.credentials, available: igdbAuth.available }),
    fetchAsset: createAssetFetcher(), validateImage };
}

function mountPrivateSwitch2Review(mgmt, guardConfigCheck, options = {}) {
  const configDir = options.configDir || '/config';
  const sourceRoot = options.sourceRoot || '/roms/switch2';
  const previewRoot = options.previewRoot || '/config/switch2-media-previews';
  const acquisition = createAcquisition({ sourceRoot, previewRoot,
    acquisitionRoot: options.acquisitionRoot || '/config/switch2-private-acquisitions',
    clients: options.clients || providerClients(configDir, options.screenScraperCredentials) });
  const loader = { loadCandidate: acquisition.loadCandidate, image: acquisition.image,
    verifyReceipt: acquisition.verifyReceipt };
  const store = createReviewStore(options.storeRoot || '/config/switch2-private-review-decisions');
  const publish = createPublishFlow({ loader, decisions: store,
    mediaRoot: options.mediaRoot || '/data/switch2',
    receiptRoot: options.receiptRoot || '/config/switch2-reviewed-role-publications',
    boundedReceiptFile: acquisition.receiptFile,
    boundedReceiptSha256: acquisition.receiptSha256,
    lockFile: options.lockFile || '/config/switch2-private-review-decisions/.publish.lock',
    enabled: options.publishEnabled ?? process.env.SWITCH2_PRIVATE_MEDIA_PUBLISH === '1' });
  mountReviewRoute(mgmt, {
    loadCandidate: loader.loadCandidate,
    loadImage: loader.image,
    verifyReceipt: loader.verifyReceipt,
    publicationStatus: candidate => existingStatus(candidate, options.mediaRoot || '/data/switch2'),
    store, acquisition, publish,
  }, guardConfigCheck);
  return { loader, store, acquisition, publish };
}
module.exports = { mountPrivateSwitch2Review };
