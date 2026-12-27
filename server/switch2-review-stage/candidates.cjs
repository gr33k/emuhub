'use strict';
const crypto = require('node:crypto');

const SHA = /^[a-f0-9]{64}$/;
const ID = /^[A-F0-9]{16}$/;
const fold = value => String(value || '').normalize('NFKC').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const fail = code => { throw new Error(code); };

function sourceClaim(claim) {
  if (!ID.test(claim?.titleId || '') || !SHA.test(claim?.receiptSha256 || '') ||
      !SHA.test(claim?.sourceDigest || '') || claim.verified !== true ||
      claim.identityMethod !== 'package-metadata' ||
      typeof claim.title !== 'string' || !claim.title.trim() || claim.title.length > 160)
    fail('SOURCE_RECEIPT_REQUIRED');
  return claim.title.trim();
}

function exactUnique(rows, title, predicate) {
  const matches = (Array.isArray(rows) ? rows : []).filter(row =>
    fold(row?.title) === fold(title) && predicate(row));
  return matches.length === 1 ? matches[0] : null;
}

async function image(raw, role, provider, providerGameId, providerImageId, validateImage) {
  const png = Buffer.isBuffer(raw) && raw.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  const jpeg = Buffer.isBuffer(raw) && raw.subarray(0, 3).toString('hex') === 'ffd8ff';
  const webp = Buffer.isBuffer(raw) && raw.subarray(0, 4).toString('ascii') === 'RIFF' &&
    raw.subarray(8, 12).toString('ascii') === 'WEBP';
  if ((!png && !jpeg && !webp) || (role === 'logo' && !png)) fail('CANDIDATE_IMAGE_FORMAT');
  const decoded = await validateImage(raw, role);
  const bytes = decoded?.bytes;
  if (!Buffer.isBuffer(bytes) || bytes.length < 67 || bytes.length > 10 * 1024 * 1024 ||
      bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      !Number.isSafeInteger(decoded.width) || !Number.isSafeInteger(decoded.height) ||
      decoded.width < 16 || decoded.height < 16 || decoded.width > 4096 ||
      decoded.height > 4096 || decoded.width * decoded.height > 16000000 ||
      bytes.readUInt32BE(16) !== decoded.width || bytes.readUInt32BE(20) !== decoded.height ||
      (role === 'logo' && decoded.transparent !== true)) fail('CANDIDATE_IMAGE_INVALID');
  return { provider, providerGameId, providerImageId, sha256: hash(bytes), bytes: bytes.length,
    width: decoded.width, height: decoded.height, inputFormat: png ? 'png' : jpeg ? 'jpeg' : 'webp',
    normalizedFormat: 'png', review: 'required' };
}

async function acquire(claim, providers) {
  const title = sourceClaim(claim);
  if (!providers || typeof providers.screenScraper?.search !== 'function' ||
      typeof providers.steamGridDB?.exactLogo !== 'function' ||
      typeof providers.igdb?.search !== 'function' ||
      typeof providers.fetchImage !== 'function' ||
      typeof providers.validateImage !== 'function') fail('PROVIDER_CONFIG_INVALID');
  const result = { schema: 'emuhub.switch2.private-candidates.v1', titleId: claim.titleId,
    title, sourceDigest: claim.sourceDigest, sourceReceiptSha256: claim.receiptSha256,
    publishAllowed: false, roles: {}, refusals: [] };
  const ssRows = await providers.screenScraper.search(title, 296);
  const ss = exactUnique(ssRows, title, row => row.systemId === 296);
  if (!ss && ssRows?.length) {
    result.refusals.push('SCREENSCRAPER_AMBIGUOUS_OR_WRONG_TITLE');
    return result;
  }
  async function add(role, asset, provider, gameId) {
    if (!asset) return;
    const bytes = await providers.fetchImage(asset, provider);
    result.roles[role] = await image(bytes, role, provider, gameId, asset.imageId,
      providers.validateImage);
  }
  if (ss) {
    for (const role of ['logo', 'background', 'corner', 'screenshot']) {
      try { await add(role, ss.assets?.[role], 'screenscraper', ss.gameId); }
      catch (error) {
        if (role !== 'logo') throw error;
        result.refusals.push('SCREENSCRAPER_LOGO_NOT_TRANSPARENT_PNG');
      }
    }
  }
  if (!result.roles.logo) {
    const logo = await providers.steamGridDB.exactLogo(title, claim.titleId);
    if (logo?.status === 'logo-candidate' && fold(logo.gameTitle) === fold(title) &&
        Number.isSafeInteger(logo.gameId) && Number.isSafeInteger(logo.logoId)) {
      const bytes = await logo.fetchLogo();
      try {
        result.roles.logo = await image(bytes, 'logo', 'steamgriddb', logo.gameId,
          `steamgriddb:${logo.gameId}:${logo.logoId}`, providers.validateImage);
      } catch { result.refusals.push('NO_EXACT_TRANSPARENT_LOGO'); }
    } else result.refusals.push('NO_EXACT_TRANSPARENT_LOGO');
  }
  // IGDB never supplies wheel, screenshot, corner, or video in this lane.
  if (!result.roles.background) {
    const igdbRows = await providers.igdb.search(title, 'Nintendo Switch 2');
    const igdb = exactUnique(igdbRows, title, row => row.platform === 'Nintendo Switch 2');
    if (igdb) await add('background', igdb.assets?.background, 'igdb', igdb.gameId);
    else if (igdbRows?.length) result.refusals.push('IGDB_AMBIGUOUS_OR_WRONG_TITLE');
  }
  return result;
}

// Isolated decision writer: never copies assets or grants Play. Integration must
// supply an authenticated actor, fresh receipt verification, and private store.
async function decide(candidate, decision, deps) {
  if (candidate?.schema !== 'emuhub.switch2.private-candidates.v1' ||
      candidate.publishAllowed !== false || !ID.test(candidate.titleId || '') ||
      !SHA.test(candidate.sourceReceiptSha256 || '') ||
      !['approve', 'reject'].includes(decision?.action) ||
      !['logo', 'background', 'corner', 'screenshot'].includes(decision?.role) ||
      (decision.action === 'approve' && decision.visualReviewed !== true) ||
      typeof deps?.verifyReceipt !== 'function' || typeof deps?.authorizeReviewer !== 'function' ||
      typeof deps?.writeDecisionNoOverwrite !== 'function') fail('APPROVAL_INTEGRATION_REQUIRED');
  const role = candidate.roles?.[decision.role];
  if (!role || !SHA.test(role.sha256 || '') || decision.sha256 !== role.sha256 ||
      decision.titleId !== candidate.titleId ||
      typeof decision.reason !== 'string' || decision.reason.trim().length < 12 ||
      decision.reason.length > 500)
    fail('ROLE_REVIEW_MISMATCH');
  if (await deps.authorizeReviewer(decision.actor) !== true ||
      await deps.verifyReceipt(candidate) !== true) fail('REVIEW_AUTH_OR_SOURCE_STALE');
  const record = { schema: 'emuhub.switch2.private-role-decision.v1',
    titleId: candidate.titleId, title: candidate.title, role: decision.role,
    action: decision.action, actor: decision.actor, reason: decision.reason,
    visualReviewed: decision.visualReviewed === true,
    sourceReceiptSha256: candidate.sourceReceiptSha256, sourceDigest: candidate.sourceDigest,
    image: role, publishAllowed: false, playable: false };
  await deps.writeDecisionNoOverwrite(record);
  return record;
}

module.exports = { acquire, decide };
