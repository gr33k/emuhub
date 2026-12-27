'use strict';
const catalog = require('../native-media-catalog.cjs');
const record = catalog.json('art-review.json');
const leaf = text => typeof text === 'string' && !!text && !/[\\/\0]/.test(text) && text !== '.' && text !== '..';
const valid = record && /^[A-F0-9]{16}$/.test(record.titleId) &&
  leaf(record.sourceFile) && leaf(record.previewDirectory) && record.stat &&
  Number.isSafeInteger(record.providerGameId) && record.logoImageId && record.backgroundImageId &&
  ['boundedReceiptSha256','trustedReceiptSha256','previewSnapshotSha256','previewProvenanceSha256','tocSha256']
    .every(key => /^[a-f0-9]{64}$/.test(record[key]));
const baseline = valid ? Object.freeze({
  ...record,
  trustedReceiptPath: catalog.file('art-source-receipt.json'),
  boundedReceiptPath: catalog.file('art-media-receipt.json'),
}) : null;
module.exports = { baseline, titleId: baseline?.titleId };
