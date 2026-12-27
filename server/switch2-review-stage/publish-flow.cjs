'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { publishApproved } = require('./publish-approved.cjs');
const { existingStatus } = require('./existing-status.cjs');
const { titleId: reviewedId } = require('./baseline.cjs');

function createPublishFlow({ loader, decisions, mediaRoot, receiptRoot,
  boundedReceiptFile, boundedReceiptSha256, lockFile, enabled }) {
  if (![mediaRoot, receiptRoot, lockFile].every(path.isAbsolute))
    throw new Error('PUBLISH_CONFIG_INVALID');
  function publish(titleId, role) {
    if (!enabled || titleId !== reviewedId) throw new Error('PUBLISH_NOT_ENABLED');
    const candidate = loader.loadCandidate(titleId);
    const art = candidate.roles?.[role];
    const decision = decisions.read(titleId, role);
    if (!art || decision?.action !== 'approve' || decision.visualReviewed !== true ||
        decision.image?.sha256 !== art.sha256 ||
        decision.sourceReceiptSha256 !== candidate.sourceReceiptSha256 ||
        loader.verifyReceipt(candidate) !== true)
      throw new Error('PRIVATE_APPROVAL_MISMATCH');
    const before = existingStatus(candidate, mediaRoot)[role];
    if (before === 'incumbent-conflict') throw new Error('INCUMBENT_CONFLICT');
    fs.mkdirSync(receiptRoot, { recursive: true, mode: 0o700 });
    const input = { titleId, role, loader, decisions, mediaRoot, receiptRoot,
      boundedReceiptFile, boundedReceiptSha256, lockFile, optIn: 'REVIEWED_ROLE_ONLY' };
    try {
      const output = publishApproved(input);
      return { status: 'published', sha256: output.sha256, playable: false };
    } catch (error) {
      if (error.message !== 'CANONICAL_EXISTS' ||
          existingStatus(candidate, mediaRoot)[role] !== 'already-published-exact') throw error;
      // Existing exact bytes are an idempotent success, not a second publication.
      return { status: 'already-published-exact', sha256: art.sha256, playable: false };
    }
  }
  return { publish };
}
module.exports = { createPublishFlow };
