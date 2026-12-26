const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const zlib = require('node:zlib');

const {
  RetroAchievementsRcheevosHashError,
  RetroAchievementsRcheevosHashResolver,
  parseArchiveListing,
} = require('./retroachievements-rcheevos-hash');

function md5(buffer) {
  return crypto.createHash('md5').update(buffer).digest('hex');
}

function buildCso(content, blockBytes = 2048) {
  const blocks = [];
  for (let offset = 0; offset < content.length; offset += blockBytes) {
    const chunk = content.subarray(offset, Math.min(content.length, offset + blockBytes));
    const storedRaw = blocks.length % 2 === 0;
    blocks.push({ storedRaw, data: storedRaw ? chunk : zlib.deflateRawSync(chunk) });
  }
  const headerBytes = 24;
  const index = Buffer.alloc((blocks.length + 1) * 4);
  let cursor = headerBytes + index.length;
  for (let block = 0; block < blocks.length; block += 1) {
    index.writeUInt32LE((cursor | (blocks[block].storedRaw ? 0x80000000 : 0)) >>> 0, block * 4);
    cursor += blocks[block].data.length;
  }
  index.writeUInt32LE(cursor, blocks.length * 4);
  const header = Buffer.alloc(headerBytes);
  header.write('CISO', 0, 'ascii');
  header.writeUInt32LE(headerBytes, 4);
  header.writeBigUInt64LE(BigInt(content.length), 8);
  header.writeUInt32LE(blockBytes, 16);
  header[20] = 1;
  header[21] = 0;
  return Buffer.concat([header, index, ...blocks.map((block) => block.data)]);
}

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-rcheevos-test-'));
  const romsDir = path.join(root, 'roms');
  const systemDir = path.join(romsDir, 'atari2600');
  fs.mkdirSync(systemDir, { recursive: true });
  const binaryPath = path.join(root, 'fake-hash.js');
  fs.writeFileSync(binaryPath, `#!/usr/bin/env node
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
let target = process.argv[3];
if (/\\.cue$/i.test(target)) {
  const cue = fs.readFileSync(target, 'utf8');
  const match = /FILE\\s+"([^"]+)"/i.exec(cue);
  if (!match) process.exit(65);
  target = path.join(path.dirname(target), match[1]);
}
if (/\\.gdi$/i.test(target)) {
  const tracks = fs.readFileSync(target, 'utf8').trim().split(/\\r?\\n/).slice(1);
  const last = tracks.at(-1)?.trim().split(/\\s+/);
  if (!last || last.length < 5) process.exit(65);
  target = path.join(path.dirname(target), last[4]);
}
process.stdout.write(crypto.createHash('md5').update(fs.readFileSync(target)).digest('hex') + '\\n');
`, { mode: 0o700 });
  return {
    root,
    romsDir,
    systemDir,
    resolver: new RetroAchievementsRcheevosHashResolver({ romsDir, binaryPath }),
  };
}

test('parses only bounded regular archive members', () => {
  const listing = [
    'Path = game.a26',
    'Folder = -',
    'Size = 4096',
    '',
    'Path = folder',
    'Folder = +',
    'Size = 0',
    '',
  ].join('\n');
  assert.deepEqual(parseArchiveListing(listing), [{ Path: 'game.a26', Folder: '-', Size: 4096 }]);
});

test('hashes a trusted raw game path and a single matching archived cartridge', async (t) => {
  const current = fixture();
  t.after(() => fs.rmSync(current.root, { recursive: true, force: true }));
  const content = Buffer.from('rcheevos exact cartridge payload');
  fs.writeFileSync(path.join(current.systemDir, 'raw.a26'), content);
  assert.equal(await current.resolver.hashGame({
    systemId: 'atari2600',
    sourceFile: 'raw.a26',
    consoleId: 25,
    contentExtensions: ['a26'],
  }), md5(content));

  const archiveRoot = path.join(current.root, 'archive');
  fs.mkdirSync(archiveRoot);
  fs.writeFileSync(path.join(archiveRoot, 'game.a26'), content);
  childProcess.execFileSync('zip', ['-q', path.join(current.systemDir, 'game.zip'), 'game.a26'], { cwd: archiveRoot });
  assert.equal(await current.resolver.hashGame({
    systemId: 'atari2600',
    sourceFile: 'game.zip',
    consoleId: 25,
    contentExtensions: ['a26'],
  }), md5(content));
});

test('passes an exact Arcade ZIP name to rcheevos without unpacking the ROM set', async (t) => {
  const current = fixture();
  t.after(() => fs.rmSync(current.root, { recursive: true, force: true }));
  const arcadeDir = path.join(current.romsDir, 'arcade');
  fs.mkdirSync(arcadeDir, { recursive: true });
  fs.writeFileSync(path.join(arcadeDir, 'avspirit.zip'), Buffer.from('bounded exact DAT fixture'));
  const arcadeBinary = path.join(current.root, 'fake-arcade-hash.js');
  fs.writeFileSync(arcadeBinary, `#!/usr/bin/env node
const crypto = require('node:crypto');
const path = require('node:path');
const stem = path.basename(process.argv[3], path.extname(process.argv[3]));
process.stdout.write(crypto.createHash('md5').update(stem).digest('hex') + '\\n');
`, { mode: 0o700 });
  const resolver = new RetroAchievementsRcheevosHashResolver({
    romsDir: current.romsDir,
    binaryPath: arcadeBinary,
  });
  assert.equal(await resolver.hashGame({
    systemId: 'arcade',
    sourceFile: 'avspirit.zip',
    consoleId: 27,
    maxContentBytes: 512 * 1024 * 1024,
    contentTransform: 'arcade-filename',
  }), md5(Buffer.from('avspirit')));
});

test('fails closed for traversal, symlinks, and ambiguous cartridge archives', async (t) => {
  const current = fixture();
  t.after(() => fs.rmSync(current.root, { recursive: true, force: true }));
  const outside = path.join(current.root, 'outside.a26');
  fs.writeFileSync(outside, 'outside');
  fs.symlinkSync(outside, path.join(current.systemDir, 'linked.a26'));

  for (const sourceFile of ['../outside.a26', 'linked.a26']) {
    await assert.rejects(
      current.resolver.hashGame({
        systemId: 'atari2600',
        sourceFile,
        consoleId: 25,
        contentExtensions: ['a26'],
      }),
      RetroAchievementsRcheevosHashError,
    );
  }

  const archiveRoot = path.join(current.root, 'ambiguous');
  fs.mkdirSync(archiveRoot);
  fs.writeFileSync(path.join(archiveRoot, 'one.a26'), 'one');
  fs.writeFileSync(path.join(archiveRoot, 'two.a26'), 'two');
  childProcess.execFileSync('zip', ['-q', path.join(current.systemDir, 'ambiguous.zip'), 'one.a26', 'two.a26'], { cwd: archiveRoot });
  await assert.rejects(
    current.resolver.hashGame({
      systemId: 'atari2600',
      sourceFile: 'ambiguous.zip',
      consoleId: 25,
      contentExtensions: ['a26'],
    }),
    RetroAchievementsRcheevosHashError,
  );
});

test('selects the natural first disk only when a lane explicitly requests multi-disk identification', async (t) => {
  const current = fixture();
  t.after(() => fs.rmSync(current.root, { recursive: true, force: true }));
  const archiveRoot = path.join(current.root, 'multi-disk');
  fs.mkdirSync(archiveRoot);
  fs.writeFileSync(path.join(archiveRoot, 'Game Disk 10.d88'), 'disk ten');
  fs.writeFileSync(path.join(archiveRoot, 'Game Disk 2.d88'), 'disk two');
  fs.writeFileSync(path.join(archiveRoot, 'Game Disk 1.d88'), 'disk one');
  childProcess.execFileSync('zip', [
    '-q',
    path.join(current.systemDir, 'multi-disk.zip'),
    'Game Disk 10.d88',
    'Game Disk 2.d88',
    'Game Disk 1.d88',
  ], { cwd: archiveRoot });

  assert.equal(await current.resolver.hashGame({
    systemId: 'atari2600',
    sourceFile: 'multi-disk.zip',
    consoleId: 47,
    contentExtensions: ['d88'],
    archiveMemberStrategy: 'first-natural',
  }), md5(Buffer.from('disk one')));
});

test('extracts one bounded cue and its sibling tracks for archived optical hashing', async (t) => {
  const current = fixture();
  t.after(() => fs.rmSync(current.root, { recursive: true, force: true }));
  const archiveRoot = path.join(current.root, 'disc-archive');
  const discRoot = path.join(archiveRoot, 'Game Disc');
  fs.mkdirSync(discRoot, { recursive: true });
  const track = Buffer.from('provider-visible optical data track');
  fs.writeFileSync(path.join(discRoot, 'Game Disc.bin'), track);
  fs.writeFileSync(path.join(discRoot, 'Game Disc.cue'), 'FILE "Game Disc.bin" BINARY\n  TRACK 01 MODE1/2352\n');
  fs.mkdirSync(path.join(archiveRoot, 'Other Disc'));
  fs.writeFileSync(path.join(archiveRoot, 'Other Disc', 'ignored.bin'), 'not part of the selected disc');
  childProcess.execFileSync('zip', [
    '-q',
    '-r',
    path.join(current.systemDir, 'disc.zip'),
    'Game Disc',
    'Other Disc',
  ], { cwd: archiveRoot });

  const tempRootsBefore = new Set(fs.readdirSync(os.tmpdir())
    .filter((name) => name.startsWith('emuhub-ra-hash-')));
  assert.equal(await current.resolver.hashGame({
    systemId: 'atari2600',
    sourceFile: 'disc.zip',
    consoleId: 49,
    contentExtensions: ['cue', 'ccd', 'toc', 'm3u'],
    archiveMemberStrategy: 'disc-set',
    maxContentBytes: 1024 * 1024,
  }), md5(track));
  const tempRootsAfter = fs.readdirSync(os.tmpdir())
    .filter((name) => name.startsWith('emuhub-ra-hash-') && !tempRootsBefore.has(name));
  assert.deepEqual(tempRootsAfter, []);
});

test('uses the bounded unar fallback only when p7zip cannot decode a RAR disc set', async (t) => {
  const current = fixture();
  t.after(() => fs.rmSync(current.root, { recursive: true, force: true }));
  const archiveRoot = path.join(current.root, 'legacy-rar-source');
  const discRoot = path.join(archiveRoot, 'Legacy Disc');
  fs.mkdirSync(discRoot, { recursive: true });
  const track = Buffer.from('legacy rar provider-visible optical data');
  fs.writeFileSync(path.join(discRoot, 'Legacy Disc.bin'), track);
  fs.writeFileSync(path.join(discRoot, 'Legacy Disc.cue'), 'FILE "LEGACY DISC.BIN" BINARY\n  TRACK 01 MODE1/2352\n');
  childProcess.execFileSync('zip', [
    '-q',
    '-r',
    path.join(current.systemDir, 'legacy-disc.rar'),
    'Legacy Disc',
  ], { cwd: archiveRoot });

  const fakeSevenZip = path.join(current.root, 'fake-seven-zip.js');
  fs.writeFileSync(fakeSevenZip, `#!/usr/bin/env node
const childProcess = require('node:child_process');
const args = process.argv.slice(2);
if (args[0] !== 'l') process.exit(2);
const result = childProcess.spawnSync('7z', args, { stdio: 'inherit' });
process.exit(result.status ?? 1);
`, { mode: 0o700 });
  const fakeUnar = path.join(current.root, 'fake-unar.js');
  fs.writeFileSync(fakeUnar, `#!/usr/bin/env node
const childProcess = require('node:child_process');
const args = process.argv.slice(2);
const outputIndex = args.indexOf('-o');
if (outputIndex < 0 || !args[outputIndex + 1] || !args[outputIndex + 2]) process.exit(64);
const output = args[outputIndex + 1];
const archive = args[outputIndex + 2];
const members = args.slice(outputIndex + 3);
const result = childProcess.spawnSync('7z', ['x', '-y', '-o' + output, archive, ...members], { stdio: 'ignore' });
process.exit(result.status ?? 1);
`, { mode: 0o700 });

  const resolver = new RetroAchievementsRcheevosHashResolver({
    romsDir: current.romsDir,
    binaryPath: path.join(current.root, 'fake-hash.js'),
    sevenZipPath: fakeSevenZip,
    unarPath: fakeUnar,
  });
  assert.equal(await resolver.hashGame({
    systemId: 'atari2600',
    sourceFile: 'legacy-disc.rar',
    consoleId: 49,
    contentExtensions: ['cue'],
    archiveMemberStrategy: 'disc-set',
    maxContentBytes: 1024 * 1024,
  }), md5(track));
});

test('uses the bounded unar fallback for one legacy RAR cartridge member', async (t) => {
  const current = fixture();
  t.after(() => fs.rmSync(current.root, { recursive: true, force: true }));
  const archiveRoot = path.join(current.root, 'legacy-single-rar');
  fs.mkdirSync(path.join(archiveRoot, 'Game'), { recursive: true });
  const content = Buffer.from('legacy rar single-member cartridge');
  fs.writeFileSync(path.join(archiveRoot, 'Game', 'Game.nds'), content);
  childProcess.execFileSync('zip', [
    '-q',
    '-r',
    path.join(current.systemDir, 'legacy-single.rar'),
    'Game',
  ], { cwd: archiveRoot });

  const fakeSevenZip = path.join(current.root, 'fake-seven-zip-single.js');
  fs.writeFileSync(fakeSevenZip, `#!/usr/bin/env node
const childProcess = require('node:child_process');
const args = process.argv.slice(2);
if (args[0] !== 'l') process.exit(2);
const result = childProcess.spawnSync('7z', args, { stdio: 'inherit' });
process.exit(result.status ?? 1);
`, { mode: 0o700 });
  const fakeUnar = path.join(current.root, 'fake-unar-single.js');
  fs.writeFileSync(fakeUnar, `#!/usr/bin/env node
const childProcess = require('node:child_process');
const args = process.argv.slice(2);
const outputIndex = args.indexOf('-o');
if (outputIndex < 0 || !args[outputIndex + 1] || !args[outputIndex + 2] || !args[outputIndex + 3]) process.exit(64);
const output = args[outputIndex + 1];
const archive = args[outputIndex + 2];
const member = args[outputIndex + 3];
const result = childProcess.spawnSync('7z', ['x', '-y', '-o' + output, archive, member], { stdio: 'ignore' });
process.exit(result.status ?? 1);
`, { mode: 0o700 });

  const resolver = new RetroAchievementsRcheevosHashResolver({
    romsDir: current.romsDir,
    binaryPath: path.join(current.root, 'fake-hash.js'),
    sevenZipPath: fakeSevenZip,
    unarPath: fakeUnar,
  });
  assert.equal(await resolver.hashGame({
    systemId: 'atari2600',
    sourceFile: 'legacy-single.rar',
    consoleId: 18,
    contentExtensions: ['nds'],
    maxContentBytes: 1024 * 1024,
  }), md5(content));
});

test('converts only the bounded Neo Geo CD CHD data track for provider hashing', async (t) => {
  const current = fixture();
  t.after(() => fs.rmSync(current.root, { recursive: true, force: true }));
  const chdPath = path.join(current.systemDir, 'game.chd');
  fs.writeFileSync(chdPath, 'fake chd');
  const chdmanPath = path.join(current.root, 'fake-chdman.js');
  fs.writeFileSync(chdmanPath, `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === 'info') {
  process.stdout.write('Unit Size:    2,448 bytes\\nMetadata: TRACK:1 TYPE:MODE1 SUBTYPE:NONE FRAMES:17 PREGAP:0\\n');
  process.exit(0);
}
if (args[0] === 'extractraw') {
  const output = args[args.indexOf('-o') + 1];
  const bytes = Number(args[args.indexOf('-ib') + 1]);
  const raw = Buffer.alloc(bytes, 0xee);
  for (let frame = 0; frame < 17; frame += 1) {
    raw.fill(frame, frame * 2448, frame * 2448 + 2048);
  }
  fs.writeFileSync(output, raw);
  process.exit(0);
}
process.exit(64);
`, { mode: 0o700 });
  current.resolver = new RetroAchievementsRcheevosHashResolver({
    romsDir: current.romsDir,
    binaryPath: path.join(current.root, 'fake-hash.js'),
    chdmanPath,
  });
  const expected = Buffer.concat(Array.from({ length: 17 }, (_, frame) => Buffer.alloc(2048, frame)));
  const tempRootsBefore = new Set(fs.readdirSync(os.tmpdir())
    .filter((name) => name.startsWith('emuhub-ra-hash-')));
  assert.equal(await current.resolver.hashGame({
    systemId: 'atari2600',
    sourceFile: 'game.chd',
    consoleId: 56,
    contentExtensions: ['chd', 'cue'],
    contentTransform: 'neocd-chd-track1',
  }), md5(expected));
  const tempRootsAfter = fs.readdirSync(os.tmpdir())
    .filter((name) => name.startsWith('emuhub-ra-hash-') && !tempRootsBefore.has(name));
  assert.deepEqual(tempRootsAfter, []);
});

test('normalizes a bounded optical CHD before provider hashing', async (t) => {
  const current = fixture();
  t.after(() => fs.rmSync(current.root, { recursive: true, force: true }));
  const chdPath = path.join(current.systemDir, 'playstation.chd');
  fs.writeFileSync(chdPath, 'fake optical chd');
  const track = Buffer.from('provider-visible PlayStation optical track');
  const chdmanPath = path.join(current.root, 'fake-optical-chdman.js');
  fs.writeFileSync(chdmanPath, `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === 'info') {
  process.stdout.write('Logical size: 4,096 bytes\\n');
  process.exit(0);
}
if (args[0] === 'extractcd') {
  const cue = args[args.indexOf('-o') + 1];
  const bin = args[args.indexOf('-ob') + 1];
  fs.writeFileSync(bin, ${JSON.stringify(track.toString('base64'))}, 'base64');
  fs.writeFileSync(cue, 'FILE "content.bin" BINARY\\n  TRACK 01 MODE2/2352\\n');
  process.exit(0);
}
process.exit(64);
`, { mode: 0o700 });
  const resolver = new RetroAchievementsRcheevosHashResolver({
    romsDir: current.romsDir,
    binaryPath: path.join(current.root, 'fake-hash.js'),
    chdmanPath,
  });
  assert.equal(await resolver.hashGame({
    systemId: 'atari2600',
    sourceFile: 'playstation.chd',
    consoleId: 12,
    contentExtensions: ['chd', 'cue'],
    contentTransform: 'optical-chd',
    maxContentBytes: 1024 * 1024,
  }), md5(track));
});

test('normalizes a bounded Dreamcast CHD into split GDI tracks before provider hashing', async (t) => {
  const current = fixture();
  t.after(() => fs.rmSync(current.root, { recursive: true, force: true }));
  const chdPath = path.join(current.systemDir, 'dreamcast.chd');
  fs.writeFileSync(chdPath, 'fake Dreamcast chd');
  const bootTrack = Buffer.from('provider-visible Dreamcast boot track');
  const chdmanPath = path.join(current.root, 'fake-dreamcast-chdman.js');
  fs.writeFileSync(chdmanPath, `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
if (args[0] === 'info') {
  process.stdout.write('Logical size: 16,384 bytes\\n');
  process.exit(0);
}
if (args[0] === 'extractcd') {
  const gdi = args[args.indexOf('-o') + 1];
  const root = path.dirname(gdi);
  fs.writeFileSync(path.join(root, 'content01.bin'), 'boot-session');
  fs.writeFileSync(path.join(root, 'content02.raw'), 'audio-session');
  fs.writeFileSync(path.join(root, 'content03.bin'), ${JSON.stringify(bootTrack.toString('base64'))}, 'base64');
  fs.writeFileSync(gdi, [
    '3',
    '1 0 4 2352 content01.bin 0',
    '2 600 0 2352 content02.raw 0',
    '3 45000 4 2352 content03.bin 0',
    '',
  ].join('\\n'));
  process.exit(0);
}
process.exit(64);
`, { mode: 0o700 });
  const resolver = new RetroAchievementsRcheevosHashResolver({
    romsDir: current.romsDir,
    binaryPath: path.join(current.root, 'fake-hash.js'),
    chdmanPath,
  });
  assert.equal(await resolver.hashGame({
    systemId: 'atari2600',
    sourceFile: 'dreamcast.chd',
    consoleId: 40,
    contentExtensions: ['chd', 'gdi'],
    contentTransform: 'dreamcast-chd',
    maxContentBytes: 1024 * 1024,
  }), md5(bootTrack));
});

test('decodes bounded raw and compressed CISO blocks before PSP hashing', async (t) => {
  const current = fixture();
  t.after(() => fs.rmSync(current.root, { recursive: true, force: true }));
  const content = Buffer.alloc(5000);
  for (let index = 0; index < content.length; index += 1) content[index] = index % 251;
  fs.writeFileSync(path.join(current.systemDir, 'portable.cso'), buildCso(content));
  assert.equal(await current.resolver.hashGame({
    systemId: 'atari2600',
    sourceFile: 'portable.cso',
    consoleId: 41,
    contentExtensions: ['iso', 'cso'],
    contentTransform: 'psp-cso',
    maxContentBytes: 1024 * 1024,
  }), md5(content));
});
