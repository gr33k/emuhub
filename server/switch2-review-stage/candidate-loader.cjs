'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { verifyNupIdentity, verifyCandidateReceipt } = require('./nup-identity.cjs');
const { validateImage } = require('./image-decoder.cjs');
const { titleId, baseline } = require('./baseline.cjs');

const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const fail = code => { throw new Error(code); };
const roles = Object.freeze({ logo: 'logo-preview.png', background: 'background-preview.png' });

function safeRead(file, limit) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.nlink !== 1 || st.size < 1 || st.size > limit)
      fail('PRIVATE_FILE_UNSAFE');
    const bytes = fs.readFileSync(fd);
    if (bytes.length !== st.size) fail('PRIVATE_FILE_CHANGED');
    return bytes;
  } finally { fs.closeSync(fd); }
}

function createCandidateLoader({ sourceRoot, previewRoot }) {
  if (!path.isAbsolute(sourceRoot || '') || !path.isAbsolute(previewRoot || ''))
    fail('LOADER_ROOT_INVALID');
  const source = path.join(sourceRoot, baseline.sourceFile);
  const dir = path.join(previewRoot, 'preview-UNVERIFIED', 'nup',
    baseline.previewSnapshotSha256, baseline.previewDirectory);
  function proofFor(requestId) {
    if (requestId !== titleId) fail('TRUSTED_TITLE_BASELINE_MISSING');
    const current = verifyNupIdentity(source, baseline);
    const bytes = safeRead(path.join(dir, 'preview-provenance.json'), 8192);
    if (sha(bytes) !== baseline.previewProvenanceSha256) fail('PREVIEW_PROVENANCE_CHANGED');
    const proof = JSON.parse(bytes);
    if (proof.status !== 'UNVERIFIED_INVENTORY_PREVIEW' || proof.publishAllowed !== false ||
        proof.observedTitleId !== titleId || proof.provider !== 'igdb' ||
        proof.providerGameId !== baseline.providerGameId || proof.providerTitle !== baseline.title ||
        proof.sourceSnapshotSha256 !== baseline.previewSnapshotSha256 ||
        path.basename(proof.sourcePath || '') !== baseline.sourceFile ||
        Object.keys(current.sourceStat).some(k => proof.sourceStat?.[k] !== current.sourceStat[k]) ||
        proof.art?.logo?.provider !== 'steamgriddb' ||
        proof.art.logo.providerImageId !== baseline.logoImageId ||
        proof.art?.background?.provider !== 'igdb' ||
        proof.art.background.providerImageId !== baseline.backgroundImageId) fail('PREVIEW_IDENTITY_MISMATCH');
    return { current, proof };
  }
  function image(requestId, role) {
    if (!Object.hasOwn(roles, role)) fail('REVIEW_ROLE_UNAVAILABLE');
    const { current, proof } = proofFor(requestId);
    const file = path.join(dir, roles[role]);
    const raw = safeRead(file, 10 * 1024 * 1024);
    const meta = proof.art[role];
    if (!meta || sha(raw) !== meta.sha256 || raw.length !== meta.bytes)
      fail('PREVIEW_IMAGE_HASH_MISMATCH');
    const decoded = validateImage(raw, role);
    if (decoded.width !== meta.width || decoded.height !== meta.height ||
        !decoded.bytes.equals(raw)) fail('PREVIEW_IMAGE_DECODE_MISMATCH');
    return { bytes: raw, meta, source: current };
  }
  function loadCandidate(requestId) {
    const { current, proof } = proofFor(requestId);
    const art = {};
    for (const role of Object.keys(roles)) {
      const checked = image(requestId, role);
      art[role] = { ...checked.meta, review: 'required' };
    }
    return { schema: 'emuhub.switch2.private-candidates.v1', titleId,
      title: current.title, sourceFile: baseline.sourceFile,
      sourceStat: current.sourceStat, sourceDigest: current.sourceDigest,
      sourceReceiptSha256: current.receiptSha256,
      previewProvenanceSha256: baseline.previewProvenanceSha256,
      publishAllowed: false, playable: false, roles: art };
  }
  return { loadCandidate, image,
    verifyReceipt: candidate => verifyCandidateReceipt(candidate, source, baseline) };
}
module.exports = { createCandidateLoader };
