'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const fail = code => { throw new Error(code); };
const DIR = { logo: 'logos', background: 'backgrounds', corner: 'corners', screenshot: 'screenshots' };

function publishApproved({ titleId, role, loader, decisions, boundedReceiptFile,
  boundedReceiptSha256, mediaRoot, receiptRoot, optIn, lockFile }) {
  if (!/^[A-F0-9]{16}$/.test(titleId || '') || !Object.hasOwn(DIR, role) ||
      !path.isAbsolute(mediaRoot || '') || !path.isAbsolute(receiptRoot || '') ||
      !/^[a-f0-9]{64}$/.test(boundedReceiptSha256 || '') ||
      !path.isAbsolute(lockFile || '') || optIn !== 'REVIEWED_ROLE_ONLY')
    fail('PUBLISH_OPT_IN_REQUIRED');
  const lockFd = fs.openSync(lockFile, fs.constants.O_WRONLY | fs.constants.O_CREAT |
    fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
  try { return publishLocked({ titleId, role, loader, decisions, boundedReceiptFile,
    boundedReceiptSha256, mediaRoot, receiptRoot }); }
  finally { fs.closeSync(lockFd); fs.unlinkSync(lockFile); }
}

function publishLocked({ titleId, role, loader, decisions, boundedReceiptFile,
  boundedReceiptSha256, mediaRoot, receiptRoot }) {
  const candidate = loader.loadCandidate(titleId);
  const decision = decisions.read(titleId, role);
  const art = candidate.roles?.[role];
  if (decision?.action !== 'approve' || decision.visualReviewed !== true ||
      decision.publishAllowed !== false || decision.playable !== false ||
      decision.titleId !== titleId || decision.role !== role ||
      decision.sourceDigest !== candidate.sourceDigest ||
      decision.sourceReceiptSha256 !== candidate.sourceReceiptSha256 ||
      decision.image?.sha256 !== art?.sha256 ||
      decision.image?.provider !== art?.provider ||
      decision.image?.providerImageId !== art?.providerImageId)
    fail('PRIVATE_APPROVAL_MISMATCH');
  const boundedFd = fs.openSync(boundedReceiptFile, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  let boundedBytes;
  try {
    const st = fs.fstatSync(boundedFd);
    if (!st.isFile() || st.nlink !== 1 || st.size > 8192) fail('BOUNDED_RECEIPT_UNSAFE');
    boundedBytes = fs.readFileSync(boundedFd);
    if (boundedBytes.length !== st.size) fail('BOUNDED_RECEIPT_CHANGED');
  } finally { fs.closeSync(boundedFd); }
  if (boundedBytes.length > 8192 || sha(boundedBytes) !== boundedReceiptSha256)
    fail('BOUNDED_RECEIPT_CHANGED');
  const bounded = JSON.parse(boundedBytes);
  if (bounded.artAssociationAllowed !== true || bounded.titleId !== titleId ||
      bounded.sourceFile !== candidate.sourceFile ||
      bounded.tocSha256 !== loader.image(titleId, role).source.tocSha256 ||
      Object.entries({ dev: 'st_dev', ino: 'st_ino', size: 'st_size',
        mtimeNs: 'st_mtime_ns', ctimeNs: 'st_ctime_ns' }).some(([k, receiptKey]) =>
        bounded.sourceStat?.[receiptKey] !== candidate.sourceStat[k]))
    fail('BOUNDED_SOURCE_MISMATCH');
  const image = loader.image(titleId, role).bytes;
  if (sha(image) !== art.sha256) fail('PRIVATE_IMAGE_CHANGED');
  if (loader.verifyReceipt(candidate) !== true) fail('SOURCE_CHANGED_BEFORE_PUBLISH');
  for (const root of [mediaRoot, receiptRoot]) {
    const st = fs.lstatSync(root);
    if (!st.isDirectory() || st.isSymbolicLink()) fail('PUBLISH_ROOT_UNSAFE');
  }
  const dir = path.join(mediaRoot, DIR[role]);
  fs.mkdirSync(dir, { mode: 0o700, recursive: true });
  if (!fs.lstatSync(dir).isDirectory() || fs.lstatSync(dir).isSymbolicLink())
    fail('PUBLISH_ROLE_DIR_UNSAFE');
  const final = path.join(dir, titleId + '.png');
  const receiptFile = path.join(receiptRoot, titleId + '-' + role + '.json');
  if (fs.existsSync(final) || fs.existsSync(receiptFile)) fail('CANONICAL_EXISTS');
  const temp = path.join(dir, '.' + titleId + '-' + role + '-' + process.pid + '.tmp');
  const fd = fs.openSync(temp, fs.constants.O_WRONLY | fs.constants.O_CREAT |
    fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
  let linked = false, receiptCreated = false;
  try {
    fs.writeFileSync(fd, image); fs.fsyncSync(fd); fs.closeSync(fd);
    fs.linkSync(temp, final); linked = true; // EEXIST cannot overwrite an incumbent.
    if (sha(fs.readFileSync(final)) !== art.sha256 || loader.verifyReceipt(candidate) !== true)
      fail('PUBLISH_READBACK_OR_SOURCE_CHANGED');
    const receipt = { schema: 'emuhub.switch2.reviewed-role-publication.v1',
      titleId, role, sourceFile: candidate.sourceFile,
      sourceReceiptSha256: candidate.sourceReceiptSha256,
      boundedReceiptSha256, previewProvenanceSha256: candidate.previewProvenanceSha256,
      decisionSha256: sha(Buffer.from(JSON.stringify(decision) + '\n')),
      provider: art.provider, providerImageId: art.providerImageId,
      imageSha256: art.sha256, bytes: image.length,
      playable: false, rights: 'provider-attributed local catalog use only' };
    const rf = fs.openSync(receiptFile, fs.constants.O_WRONLY | fs.constants.O_CREAT |
      fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
    receiptCreated = true;
    try { fs.writeFileSync(rf, JSON.stringify(receipt, null, 2) + '\n'); fs.fsyncSync(rf); }
    finally { fs.closeSync(rf); }
    return { final, receiptFile, sha256: art.sha256, playable: false };
  } catch (error) {
    if (receiptCreated) fs.unlinkSync(receiptFile);
    if (linked && fs.existsSync(final) && fs.statSync(final).ino === fs.statSync(temp).ino)
      fs.unlinkSync(final);
    throw error;
  } finally { try { fs.closeSync(fd); } catch {} try { fs.unlinkSync(temp); } catch {} }
}
module.exports = { publishApproved };
