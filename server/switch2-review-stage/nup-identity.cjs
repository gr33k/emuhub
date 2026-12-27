'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');

const SHA = /^[a-f0-9]{64}$/;
const ID = /^[A-F0-9]{16}$/;
const fail = code => { throw new Error(code); };
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function readExactly(fd, length, offset) {
  const out = Buffer.alloc(length);
  for (let done = 0; done < length;) {
    const n = fs.readSync(fd, out, done, length - done, offset + done);
    if (!n) fail('NUP_SHORT_READ');
    done += n;
  }
  return out;
}

const statFields = stat => ({ dev: String(stat.dev), ino: String(stat.ino),
  size: String(stat.size), mtimeNs: String(stat.mtimeNs), ctimeNs: String(stat.ctimeNs) });

// baseline must be a trusted prior deep-verify receipt, not scraped filename data.
function verifyNupIdentity(file, baseline) {
  if (!fs.existsSync(file) || !ID.test(baseline?.titleId || '') ||
      !SHA.test(baseline?.tocSha256 || '') || !SHA.test(baseline?.priorFullSha256 || '') ||
      !baseline?.stat || !path.isAbsolute(baseline?.trustedReceiptPath || '') ||
      !SHA.test(baseline.trustedReceiptSha256) ||
      typeof baseline.title !== 'string' || !baseline.title.trim())
    fail('TRUSTED_BASELINE_REQUIRED');
  const receiptStat = fs.lstatSync(baseline.trustedReceiptPath);
  if (!receiptStat.isFile() || receiptStat.isSymbolicLink() || receiptStat.size > 8192)
    fail('TRUSTED_RECEIPT_UNSAFE');
  const receiptBytes = fs.readFileSync(baseline.trustedReceiptPath);
  if (sha(receiptBytes) !== baseline.trustedReceiptSha256)
    fail('TRUSTED_RECEIPT_CHANGED');
  let receipt;
  try { receipt = JSON.parse(receiptBytes); } catch { fail('TRUSTED_RECEIPT_INVALID'); }
  if (receipt.titleId !== baseline.titleId || receipt.nupTocSha256 !== baseline.tocSha256 ||
      receipt.rootNupSha256FromFinalVerification !== baseline.priorFullSha256 ||
      !Array.isArray(receipt.packages) || !receipt.packages.length ||
      receipt.packages.some(p => p.titleId !== baseline.titleId))
    fail('TRUSTED_RECEIPT_MISMATCH');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(fd, { bigint: true });
    const fields = statFields(before);
    if (!before.isFile() || before.nlink !== 1n ||
        Object.keys(fields).some(key => fields[key] !== baseline.stat[key]))
      fail('NUP_SOURCE_STAT_CHANGED');
    const h = readExactly(fd, 128, 0);
    if (h.subarray(0, 4).toString('hex') !== '4e555001' ||
        h.readUInt16LE(4) !== 128 || h.readBigUInt64LE(8) !== 128n)
      fail('NUP_HEADER_INVALID');
    const tocSize = h.readBigUInt64LE(16);
    if (tocSize < 48n || tocSize > 32n * 1024n * 1024n ||
        h.readBigUInt64LE(64) !== before.size ||
        h.readUInt32LE(72) < 1 || h.readUInt32LE(72) > 16)
      fail('NUP_BOUNDS_INVALID');
    const toc = readExactly(fd, Number(tocSize), 128);
    const digest = sha(toc);
    if (digest !== h.subarray(24, 56).toString('hex') || digest !== baseline.tocSha256)
      fail('NUP_TOC_RECEIPT_MISMATCH');
    if (toc.subarray(0, 4).toString('hex') !== '544f4301' ||
        toc.readUInt32LE(4) !== h.readUInt32LE(72)) fail('NUP_TOC_INVALID');
    const packageCount = h.readUInt32LE(72);
    for (let i = 0; i < packageCount; i++) {
      const off = 48 + i * 64;
      if (off + 64 > toc.length ||
          toc.readBigUInt64LE(off).toString(16).toUpperCase().padStart(16, '0') !== baseline.titleId)
        fail('NUP_TITLE_ID_MISMATCH');
    }
    const after = fs.fstatSync(fd, { bigint: true });
    if (Object.keys(fields).some(key => String(after[key]) !== fields[key]))
      fail('NUP_CHANGED_DURING_READ');
    return { verified: true, titleId: baseline.titleId, title: baseline.title,
      identityMethod: 'package-metadata', sourceDigest: baseline.priorFullSha256,
      receiptSha256: baseline.trustedReceiptSha256, tocSha256: digest,
      sourceStat: fields, boundedBytesRead: 128 + toc.length };
  } finally { fs.closeSync(fd); }
}

function verifyCandidateReceipt(candidate, file, baseline) {
  const current = verifyNupIdentity(file, baseline);
  return candidate?.titleId === current.titleId &&
    candidate?.sourceDigest === current.sourceDigest &&
    candidate?.sourceReceiptSha256 === current.receiptSha256 &&
    candidate?.title === current.title;
}

module.exports = { verifyNupIdentity, verifyCandidateReceipt };
