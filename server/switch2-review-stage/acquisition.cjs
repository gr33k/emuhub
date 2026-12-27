'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { acquireWithProviders } = require('./provider-chain.cjs');
const { createCandidateLoader } = require('./candidate-loader.cjs');
const { createAcquisitionStore } = require('./acquisition-store.cjs');
const { verifyNupIdentity } = require('./nup-identity.cjs');
const { titleId, baseline } = require('./baseline.cjs');

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const fail = code => { throw new Error(code); };
const RECEIPT_SHA = baseline.boundedReceiptSha256;

function createAcquisition({ sourceRoot, previewRoot, acquisitionRoot, clients }) {
  const legacy = createCandidateLoader({ sourceRoot, previewRoot });
  const store = createAcquisitionStore(acquisitionRoot);
  const source = path.join(sourceRoot, baseline.sourceFile);
  const receiptFile = baseline.boundedReceiptPath;

  function sourceProof(requestId) {
    if (requestId !== titleId) fail('EXACT_TITLE_SOURCE_NOT_APPROVED');
    const current = verifyNupIdentity(source, baseline);
    const fd = fs.openSync(receiptFile, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    let bytes;
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.nlink !== 1 || st.size > 8192) fail('BOUNDED_RECEIPT_UNSAFE');
      bytes = fs.readFileSync(fd);
    } finally { fs.closeSync(fd); }
    if (sha(bytes) !== RECEIPT_SHA) fail('BOUNDED_RECEIPT_CHANGED');
    const receipt = JSON.parse(bytes);
    if (receipt.artAssociationAllowed !== true || receipt.titleId !== titleId ||
        receipt.sourceFile !== baseline.sourceFile || receipt.tocSha256 !== current.tocSha256 ||
        Object.entries({ dev: 'st_dev', ino: 'st_ino', size: 'st_size',
          mtimeNs: 'st_mtime_ns', ctimeNs: 'st_ctime_ns' }).some(([key, field]) =>
          current.sourceStat[key] !== receipt.sourceStat?.[field]))
      fail('BOUNDED_SOURCE_MISMATCH');
    return current;
  }

  function loadCandidate(requestId) {
    const current = sourceProof(requestId);
    const saved = store.read(requestId);
    if (!saved) return legacy.loadCandidate(requestId);
    const candidate = saved.candidate;
    if (candidate.title !== current.title || candidate.sourceFile !== baseline.sourceFile ||
        candidate.sourceDigest !== current.sourceDigest ||
        candidate.sourceReceiptSha256 !== current.receiptSha256 ||
        Object.keys(current.sourceStat).some(key =>
          candidate.sourceStat?.[key] !== current.sourceStat[key]))
      fail('ACQUIRED_SOURCE_STALE');
    return candidate;
  }
  function image(requestId, role) {
    const current = sourceProof(requestId);
    const saved = store.read(requestId);
    if (!saved) return legacy.image(requestId, role);
    const bytes = saved.images.get(role);
    if (!bytes) fail('REVIEW_ROLE_UNAVAILABLE');
    return { bytes, meta: saved.candidate.roles[role], source: current };
  }
  function verifyReceipt(candidate) {
    try {
      const current = sourceProof(candidate?.titleId);
      return candidate?.title === current.title &&
        candidate?.sourceDigest === current.sourceDigest &&
        candidate?.sourceReceiptSha256 === current.receiptSha256;
    } catch { return false; }
  }
  async function acquire(requestId) {
    const current = sourceProof(requestId);
    if (store.read(requestId)) fail('ACQUISITION_EXISTS');
    const { candidate, images } = await acquireWithProviders(current, clients);
    if (!images.size || !Object.keys(candidate.roles).length)
      return { staged: false, candidate };
    candidate.sourceFile = baseline.sourceFile;
    candidate.sourceStat = current.sourceStat;
    candidate.sourceDigest = current.sourceDigest;
    candidate.previewProvenanceSha256 = sha(Buffer.from(JSON.stringify({
      titleId, sourceReceiptSha256: current.receiptSha256, roles: candidate.roles })));
    candidate.playable = false;
    return { staged: true, candidate: store.write(candidate, images) };
  }
  return { acquire, loadCandidate, image, verifyReceipt, receiptFile,
    receiptSha256: RECEIPT_SHA };
}
module.exports = { createAcquisition };
