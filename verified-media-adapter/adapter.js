'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const TITLE_ID = /^[0-9A-F]{16}$/;
const SHA = /^[0-9a-f]{64}$/;
const ROLES = ['logo', 'background', 'corner'];
const DIR = { logo: 'logos', background: 'backgrounds', corner: 'corners', corner2d: 'corners-2d', screenshot: 'screenshots' };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const fold = s => String(s || '').normalize('NFKC').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
const fail = code => { const e = new Error(code); e.code = code; throw e; };

function checkClaim(request, claim) {
  if (!TITLE_ID.test(request?.titleId || '') ||
      !['nup', 'extracted'].includes(request?.sourceKind) ||
      !SHA.test(request?.sourceDigest || '') ||
      !SHA.test(request?.receiptSha256 || '')) fail('SOURCE_REQUEST_INVALID');
  if (claim?.verified !== true || claim.titleId !== request.titleId ||
      claim.sourceKind !== request.sourceKind ||
      claim.sourceDigest !== request.sourceDigest ||
      claim.receiptSha256 !== request.receiptSha256 ||
      typeof claim.verifiedTitle !== 'string' ||
      !claim.verifiedTitle.trim() || claim.verifiedTitle.length > 160 ||
      /[\x00-\x1f]/.test(claim.verifiedTitle) ||
      !['package-metadata', 'verified-layout-metadata'].includes(claim.identityMethod))
    fail('SOURCE_RECEIPT_UNVERIFIED');
  if (request.sourceKind === 'nup' && claim.identityMethod !== 'package-metadata')
    fail('NUP_TITLE_UNVERIFIED');
  return claim;
}

function exactProvider(candidate, title, source) {
  if (!candidate || !Number.isSafeInteger(candidate.gameId) || candidate.gameId < 1 ||
      fold(candidate.title) !== fold(title)) return false;
  if (source === 'screenscraper') return candidate.systemId === 296;
  return source === 'igdb' && candidate.platform === 'Nintendo Switch 2';
}

function identifyPng(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 67 || bytes.length > 10 * 1024 * 1024 ||
      bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
    fail('IMAGE_NOT_PNG');
  const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20);
  if (w < 16 || h < 16 || w > 4096 || h > 4096 || w * h > 16000000)
    fail('IMAGE_DIMENSIONS');
  try {
    const result = execFileSync('identify', [
      '-limit', 'memory', '96MiB', '-limit', 'disk', '0',
      '-format', '%m %w %h', 'png:-'
    ], { input: bytes, timeout: 5000, maxBuffer: 256 }).toString('ascii');
    if (result !== 'PNG ' + w + ' ' + h) fail('IMAGE_DECODE');
  } catch { fail('IMAGE_DECODE'); }
  return { bytes: bytes.length, width: w, height: h, sha256: sha(bytes) };
}

function normalizePng(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 16 || bytes.length > 8 * 1024 * 1024)
    fail('IMAGE_DOWNLOAD_INVALID');
  if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
    identifyPng(bytes);
    return bytes;
  }
  const jpeg = bytes.subarray(0, 3).toString('hex') === 'ffd8ff';
  const webp = bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  if (!jpeg && !webp) fail('IMAGE_FORMAT_REJECTED');
  try {
    const png = execFileSync(fs.existsSync('/usr/bin/magick') ? '/usr/bin/magick' :
      fs.existsSync('/usr/bin/convert') ? '/usr/bin/convert' : 'magick', [
      '-limit', 'memory', '96MiB', '-limit', 'disk', '0',
      jpeg ? 'jpeg:-' : 'webp:-', '-strip', 'png:-'
    ], { input: bytes, timeout: 10000, maxBuffer: 10 * 1024 * 1024 });
    identifyPng(png);
    return png;
  } catch { fail('IMAGE_CONVERSION_FAILED'); }
}

function saveNewOrIdentical(file, bytes) {
  try {
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.isSymbolicLink() || st.size !== bytes.length ||
        sha(fs.readFileSync(file)) !== sha(bytes)) fail('STAGE_CONFLICT');
    return false;
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT |
    fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
  try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
  return true;
}

function syncDir(dir) {
  const fd = fs.openSync(dir, fs.constants.O_RDONLY);
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

async function stageVerifiedMedia(request, deps) {
  if (typeof deps?.verifySource !== 'function' ||
      typeof deps?.screenScraper?.lookup !== 'function' ||
      typeof deps?.fetchAsset !== 'function' ||
      !path.isAbsolute(deps?.stageRoot || '')) fail('ADAPTER_DEPENDENCY_INVALID');
  const claim = checkClaim(request, await deps.verifySource(request));
  const title = claim.verifiedTitle.trim();
  let ss = null, screenScraperStatus = 'no-exact-match';
  try { ss = await deps.screenScraper.lookup(title, 296); }
  catch { screenScraperStatus = 'unavailable'; }
  const exactSs = exactProvider(ss, title, 'screenscraper') ? ss : null;
  if (exactSs) screenScraperStatus = 'exact';
  async function acquire(chosen, source) {
    if (!chosen) fail('MEDIA_ROLE_MISSING_LOGO');
    const selected = {};
    for (const role of ROLES) {
      let asset = chosen?.assets?.[role];
      if (source === 'igdb' && role === 'logo') {
        if (typeof deps.approveIgdbLogo !== 'function')
          fail('IGDB_LOGO_REVIEW_REQUIRED');
        const candidates = chosen?.logoCandidates?.length
          ? chosen.logoCandidates : asset ? [asset] : [];
        const approved = await deps.approveIgdbLogo({ claim, gameId: chosen?.gameId,
          candidates: candidates.map(c => c.imageId) });
        if (typeof approved === 'string')
          asset = candidates.find(c => c.imageId === approved);
        else if (approved !== true) asset = null;
        if (!asset) fail('IGDB_LOGO_REVIEW_REQUIRED');
      }
      if (typeof asset?.url !== 'string' || !asset.url ||
          typeof asset.imageId !== 'string' ||
          !/^[A-Za-z0-9:_-]{1,120}$/.test(asset.imageId))
        fail('MEDIA_ROLE_MISSING_' + role.toUpperCase());
      let url;
      try { url = new URL(asset.url); } catch { fail('MEDIA_URL_INVALID'); }
      const allowed = source === 'screenscraper'
        ? url.hostname.endsWith('.screenscraper.fr')
        : url.hostname === 'images.igdb.com';
      if (url.protocol !== 'https:' || !allowed ||
          url.username || url.password) fail('MEDIA_HOST_REJECTED');
      selected[role] = { source, asset, gameId: chosen.gameId };
    }
    // All roles are checked before any file is written.
    const images = {};
    for (const role of ROLES) {
      const entry = selected[role];
      const downloaded = await deps.fetchAsset(entry.asset.url, entry.source);
      const png = normalizePng(downloaded);
      images[role] = { png, ...identifyPng(png) };
    }
    const optionalStatus = { screenshot: 'missing', corner2d: 'missing' };
    for (const optionalRole of ['screenshot', 'corner2d']) {
      const optional = chosen.assets?.[optionalRole];
      if (!optional) continue;
      try {
        const url = new URL(optional.url);
        const allowed = source === 'screenscraper'
          ? url.hostname.endsWith('.screenscraper.fr')
          : url.hostname === 'images.igdb.com';
        if (url.protocol !== 'https:' || !allowed || url.username || url.password ||
            !/^[A-Za-z0-9:_-]{1,120}$/.test(optional.imageId))
          fail('OPTIONAL_MEDIA_SOURCE_REJECTED');
        const bytes = normalizePng(await deps.fetchAsset(optional.url, source));
        images[optionalRole] = { png: bytes, ...identifyPng(bytes) };
        selected[optionalRole] = { source, asset: optional, gameId: chosen.gameId };
        optionalStatus[optionalRole] = 'staged';
      } catch { optionalStatus[optionalRole] = 'invalid'; }
    }
    return { chosen, source, selected, images, optionalStatus };
  }
  let acquired = null;
  if (exactSs && ROLES.every(role => exactSs.assets?.[role])) {
    try { acquired = await acquire(exactSs, 'screenscraper'); }
    catch (e) {
      screenScraperStatus = 'media-invalid';
      if (deps.igdb?.authenticated?.() !== true) throw e;
    }
  } else if (exactSs) {
    screenScraperStatus = 'media-incomplete';
  }
  if (!acquired) {
    if (deps.igdb?.authenticated?.() !== true)
      await acquire(exactSs, 'screenscraper'); // yields the exact missing-role gate
    const found = await deps.igdb.lookup(title, 'Nintendo Switch 2');
    const igdb = exactProvider(found, title, 'igdb') ? found : null;
    acquired = await acquire(igdb, 'igdb');
  }
  const { chosen, source, selected, images, optionalStatus } = acquired;
  const sourceBinding = request.sourceKind === 'nup'
    ? { sourceSha256: request.sourceDigest }
    : { layoutDigest: request.sourceDigest };
  const provenance = {
    schema: 'emuhub.switch2.media-provenance.v1',
    scope: 'exact-package', titleId: request.titleId,
    sourceKind: request.sourceKind, ...sourceBinding,
    sourceReceiptSha256: request.receiptSha256,
    displayTitle: title, identityMethod: claim.identityMethod,
    screenScraperStatus,
    matchKind: source === 'screenscraper' ? 'screenscraper-exact' : 'igdb-exact-switch2',
    provider: source === 'screenscraper' ? 'screenscraper' : 'igdb',
    providerPlatform: source === 'screenscraper' ? 'ScreenScraper system 296' : 'Nintendo Switch 2',
    providerGameId: chosen.gameId, providerTitle: chosen.title,
    logoProvider: source, backgroundProvider: source,
    assets: {
      logoSha256: images.logo.sha256,
      backgroundSha256: images.background.sha256,
      cornerSha256: images.corner.sha256,
      ...(images.screenshot ? { screenshotSha256: images.screenshot.sha256 } : {}),
      ...(images.corner2d ? { corner2dSha256: images.corner2d.sha256 } : {})
    },
    screenshotStatus: optionalStatus.screenshot,
    corner2dStatus: optionalStatus.corner2d,
    cornerKind: source === 'screenscraper' &&
      selected.corner.asset.imageId.includes(':box-3d:') ? '3d' : '2d-fallback',
    gameVideoCandidates: source === 'screenscraper'
      ? chosen.assets?.gameVideo ? [chosen.assets.gameVideo.imageId] : []
      : chosen.videoCandidates || [],
    roleDetails: Object.fromEntries(Object.keys(images).map(role => [role, {
      providerImageId: selected[role].asset.imageId,
      sha256: images[role].sha256, bytes: images[role].bytes,
      width: images[role].width, height: images[role].height
    }]))
  };

  const finalClaim = checkClaim(request, await deps.verifySource(request));
  if (finalClaim.verifiedTitle.trim() !== title)
    fail('SOURCE_TITLE_CHANGED');
  const dir = path.join(deps.stageRoot, request.titleId, request.sourceDigest);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const created = [];
  try {
    for (const role of Object.keys(images)) {
      const p = path.join(dir, DIR[role] + '.png');
      if (saveNewOrIdentical(p, images[role].png)) created.push(p);
    }
    const bytes = Buffer.from(JSON.stringify(provenance, null, 2) + '\n');
    const p = path.join(dir, 'provenance.json');
    if (saveNewOrIdentical(p, bytes)) created.push(p);
    syncDir(dir);
    return { status: 'staged', titleId: request.titleId,
      sourceKind: request.sourceKind, sourceDigest: request.sourceDigest,
      provenancePath: p, provenanceSha256: sha(bytes),
      associationCandidate: {
        titleId: request.titleId, ...sourceBinding, scope: 'exact-package',
        displayTitle: title, provenanceFile: p, provenanceSha256: sha(bytes),
        logo: { bytes: images.logo.bytes, sha256: images.logo.sha256 },
        background: { bytes: images.background.bytes, sha256: images.background.sha256 }
      },
      assets: Object.fromEntries(Object.keys(images).map(role => [role, {
        path: path.join(dir, DIR[role] + '.png'),
        sha256: images[role].sha256, bytes: images[role].bytes
      }])),
      publishAllowed: false };
  } catch (e) {
    for (const p of created.reverse()) {
      try { fs.unlinkSync(p); } catch {}
    }
    throw e;
  }
}

module.exports = { stageVerifiedMedia, checkClaim, exactProvider, identifyPng, normalizePng, fold };
