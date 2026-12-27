'use strict';

const SHA = /^[a-f0-9]{64}$/;
const ID = /^[A-F0-9]{16}$/;
const safeName = value => typeof value === 'string' && value.length > 0 &&
  value.length <= 240 && value !== '.' && value !== '..' &&
  !/[\/\\\x00-\x1f]/.test(value);
const validCount = value => Number.isSafeInteger(value) && value > 0;
const queryFrom = name => name.replace(/\.nup$/i, '').replace(/\[[^\]]+\]/g, '')
  .trim().replace(/\s+(?:Nintendo\s+)?Switch\s*2$/i, '').trim();
// Host/USB diagnostics belong in preparation status, never in a game title.
// Keep legitimate edition subtitles and other parenthetical title text.
const cleanDisplayTitle = title => typeof title === 'string'
  ? title.trim().replace(/\s*\((?:Switch\s*2\s+)?(?:base|update|addon)\s*\/\s*[^)]*\b(?:host\s+test|usb\s+pilot)\b[^)]*\)\s*$/i, '').trim()
  : '';

function validReference(ref, id, nup, folder) {
  if (!ref || ref.titleId !== id || ref.state !== 'nas-content-ready' ||
      ref.adminReady !== true || ref.publicLaunchReady !== false ||
      ref.clientLaunchMetadata !== null || !SHA.test(ref.receiptSha256 || '') ||
      !SHA.test(ref.layoutDigest || '') || !validCount(ref.contentBytes) ||
      !validCount(ref.fileCount) || !Array.isArray(ref.sourceVariants) ||
      !['base-only', 'base-plus-separate-updates', 'direct-extracted'].includes(ref.contentSelection) ||
      !Array.isArray(ref.updateVersions) || ref.updateVersions.length > 16 ||
      !ref.updateVersions.every(v => /^[1-9][0-9]{0,9}$/.test(String(v)))) return false;
  if (ref.contentSelection === 'base-only' && ref.updateVersions.length) return false;
  if (ref.contentSelection === 'base-plus-separate-updates' && !ref.updateVersions.length) return false;
  if (nup && (!ref.sourceVariants.includes('root-nup') ||
      ref.sourceFile !== nup.sourceFile || !SHA.test(ref.nupSha256 || ref.sourceSha256 || '')))
    return false;
  if (!nup && (ref.sourceFile != null || ref.sourceVariants.includes('root-nup'))) return false;
  if (folder && (!ref.sourceVariants.includes('extracted-folder') ||
      ref.sourceFolder !== folder.folder)) return false;
  if (!folder && ref.sourceVariants.includes('extracted-folder')) return false;
  return true;
}

function validPrepared(record, id, nup) {
  return nup && record && record.schema === 'emuhub.switch2.nas-content.v1' &&
    record.titleId === id && record.sourceFile === nup.sourceFile &&
    record.contentSelection === 'base-only' && record.format === 'extracted-dir' &&
    record.clientLaunchMetadata === null &&
    record.verifiedPackageIdentity?.titleId === id &&
    SHA.test(record.verifiedPackageIdentity?.evidenceSha256 || '') &&
    SHA.test(record.sourceSha256 || '') && SHA.test(record.receiptSha256 || '') &&
    SHA.test(record.layoutDigest || '') && validCount(record.contentBytes) &&
    Array.isArray(record.files) && record.files.length > 0;
}

function validMedia(media, ref) {
  return media && media.verified === true && media.titleId === ref.titleId &&
    media.receiptSha256 === ref.receiptSha256 &&
    media.layoutDigest === ref.layoutDigest &&
    SHA.test(media.provenanceSha256 || '') &&
    SHA.test(media.logoSha256 || '') && SHA.test(media.backgroundSha256 || '') &&
    typeof media.displayTitle === 'string' && cleanDisplayTitle(media.displayTitle).length > 0 &&
    media.displayTitle.length <= 120 && !/[\x00-\x1f]/.test(media.displayTitle);
}

function projectSourceCatalog({ packages, folders, references, prepared = [], mediaFor = () => null,
  clientProof = () => false, clientId = null, now = Date.now }) {
  if (![packages, folders, references, prepared].every(Array.isArray) ||
      packages.length > 128 || folders.length > 128 || references.length > 128 || prepared.length > 128)
    throw new Error('SOURCE_CATALOG_INPUT_INVALID');
  const grouped = new Map();
  const add = (id, kind, row) => {
    if (!ID.test(id || '')) return;
    if (!grouped.has(id)) grouped.set(id, { nups: [], extracted: [] });
    grouped.get(id)[kind].push(row);
  };
  for (const pkg of packages) {
    if (pkg && safeName(pkg.sourceFile) && /\.nup$/i.test(pkg.sourceFile))
      add(pkg.titleId, 'nups', pkg);
  }
  for (const folder of folders) {
    if (folder && (folder.sourceType === 'direct-extracted-candidate' ||
        folder.state === 'direct-extracted-candidate') &&
        safeName(folder.folder))
      add(folder.titleId, 'extracted', folder);
  }
  const rows = [];
  for (const [titleId, group] of grouped) {
    const nup = group.nups[0] || null;
    const extracted = group.extracted[0] || null;
    const duplicate = group.nups.length > 1 || group.extracted.length > 1 ||
      Boolean(nup && nup.duplicateTitleId);
    const refRows = references.filter(row => row && row.titleId === titleId);
    const ref = !duplicate && refRows.length === 1 &&
      validReference(refRows[0], titleId, nup, extracted) ? refRows[0] : null;
    const preparedRows = prepared.filter(row => row && row.titleId === titleId);
    const base = !duplicate && !ref && preparedRows.length === 1 &&
      validPrepared(preparedRows[0], titleId, nup) ? preparedRows[0] : null;
    let media = null;
    try { if (ref) media = mediaFor(ref); } catch { /* Treat media errors as pending. */ }
    const mediaReady = Boolean(ref && validMedia(media, ref));
    const verifiedAt = ref ? Date.parse(ref.verifiedAtUtc || '') : NaN;
    const age = Number.isFinite(verifiedAt) ? now() - verifiedAt : Infinity;
    const transferEligible = Boolean(ref && age >= 0 && age <= 24 * 60 * 60 * 1000);
    let launchReady = false;
    try {
      launchReady = Boolean(mediaReady && transferEligible && clientId &&
        clientProof({ clientId, titleId, receiptSha256: ref.receiptSha256,
          layoutDigest: ref.layoutDigest, mediaProvenanceSha256: media.provenanceSha256 }) === true);
    } catch { /* A failed client proof never adds a launch row. */ }
    const sourceVariants = [
      ...(nup ? ['root-nup'] : []), ...(extracted ? ['extracted-folder'] : []),
    ];
    rows.push({
      titleId, sourceVariants,
      sourceFile: nup ? nup.sourceFile : null,
      sourceFolder: extracted ? extracted.folder : null,
      query: queryFrom(nup ? nup.sourceFile : extracted.folder),
      state: duplicate ? 'duplicate-title-id' : ref ? 'nas-content-ready' :
        base ? base.largeNeedsDeepValidation ? 'nas-base-deep-check-required' :
          'nas-base-only-ready' : 'preparation-required',
      contentReady: Boolean(ref), basePrepared: Boolean(base), transferEligible,
      sourceRecheckRequired: Boolean(ref && !transferEligible),
      mediaReady: Boolean(mediaReady), clientLaunchReady: launchReady,
      publicWheelReady: false,
      ...(base ? {
        baseReceiptSha256: base.receiptSha256, baseLayoutDigest: base.layoutDigest,
        baseSourceSha256: base.sourceSha256,
        sourcePackages: Array.isArray(base.packageSummary) ? base.packageSummary.map(p => ({
          kind:p.kind,titleId:p.titleId,version:p.version,
          preparation:p.kind==='base'?'base-only':'source-present-unprepared',
        })) : [],
      } : {}),
      ...(ref ? {
        receiptSha256: ref.receiptSha256, layoutDigest: ref.layoutDigest,
        contentSelection: ref.contentSelection,
        updateVersions: ref.updateVersions.map(String),
        contentBytes: ref.contentBytes, fileCount: ref.fileCount,
      } : {}),
      ...(mediaReady ? {
        displayTitle: cleanDisplayTitle(media.displayTitle),
        mediaKey: titleId, mediaProvenanceSha256: media.provenanceSha256,
      } : {}),
    });
  }
  rows.sort((a, b) => a.titleId.localeCompare(b.titleId));
  const contentItems = {};
  for (const row of rows) if (row.transferEligible) {
    contentItems[row.titleId] = {
      title_id: row.titleId, source_variants: row.sourceVariants,
      preparation_status: 'nas-content-ready', playable: false,
      prepared_receipt_sha256: row.receiptSha256, layout_digest: row.layoutDigest,
      content_selection: row.contentSelection, update_versions: row.updateVersions,
      content_bytes: row.contentBytes, media_status: row.mediaReady ? 'verified' : 'pending',
      source_recheck_required: row.sourceRecheckRequired,
      ...(row.mediaReady ? {
        title: row.displayTitle, media_key: row.mediaKey,
        media_provenance_sha256: row.mediaProvenanceSha256,
      } : {}),
    };
  }
  return { schema: 'emuhub.switch2.source-catalog.v1', rows, contentItems,
    mediaCandidates: rows.map(row => ({
      titleId: row.titleId, sourceVariants: row.sourceVariants,
      sourceFile: row.sourceFile, sourceFolder: row.sourceFolder,
      query: row.query, preparation: row.state, playable: false,
      mediaReady: row.mediaReady, sourcePackages:row.sourcePackages||[],
      sourceReceiptSha256:row.receiptSha256||row.baseReceiptSha256||null,
      associationStatus:row.mediaReady?'source-bound':'pending-source-bound-art',
    })),
    publicWheelReady: false, catalogWriteAllowed: false };
}
module.exports = { projectSourceCatalog, validReference, validPrepared, validMedia,
  cleanDisplayTitle, queryFrom };
