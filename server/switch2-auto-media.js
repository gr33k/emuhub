'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { identifyPng } = require('../verified-media-adapter/adapter');

const ID = /^[A-F0-9]{16}$/;
const SHA = /^[a-f0-9]{64}$/;
const ROLE_DIR = { logos: 'logo', backgrounds: 'background', corners: 'corner', screenshots: 'screenshot' };
const MAX_TOC = 64 * 1024 * 1024;
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const fail = code => { throw new Error(code); };
const fold = value => String(value || '').normalize('NFKC').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();
const statId = stat => ({ dev: String(stat.dev), ino: String(stat.ino),
  size: String(stat.size), mtimeNs: String(stat.mtimeNs), ctimeNs: String(stat.ctimeNs) });

function readExactly(fd, size, offset) {
  const buffer = Buffer.alloc(size);
  for (let done = 0; done < size;) {
    const count = fs.readSync(fd, buffer, done, size - done, offset + done);
    if (!count) fail('NUP_SHORT_READ');
    done += count;
  }
  return buffer;
}

function hashToc(fd, size, header) {
  const tocHash = crypto.createHash('sha256');
  const boundedHash = crypto.createHash('sha256').update(header);
  const block = Buffer.allocUnsafe(Math.min(size, 1024 * 1024));
  for (let offset = 0; offset < size;) {
    const length = Math.min(block.length, size - offset);
    let done = 0;
    while (done < length) {
      const count = fs.readSync(fd, block, done, length - done, 128 + offset + done);
      if (!count) fail('NUP_SHORT_READ');
      done += count;
    }
    const bytes = block.subarray(0, length);
    tocHash.update(bytes);
    boundedHash.update(bytes);
    offset += length;
  }
  return { tocSha256: tocHash.digest('hex'), boundedDigest: boundedHash.digest('hex') };
}

function verifyNupForMedia(row, sourceRoot) {
  if (!ID.test(row?.titleId || '') || row.sourceType !== 'root-nup-inventory' ||
      typeof row.sourceFile !== 'string' ||
      !/^[^/\\\x00-\x1f]{1,220}\.nup$/i.test(row.sourceFile) ||
      typeof row.query !== 'string' || !row.query.trim() || row.query.length > 160 ||
      /[\x00-\x1f]/.test(row.query) ||
      !path.isAbsolute(sourceRoot || '')) fail('MEDIA_SOURCE_INVALID');
  const file = path.join(sourceRoot, row.sourceFile);
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(fd, { bigint: true });
    const stat = statId(before);
    if (!before.isFile() || before.nlink !== 1n || before.size < 176n ||
        Object.keys(stat).some(key => stat[key] !== row.sourceStat?.[key]))
      fail('MEDIA_SOURCE_CHANGED');
    const header = readExactly(fd, 128, 0);
    if (header.subarray(0, 4).toString('hex') !== '4e555001' ||
        header.readUInt16LE(4) !== 128 || header.readBigUInt64LE(8) !== 128n ||
        header.readBigUInt64LE(64) !== before.size) fail('NUP_HEADER_INVALID');
    const count = header.readUInt32LE(72);
    const tocSize = header.readBigUInt64LE(16);
    if (count < 1 || count > 16 || tocSize < BigInt(48 + count * 64) ||
        tocSize > BigInt(MAX_TOC) || 128n + tocSize > before.size)
      fail('NUP_TOC_BOUNDS_INVALID');
    const { tocSha256, boundedDigest } = hashToc(fd, Number(tocSize), header);
    const toc = readExactly(fd, 48 + count * 64, 128);
    if (tocSha256 !== header.subarray(24, 56).toString('hex') ||
        toc.subarray(0, 4).toString('hex') !== '544f4301' ||
        toc.readUInt32LE(4) !== count) fail('NUP_TOC_INVALID');
    const baseId = BigInt('0x' + row.titleId);
    let baseCount = 0;
    for (let index = 0; index < count; index++) {
      const offset = 48 + index * 64;
      const packageId = toc.readBigUInt64LE(offset);
      const kind = toc.readUInt8(offset + 24);
      // A NUP can bundle one base with its update (+0x800) and add-ons (+0x1000..0x1fff).
      if (kind === 0) {
        if (packageId !== baseId || ++baseCount !== 1) fail('NUP_PACKAGE_ID_CONFLICT');
      } else if (kind === 1) {
        if (packageId !== baseId && packageId !== baseId + 0x800n)
          fail('NUP_PACKAGE_ID_CONFLICT');
      } else if (kind === 2 || kind === 3) {
        if (packageId < baseId + 0x1000n || packageId >= baseId + 0x2000n)
          fail('NUP_PACKAGE_ID_CONFLICT');
      } else fail('NUP_PACKAGE_ID_CONFLICT');
    }
    if (baseCount !== 1) fail('NUP_PACKAGE_ID_CONFLICT');
    const after = statId(fs.fstatSync(fd, { bigint: true }));
    if (Object.keys(stat).some(key => stat[key] !== after[key])) fail('MEDIA_SOURCE_CHANGED');
    return { titleId: row.titleId, sourceFile: row.sourceFile, sourceStat: stat,
      tocSha256, packageCount: count, boundedDigest,
      titleHint: row.query.trim(), titleSource: 'source-filename-hint' };
  } finally { fs.closeSync(fd); }
}

function existingMedia(titleId, mediaRoot) {
  if (!ID.test(titleId || '') || !path.isAbsolute(mediaRoot || '')) fail('MEDIA_ROOT_INVALID');
  const result = {};
  for (const [field, role] of Object.entries(ROLE_DIR)) {
    const file = path.join(mediaRoot, field, titleId + '.png');
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 67 || stat.size > 16 * 1024 * 1024)
        continue;
      const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      try {
        const prefix = readExactly(fd, 24, 0);
        if (prefix.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
            prefix.readUInt32BE(16) >= 16 && prefix.readUInt32BE(20) >= 16)
          result[field] = { role, bytes: stat.size };
      } finally { fs.closeSync(fd); }
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const video = path.join(mediaRoot, 'videos', titleId + '.mp4');
  try {
    const stat = fs.lstatSync(video);
    if (stat.isFile() && !stat.isSymbolicLink() && stat.size >= 16 &&
        stat.size <= 2 * 1024 * 1024 * 1024) {
      const fd = fs.openSync(video, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      try {
        if (readExactly(fd, 8, 0).subarray(4).toString('ascii') === 'ftyp')
          result.videos = { role: 'video', bytes: stat.size };
      } finally { fs.closeSync(fd); }
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  return result;
}

function exactOption(row, search) {
  const options = Array.isArray(search?.candidates) ? search.candidates : [];
  const matches = options.filter(option => fold(option?.title) === fold(row.query) &&
    Number.isSafeInteger(option.gameId) && option.gameId > 0 &&
    (option.provider === 'screenscraper' ? option.systemId === 296 :
      option.provider === 'igdb' && option.platform === 'Nintendo Switch 2'));
  return matches.length === 1 ? matches[0] : null;
}

function readSafe(file, maxBytes) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size < 1 || stat.size > maxBytes)
      fail('MEDIA_PREVIEW_UNSAFE');
    const bytes = fs.readFileSync(fd);
    if (bytes.length !== stat.size) fail('MEDIA_PREVIEW_CHANGED');
    return bytes;
  } finally { fs.closeSync(fd); }
}

function sameSource(left, right) {
  return Object.keys(left).every(key => left[key] === right?.[key]);
}

function createSwitch2AutoMedia({ sourceRoot, mediaRoot, receiptRoot, stageRoot }) {
  if (![sourceRoot, mediaRoot, receiptRoot, stageRoot].every(path.isAbsolute))
    fail('AUTO_MEDIA_CONFIG_INVALID');
  function publish(row, option, preview, requested) {
    const source = verifyNupForMedia(row, sourceRoot);
    if (!option || fold(option.title) !== fold(source.titleHint) ||
        !exactOption(row, { candidates: [option] })) fail('MEDIA_PROVIDER_NOT_EXACT');
    const root = fs.realpathSync(stageRoot);
    const provenancePath = fs.realpathSync(preview?.provenancePath || '');
    if (!provenancePath.startsWith(root + path.sep) ||
        path.basename(provenancePath) !== 'preview-provenance.json')
      fail('MEDIA_PREVIEW_PATH_INVALID');
    const proofBytes = readSafe(provenancePath, 16384);
    if (hash(proofBytes) !== preview.provenanceSha256) fail('MEDIA_PREVIEW_CHANGED');
    const proof = JSON.parse(proofBytes);
    if (proof.status !== 'UNVERIFIED_INVENTORY_PREVIEW' || proof.publishAllowed !== false ||
        proof.sourceKind !== 'nup' || proof.observedTitleId !== source.titleId ||
        path.basename(proof.sourcePath || '') !== source.sourceFile ||
        !sameSource(source.sourceStat, proof.sourceStat) ||
        proof.provider !== option.provider || proof.providerGameId !== option.gameId ||
        fold(proof.providerTitle) !== fold(source.titleHint))
      fail('MEDIA_PREVIEW_IDENTITY_MISMATCH');
    const saved = [], missing = [], existing = [];
    const presentAtStart = existingMedia(source.titleId, mediaRoot);
    for (const field of requested) {
      const role = ROLE_DIR[field];
      if (!role) { missing.push(field); continue; }
      const final = path.join(mediaRoot, field, source.titleId + '.png');
      if (presentAtStart[field]) { existing.push(field); continue; }
      const art = proof.art?.[role];
      const artProvider = art?.provider ||
        (art?.providerImageId?.startsWith('steamgriddb:') ? 'steamgriddb' : proof.provider);
      if (!art || !['screenscraper', 'steamgriddb', 'igdb'].includes(artProvider) ||
          (role === 'logo' && !['screenscraper', 'steamgriddb'].includes(artProvider)) ||
          !SHA.test(art.sha256 || '')) { missing.push(field); continue; }
      const image = readSafe(path.join(path.dirname(provenancePath), role + '-preview.png'), 10 * 1024 * 1024);
      if (hash(image) !== art.sha256 || image.length !== art.bytes)
        fail('MEDIA_PREVIEW_IMAGE_MISMATCH');
      identifyPng(image);
      if (role === 'logo') {
        const opaque = execFileSync('identify', ['-limit', 'memory', '96MiB', '-limit', 'disk', '0',
          '-format', '%[opaque]', 'png:-'], { input: image, timeout: 5000, maxBuffer: 64 })
          .toString('ascii').trim().toLowerCase();
        if (opaque !== 'false') { missing.push(field); continue; }
      }
      // Recheck the bounded package identity immediately before publication.
      if (verifyNupForMedia(row, sourceRoot).boundedDigest !== source.boundedDigest)
        fail('MEDIA_SOURCE_CHANGED');
      const dir = path.join(mediaRoot, field);
      fs.mkdirSync(dir, { recursive: true });
      fs.mkdirSync(receiptRoot, { recursive: true, mode: 0o700 });
      const receiptPath = path.join(receiptRoot, source.titleId + '-' + role + '.json');
      if (fs.existsSync(final)) { existing.push(field); continue; }
      if (fs.existsSync(receiptPath)) fail('MEDIA_RECEIPT_CONFLICT');
      const temp = path.join(dir, '.' + source.titleId + '-' + role + '-' + process.pid + '.tmp');
      const fd = fs.openSync(temp, fs.constants.O_WRONLY | fs.constants.O_CREAT |
        fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
      let linked = false, linkedInode = null, variant = null, variantInode = null;
      try {
        fs.writeFileSync(fd, image); fs.fsyncSync(fd); fs.closeSync(fd);
        // The dedicated Switch 2 preview admits only transparent logos.
        if (role === 'logo' && process.env.SWITCH2_PRIVATE_MEDIA_REVIEW === '1') {
          const variants = path.join(dir, 'transparent');
          fs.mkdirSync(variants, {recursive:true});
          if (!fs.lstatSync(variants).isDirectory()) fail('MEDIA_VARIANT_FOLDER_INVALID');
          variant = path.join(variants, path.basename(final));
          if (fs.existsSync(variant)) {
            if (hash(readSafe(variant, 10 * 1024 * 1024)) !== art.sha256) fail('MEDIA_VARIANT_CONFLICT');
          } else {
            fs.copyFileSync(temp, variant, fs.constants.COPYFILE_EXCL);
            variantInode = fs.lstatSync(variant).ino;
          }
        }
        fs.linkSync(temp, final); linked = true; linkedInode = fs.statSync(temp).ino;
        const receipt = { schema: 'emuhub.switch2.auto-media.v1', titleId: source.titleId,
          sourceFile: source.sourceFile, sourceStat: source.sourceStat,
          sourceIdentity: 'bounded-nup-package-id-and-filename-title-hint',
          tocSha256: source.tocSha256, boundedDigest: source.boundedDigest,
          titleHint: source.titleHint, provider: option.provider,
          providerGameId: option.gameId, providerTitle: option.title,
          role, roleProvider: artProvider, providerImageId: art.providerImageId,
          imageSha256: art.sha256,
          previewProvenanceSha256: hash(proofBytes), bytes: image.length,
          playable: false, createdAt: new Date().toISOString() };
        const receiptFd = fs.openSync(receiptPath, fs.constants.O_WRONLY | fs.constants.O_CREAT |
          fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
        try { fs.writeFileSync(receiptFd, JSON.stringify(receipt, null, 2) + '\n'); fs.fsyncSync(receiptFd); }
        finally { fs.closeSync(receiptFd); }
        saved.push(field);
      } catch (error) {
        if (variantInode && fs.existsSync(variant) && fs.lstatSync(variant).ino === variantInode)
          fs.unlinkSync(variant);
        if (linked && fs.existsSync(final) && fs.statSync(final).ino === linkedInode)
          fs.unlinkSync(final);
        throw error;
      } finally { try { fs.closeSync(fd); } catch {} try { fs.unlinkSync(temp); } catch {} }
    }
    return { saved, missing, existing };
  }
  return { verifyNupForMedia: row => verifyNupForMedia(row, sourceRoot),
    existingMedia: titleId => existingMedia(titleId, mediaRoot), publish, exactOption };
}

module.exports = { createSwitch2AutoMedia, verifyNupForMedia, existingMedia, exactOption };
