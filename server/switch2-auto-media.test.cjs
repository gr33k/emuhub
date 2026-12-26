'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { createSwitch2AutoMedia, verifyNupForMedia, exactOption, existingMedia } =
  require('./switch2-auto-media');
const { runSwitch2SourceScrapeJob } = require('./switch2-source-scrape-job');

const ID = '0400245021D2C000';
const hash = bytes => crypto.createHash('sha256').update(bytes).digest();

function makeNup(root, packageId = ID) {
  const file = path.join(root, `Yoshi [${ID}].nup`);
  const toc = Buffer.alloc(112);
  toc.write('TOC\x01', 0, 'binary');
  toc.writeUInt32LE(1, 4);
  toc.writeBigUInt64LE(BigInt('0x' + packageId), 48);
  const header = Buffer.alloc(128);
  header.write('NUP\x01', 0, 'binary');
  header.writeUInt16LE(128, 4);
  header.writeBigUInt64LE(128n, 8);
  header.writeBigUInt64LE(BigInt(toc.length), 16);
  hash(toc).copy(header, 24);
  header.writeBigUInt64LE(BigInt(header.length + toc.length), 64);
  header.writeUInt32LE(1, 72);
  fs.writeFileSync(file, Buffer.concat([header, toc]));
  const stat = fs.lstatSync(file, { bigint: true });
  return { titleId: ID, sourceType: 'root-nup-inventory',
    sourceFile: path.basename(file), query: 'Yoshi and the Mysterious Book',
    sourceStat: { dev: String(stat.dev), ino: String(stat.ino), size: String(stat.size),
      mtimeNs: String(stat.mtimeNs), ctimeNs: String(stat.ctimeNs) },
    sourceVariants: [], preparation: 'nup-only' };
}

function makeLayeredNup(root, packages) {
  const file = path.join(root, `Yoshi [${ID}].nup`);
  const toc = Buffer.alloc(48 + packages.length * 64);
  toc.write('TOC\x01', 0, 'binary');
  toc.writeUInt32LE(packages.length, 4);
  for (const [index, entry] of packages.entries()) {
    const offset = 48 + index * 64;
    toc.writeBigUInt64LE(entry.id, offset);
    toc.writeUInt8(entry.kind, offset + 24);
  }
  const header = Buffer.alloc(128);
  header.write('NUP\x01', 0, 'binary');
  header.writeUInt16LE(128, 4);
  header.writeBigUInt64LE(128n, 8);
  header.writeBigUInt64LE(BigInt(toc.length), 16);
  hash(toc).copy(header, 24);
  header.writeBigUInt64LE(BigInt(header.length + toc.length), 64);
  header.writeUInt32LE(packages.length, 72);
  fs.writeFileSync(file, Buffer.concat([header, toc]));
  return { titleId: ID, sourceType: 'root-nup-inventory',
    sourceFile: path.basename(file), query: 'Yoshi and the Mysterious Book',
    sourceStat: makeStat(file), sourceVariants: [], preparation: 'nup-only' };
}

test('bounded NUP identity accepts a matching package and refuses a conflicting title ID', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'switch2-auto-'));
  try {
    const valid = makeNup(root);
    const proof = verifyNupForMedia(valid, root);
    assert.equal(proof.titleId, ID);
    assert.equal(proof.titleSource, 'source-filename-hint');
    assert.match(proof.boundedDigest, /^[a-f0-9]{64}$/);
    makeNup(root, '0400245021D2C800');
    const changed = { ...valid, sourceStat: makeStat(path.join(root, valid.sourceFile)) };
    assert.throws(() => verifyNupForMedia(changed, root), /NUP_PACKAGE_ID_CONFLICT/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('source identity accepts only base-linked updates and add-ons', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'switch2-layers-'));
  const base = BigInt('0x' + ID);
  try {
    let row = makeLayeredNup(root, [
      { id: base, kind: 0 }, { id: base, kind: 1 }, { id: base + 0x1001n, kind: 2 },
    ]);
    assert.equal(verifyNupForMedia(row, root).packageCount, 3);
    row = makeLayeredNup(root, [
      { id: base, kind: 0 }, { id: base + 0x800n, kind: 1 },
    ]);
    assert.equal(verifyNupForMedia(row, root).packageCount, 2);
    for (const bad of [
      [{ id: base, kind: 0 }, { id: base + 0x2000n, kind: 1 }],
      [{ id: base, kind: 0 }, { id: base + 0x3001n, kind: 2 }],
      [{ id: base, kind: 0 }, { id: base, kind: 0 }],
      [{ id: base + 0x800n, kind: 1 }],
    ]) {
      row = makeLayeredNup(root, bad);
      assert.throws(() => verifyNupForMedia(row, root), /NUP_PACKAGE_ID_CONFLICT/);
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

function makeStat(file) {
  const stat = fs.lstatSync(file, { bigint: true });
  return { dev: String(stat.dev), ino: String(stat.ino), size: String(stat.size),
    mtimeNs: String(stat.mtimeNs), ctimeNs: String(stat.ctimeNs) };
}

test('provider selection requires a unique exact title on the Switch 2 platform', () => {
  const row = { query: 'Yoshi and the Mysterious Book' };
  const good = { provider: 'igdb', gameId: 123, title: row.query,
    platform: 'Nintendo Switch 2' };
  assert.deepEqual(exactOption(row, { candidates: [good] }), good);
  assert.equal(exactOption(row, { candidates: [good, { ...good, gameId: 124 }] }), null);
  assert.equal(exactOption(row, { candidates: [{ ...good, platform: 'Nintendo Switch' }] }), null);
  assert.equal(exactOption(row, { candidates: [{ ...good, title: 'Yoshi' }] }), null);
});

test('the scanner saves a new exact media role and leaves gameplay false', async () => {
  const row = { titleId: ID, query: 'Yoshi and the Mysterious Book',
    sourceVariants: [], sourceFile: `Yoshi [${ID}].nup` };
  const option = { provider: 'igdb', gameId: 123, title: row.query,
    platform: 'Nintendo Switch 2' };
  const calls = [];
  const service = {
    candidates: () => [row], existingMedia: () => ({}),
    verifySource: () => ({ titleId: ID }),
    search: async () => ({ candidates: [option] }),
    exactOption,
    preview: async () => ({ status: 'UNVERIFIED_INVENTORY_PREVIEW',
      publishAllowed: false, roles: ['logo'] }),
    publishExact: (_, selected, __, missing) => {
      calls.push({ selected, missing });
      return { saved: ['logos'], existing: [], missing: ['corners'] };
    },
  };
  const job = {};
  await runSwitch2SourceScrapeJob(job, { scope: 'all',
    artTypes: ['logos', 'corners'] }, service, () => {});
  assert.equal(job.status, 'done');
  assert.equal(job.gameResults[0].logos, 'ok');
  assert.equal(job.gameResults[0].corners, 'not_found');
  assert.equal(job.gameResults[0].playable, false);
  assert.equal(job.gameResults[0].previewStatus, 'media-saved');
  assert.deepEqual(calls[0].missing, ['logos', 'corners']);
});

test('Games With No Media skips already-present artwork without provider calls', async () => {
  const row = { titleId: ID, query: 'Yoshi', sourceVariants: [] };
  const job = {};
  await runSwitch2SourceScrapeJob(job, { scope: 'empty', artTypes: ['logos'] }, {
    candidates: () => [row], existingMedia: () => ({ logos: { role: 'logo' } }),
    verifySource: () => { throw Error('unexpected'); },
    search: () => { throw Error('unexpected'); },
    preview: () => { throw Error('unexpected'); },
    exactOption, publishExact: () => { throw Error('unexpected'); },
  }, () => {});
  assert.equal(job.total, 0);
  assert.equal(job.progress, 100);
});

test('existing media is preserved, not treated as an empty game', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'switch2-media-'));
  try {
    fs.mkdirSync(path.join(root, 'logos'));
    const png = Buffer.alloc(67);
    Buffer.from('89504e470d0a1a0a', 'hex').copy(png);
    png.writeUInt32BE(32, 16); png.writeUInt32BE(32, 20);
    fs.writeFileSync(path.join(root, 'logos', ID + '.png'), png);
    assert.deepEqual(Object.keys(existingMedia(ID, root)), ['logos']);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('only a per-title MP4 counts as an existing game video', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'switch2-video-'));
  try {
    fs.mkdirSync(path.join(root, 'videos'));
    const video = Buffer.alloc(16);
    video.writeUInt32BE(16, 0);
    video.write('ftyp', 4, 'ascii');
    fs.writeFileSync(path.join(root, 'videos', 'default.mp4'), video);
    assert.equal(existingMedia(ID, root).videos, undefined);
    fs.writeFileSync(path.join(root, 'videos', ID + '.mp4'), video);
    assert.equal(existingMedia(ID, root).videos.bytes, 16);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('missing-selected scope reports video absence without contacting image providers', async () => {
  const row = { titleId: ID, query: 'Yoshi', sourceVariants: [] };
  const present = { logos: {}, backgrounds: {}, screenshots: {}, corners: {} };
  const logs = [];
  const service = {
    candidates: () => [row], existingMedia: () => present,
    verifySource: () => { throw Error('unexpected'); },
    search: () => { throw Error('unexpected'); },
    preview: () => { throw Error('unexpected'); },
    exactOption, publishExact: () => { throw Error('unexpected'); },
  };
  const job = {};
  await runSwitch2SourceScrapeJob(job, { scope: 'missing',
    artTypes: ['logos', 'backgrounds', 'corners', 'videos'] }, service,
  (_, message) => logs.push(message));
  assert.equal(job.total, 1);
  assert.equal(job.gameResults[0].videos, 'not_found');
  assert.equal(job.gameResults[0].previewStatus, 'video-unavailable');
  assert.match(logs.join('\n'), /game video missing/);
  assert.match(job.userMessage, /1 game video\(s\) missing/);
  const complete = {};
  await runSwitch2SourceScrapeJob(complete, { scope: 'missing',
    artTypes: ['videos'] }, { ...service,
    existingMedia: () => ({ ...present, videos: {} }) }, () => {});
  assert.equal(complete.total, 0);
});

test('exact provider art publishes once with source-bound receipt and never overwrites',
  { skip: !fs.existsSync('/usr/bin/convert') }, () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'switch2-publish-'));
    try {
      const sourceRoot = path.join(root, 'roms');
      const mediaRoot = path.join(root, 'media');
      const receiptRoot = path.join(root, 'receipts');
      const stageRoot = path.join(root, 'previews');
      fs.mkdirSync(sourceRoot); fs.mkdirSync(mediaRoot); fs.mkdirSync(stageRoot);
      const row = makeNup(sourceRoot);
      const image = execFileSync('convert', ['-size', '32x32', 'xc:none',
        '-fill', '#00cc88', '-draw', 'rectangle 4,4 27,27', 'png:-']);
      const dir = path.join(stageRoot, 'exact'); fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'logo-preview.png'), image);
      const proof = { status: 'UNVERIFIED_INVENTORY_PREVIEW', publishAllowed: false,
        sourceKind: 'nup', observedTitleId: ID,
        sourcePath: path.join(sourceRoot, row.sourceFile), sourceStat: row.sourceStat,
        provider: 'screenscraper', providerGameId: 123,
        providerTitle: row.query,
        art: { logo: { provider: 'screenscraper', providerImageId: 'wheel-123',
          sha256: hash(image).toString('hex'), bytes: image.length } } };
      const proofBytes = Buffer.from(JSON.stringify(proof));
      const provenancePath = path.join(dir, 'preview-provenance.json');
      fs.writeFileSync(provenancePath, proofBytes);
      const preview = { provenancePath, provenanceSha256: hash(proofBytes).toString('hex') };
      const option = { provider: 'screenscraper', gameId: 123,
        title: row.query, systemId: 296 };
      const auto = createSwitch2AutoMedia({ sourceRoot, mediaRoot, receiptRoot, stageRoot });
      assert.deepEqual(auto.publish(row, option, preview, ['logos']).saved, ['logos']);
      const final = path.join(mediaRoot, 'logos', ID + '.png');
      const firstHash = hash(fs.readFileSync(final)).toString('hex');
      assert.equal(firstHash, hash(image).toString('hex'));
      assert.equal(JSON.parse(fs.readFileSync(path.join(receiptRoot, ID + '-logo.json'))).playable, false);
      assert.deepEqual(auto.publish(row, option, preview, ['logos']).existing, ['logos']);
      assert.equal(hash(fs.readFileSync(final)).toString('hex'), firstHash);
      const bad = { ...row, sourceStat: { ...row.sourceStat, size: '999' } };
      assert.throws(() => auto.publish(bad, option, preview, ['backgrounds']), /MEDIA_SOURCE_CHANGED/);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
