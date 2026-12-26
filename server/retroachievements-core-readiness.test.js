const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');

const {
  DATA_FILENAME,
  PINNED_COMMITS,
  checkRetroAchievementsCoreReadiness,
  clearRetroAchievementsCoreReadinessCache,
} = require('./retroachievements-core-readiness');
const {
  ADDITIONAL_RA_LANES,
  HANDHELD_RA_LANES,
  NES_RA_LANES,
  N64_PARALLEL_RA_LANE,
  checkN64ParallelRetroAchievementsCoreReadiness,
  checkHandheldRetroAchievementsCoreReadiness,
  checkNesRetroAchievementsCoreReadiness,
} = require('./retroachievements-sega-core-readiness');

test('Odyssey 2 achievement hashing accepts the curated raw-cartridge iso suffix', () => {
  assert.deepEqual(
    [...ADDITIONAL_RA_LANES.odyssey2.contentExtensions],
    ['bin', 'rom', 'iso'],
  );
});

test('FDS achievement lane uses the provider console identity and isolated Mesen artifact', () => {
  assert.equal(ADDITIONAL_RA_LANES.fds.coreId, 'mesen-ra-casual');
  assert.equal(ADDITIONAL_RA_LANES.fds.consoleId, 81);
  assert.equal(ADDITIONAL_RA_LANES.fds.coreCommit, '0102910c39ad1a62bc3f784466f3f67ca9eae335');
  assert.deepEqual([...ADDITIONAL_RA_LANES.fds.metadataSystems], ['fds']);
  assert.deepEqual([...ADDITIONAL_RA_LANES.fds.contentExtensions], ['fds']);
  assert.deepEqual([...ADDITIONAL_RA_LANES.fds.standardCoreIds], ['fds', 'mesen']);
});

test('NEC achievement companions preserve provider console identity and shared-core metadata', () => {
  assert.equal(ADDITIONAL_RA_LANES.pce.coreId, 'mednafen_pce_fast-ra-casual');
  assert.equal(ADDITIONAL_RA_LANES.pce.consoleId, 8);
  assert.deepEqual([...ADDITIONAL_RA_LANES.pce.metadataSystems], ['pce', 'pcecd']);
  assert.equal(ADDITIONAL_RA_LANES.pcecd.coreId, 'mednafen_pce_fast-ra-casual');
  assert.equal(ADDITIONAL_RA_LANES.pcecd.consoleId, 76);
  assert.deepEqual([...ADDITIONAL_RA_LANES.pcecd.metadataSystems], ['pce', 'pcecd']);
  assert.equal(ADDITIONAL_RA_LANES.pcfx.coreId, 'mednafen_pcfx-ra-casual');
  assert.equal(ADDITIONAL_RA_LANES.pcfx.consoleId, 49);
  assert.deepEqual([...ADDITIONAL_RA_LANES.pcfx.metadataSystems], ['pcfx']);
});

test('Nintendo 64 achievements use a pinned isolated Mupen companion in both browser flavors', () => {
  const lane = ADDITIONAL_RA_LANES.n64;
  assert.equal(lane.coreId, 'mupen64plus_next-ra-casual');
  assert.equal(lane.coreCommit, '4a3925d2861f17719586dffb178c1dd5339d3a68');
  assert.equal(lane.consoleId, 2);
  assert.equal(lane.initialHeap, 536870912);
  assert.deepEqual([...lane.metadataSystems], ['n64']);
  assert.deepEqual([...lane.standardCoreIds], ['n64', 'mupen64plus_next']);
  assert.deepEqual([...lane.artifactFlavors], ['wasm', 'thread-wasm']);
  assert.equal(lane.eventTransport, 'broker-poll');
  assert.equal(lane.threadMode, 'preserve');
  assert.equal(lane.requiresAsyncify, true);
  assert.equal(lane.canaryRevision, 5);
});

test('broken Beetle Saturn artifact is not advertised as an additional achievement lane', () => {
  assert.equal(ADDITIONAL_RA_LANES.segaSaturn, undefined);
});

test('ParaLLEl companion is a separate nonthreaded N64 lane with a validated bundled archive', () => {
  const lane = N64_PARALLEL_RA_LANE;
  assert.equal(lane.coreId, 'parallel_n64-ra-casual');
  assert.equal(lane.consoleId, 2);
  assert.deepEqual([...lane.standardCoreIds], ['parallel_n64']);
  assert.deepEqual([...lane.artifactFlavors], ['wasm']);
  assert.equal(lane.threadMode, 'disabled');
  assert.equal(ADDITIONAL_RA_LANES.n64.coreId, 'mupen64plus_next-ra-casual');
  const coresDir = path.join(__dirname, 'bundled-core-archives', lane.coreId);
  const readiness = checkN64ParallelRetroAchievementsCoreReadiness({ coresDir, systemId: 'n64', force: true });
  assert.equal(readiness.ready, true, JSON.stringify(readiness));
  const archive = fs.readFileSync(path.join(coresDir, `${lane.coreId}-wasm.data`));
  assert.equal(crypto.createHash('sha256').update(archive).digest('hex'),
    '8f4cce7683200a8cc1cecbe00acabe655608c1321f9f5c8b436f20a3637ff565');
});

test('PlayStation achievement companion is updater-isolated and validates both browser flavors', () => {
  const lane = ADDITIONAL_RA_LANES.psx;
  assert.equal(lane.coreId, 'beetle-psx-ra-casual');
  assert.equal(lane.consoleId, 12);
  assert.equal(lane.initialHeap, 536870912);
  assert.deepEqual([...lane.metadataSystems], ['psx']);
  assert.deepEqual([...lane.standardCoreIds], ['psx', 'pcsx_rearmed', 'mednafen_psx_hw']);
  assert.equal(lane.eventTransport, 'broker-poll');
  assert.equal(lane.threadMode, 'preserve');
  assert.deepEqual([...lane.artifactFlavors], ['wasm', 'thread-wasm']);
  assert.equal(lane.contentTransform, 'optical-chd');
});

test('PlayStation companion builder pins the software renderer and emits a threaded peer', () => {
  const builder = fs.readFileSync(
    path.join(__dirname, '..', 'scripts', 'build-additional-ra-casual-cores.sh'),
    'utf8',
  );
  const writer = fs.readFileSync(
    path.join(__dirname, '..', 'scripts', 'write-ra-casual-core-metadata.mjs'),
    'utf8',
  );
  assert.match(builder, /mednafen_psx\)\s+REPO=https:\/\/github\.com\/EmulatorJS\/beetle-psx-libretro\.git/);
  assert.match(builder, /COMMIT=779b8942761ae6a1d5857e480325ddaf80ed06d7/);
  assert.match(builder, /SET_HAVE_HW = 0 # EmuHub isolated RA lane uses the stable software renderer\./);
  assert.match(builder, /EMULATORJS_THREADS=1/);
  assert.match(writer, /const threaded = process\.env\.EMUHUB_THREADS === '1'/);
  assert.match(writer, /threaded \? 'thread-wasm' : 'wasm'/);
});

test('Nintendo 64 companion builder keeps stock play separate and emits a threaded peer', () => {
  const builder = fs.readFileSync(
    path.join(__dirname, '..', 'scripts', 'build-additional-ra-casual-cores.sh'),
    'utf8',
  );
  const writer = fs.readFileSync(
    path.join(__dirname, '..', 'scripts', 'write-ra-casual-core-metadata.mjs'),
    'utf8',
  );
  assert.match(builder, /mupen64plus_next\)\s+REPO=https:\/\/github\.com\/EmulatorJS\/mupen64plus-libretro-nx\.git/);
  assert.match(builder, /COMMIT=4a3925d2861f17719586dffb178c1dd5339d3a68/);
  assert.match(builder, /SYSTEMS=n64/);
  assert.match(builder, /BUILD_THREADS=1/);
  assert.match(builder, /RETROARCH_ASYNC=1/);
  assert.match(builder, /CANARY_REVISION=5/);
  assert.match(builder, /ASYNC=\$RETROARCH_ASYNC/);
  assert.match(builder, /EMUHUB_ASYNCIFY="\$RETROARCH_ASYNC"/);
  assert.match(writer, /const asyncify = process\.env\.EMUHUB_ASYNCIFY === '1'/);
  assert.match(writer, /ASYNCIFY: asyncify \? 1 : 0/);
  assert.match(builder, /sha256sum "\$\{core_id\}-thread-wasm\.data" >> SHA256SUMS/);
  assert.match(builder, /sha256sum -c SHA256SUMS/);
});

test('Nintendo 64 companion archives ship with the server and seed readiness once', () => {
  const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  const bundledDir = path.join(__dirname, 'bundled-core-archives', 'mupen64plus_next-ra-casual');
  const expected = new Map([
    ['mupen64plus_next-ra-casual-wasm.data', 'b36e42506d023c18a44986b97ce26c7d0c553f1dd6111ba34bae07d4c1ec6e4a'],
    ['mupen64plus_next-ra-casual-thread-wasm.data', 'c1ad945ccbc687b7c041eb2a9c0510452dbba841f476ef607026668911387ec8'],
  ]);
  for (const [filename, sha256] of expected) {
    const archive = fs.readFileSync(path.join(bundledDir, filename));
    const header = archive.subarray(0, 6);
    const sevenZip = Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]);
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
    assert.ok(header.equals(sevenZip) || header.subarray(0, zip.length).equals(zip));
    assert.equal(crypto.createHash('sha256').update(archive).digest('hex'), sha256);
    assert.match(serverSource, new RegExp(`${filename.replaceAll('.', '\\.')}'[\\s\\S]{0,260}${sha256}`));
  }
  assert.match(serverSource, /const BUNDLED_RETROACHIEVEMENTS_SYSTEMS = new Set\(\['n64'\]\)/);
  assert.match(serverSource, /seededBundledRetroAchievementsSystems\.has\(systemId\)/);
  assert.match(serverSource, /ensureBundledRetroAchievementsCoreArtifacts\(systemId\);/);
});

test('Saturn browser builder keeps its split 68K compile while repairing C inline linkage', () => {
  const builder = fs.readFileSync(
    path.join(__dirname, '..', 'scripts', 'build-additional-ra-casual-cores.sh'),
    'utf8',
  );
  assert.match(builder, /NEED_THREADING = 0 # EmuHub isolated browser lane is non-threaded\./);
  assert.match(builder, /SYSTEM_ZLIB = 0 # EmuHub: use the bundled zlib in emsdk\./);
  assert.match(builder, /beetle-saturn-libretro-common-path-abi\.patch/);
  assert.match(builder, /emulatorjs-retroarch-stable-save-state-info\.patch/);
  assert.match(builder, /git -C "\$RETROARCH_SRC" apply --check "\$RETROARCH_STATE_INFO_PATCH"/);
  assert.match(builder, /WebAssembly function\s+# signature trap/);
  assert.match(builder, /re\.subn\(r"\(\?m\)\^INLINE ", "static INLINE ", text\)/);
  assert.match(builder, /start = text\.find\("void RecalcInt\(M68K\* z\);"\)/);
  assert.match(builder, /text\[:start\] \+ exception \+ text\[end:\]/);
  assert.doesNotMatch(builder, /M68K_SPLIT_SWITCH = 0/);
});

test('FDS achievement builder pins the provider-recommended Mesen core', () => {
  const builder = fs.readFileSync(
    path.join(__dirname, '..', 'scripts', 'build-additional-ra-casual-cores.sh'),
    'utf8',
  );
  assert.match(builder, /mesen\)\s+REPO=https:\/\/github\.com\/libretro\/Mesen\.git/);
  assert.match(builder, /COMMIT=0102910c39ad1a62bc3f784466f3f67ca9eae335/);
  assert.match(builder, /SYSTEMS=fds/);
  assert.match(builder, /EXTENSIONS='fds,zip,7z'/);
  assert.match(builder, /BUILD_PATH='Libretro'/);
  assert.match(builder, /patch_mesen_frontend_archive_conflict\(\)/);
  assert.match(builder, /Mesen's bundled 7-Zip copy/);
  assert.match(builder, /if \[\[ "\$base_core" == mesen \]\]; then\s+patch_mesen_frontend_archive_conflict "\$core_src"/);
});

const CORE_ID = 'snes9x-ra-casual';
const JS_FILENAME = `${CORE_ID}_libretro.js`;
const WASM_FILENAME = `${CORE_ID}_libretro.wasm`;

let crcTable;
function crc32(buffer) {
  crcTable ||= Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
    return value >>> 0;
  });
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function createStoreZip(entries) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const filename = Buffer.from(name);
    const checksum = crc32(data);
    const local = Buffer.alloc(30 + filename.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(filename.length, 26);
    filename.copy(local, 30);
    localChunks.push(local, data);

    const central = Buffer.alloc(46 + filename.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(filename.length, 28);
    central.writeUInt32LE(offset, 42);
    filename.copy(central, 46);
    centralChunks.push(central);
    offset += local.length + data.length;
  }
  const centralDirectory = Buffer.concat(centralChunks);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localChunks, centralDirectory, end]);
}

function buildFixtureArchive(overrides = {}) {
  const js = overrides.js || Buffer.from(`var EJS_Runtime = function(){};/* emuhub:ra-event */${'x'.repeat(12_000)}`);
  const wasm = overrides.wasm || Buffer.concat([Buffer.from([0x00, 0x61, 0x73, 0x6d]), Buffer.alloc(128, 1)]);
  const core = {
    name: CORE_ID,
    systems: ['snes'],
    threaded: false,
    achievements: {
      provider: 'retroachievements',
      runtime: 'rcheevos-rc-client',
      mode: 'softcore',
      hardcore: false,
      unofficial: false,
    },
    ...overrides.core,
  };
  const build = {
    minimumEJSVersion: '4.2.2',
    version: '1.22.2-emuhub-snes9x-ra-casual-canary.1',
    coreId: CORE_ID,
    builtAt: '2026-07-13T00:00:00.000Z',
    toolchain: 'emscripten/emsdk:4.0.15',
    flags: {
      HAVE_CHEEVOS: 1,
      HAVE_NETWORKING: 1,
      HAVE_THREADS: 0,
      HAVE_OPENGLES3: 1,
      INITIAL_HEAP: 134217728,
      ...overrides.flags,
    },
    sources: Object.fromEntries(Object.entries(PINNED_COMMITS).map(([name, commit]) => [name, { commit }])),
    artifacts: {
      [JS_FILENAME]: { bytes: js.length, sha256: crypto.createHash('sha256').update(js).digest('hex') },
      [WASM_FILENAME]: { bytes: wasm.length, sha256: crypto.createHash('sha256').update(wasm).digest('hex') },
    },
    ...overrides.build,
  };
  const entries = [
    { name: JS_FILENAME, data: js },
    { name: WASM_FILENAME, data: wasm },
    { name: 'core.json', data: Buffer.from(JSON.stringify(core)) },
    { name: 'build.json', data: Buffer.from(JSON.stringify(build)) },
    { name: 'license.txt', data: Buffer.from('test license') },
    ...(overrides.extraEntries || []),
  ];
  return createStoreZip(entries);
}

function fixture(t, archive = buildFixtureArchive()) {
  const coresDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-core-'));
  const filePath = path.join(coresDir, DATA_FILENAME);
  fs.writeFileSync(filePath, archive, { mode: 0o600 });
  t.after(() => {
    clearRetroAchievementsCoreReadinessCache(filePath);
    fs.rmSync(coresDir, { recursive: true, force: true });
  });
  return { coresDir, filePath };
}

test('accepts the exact pinned casual canary and caches by file identity', (t) => {
  const { coresDir } = fixture(t);
  const first = checkRetroAchievementsCoreReadiness({ coresDir });
  assert.equal(first.ready, true);
  assert.equal(first.code, 'RA_CORE_READY');
  assert.equal(first.cached, false);
  assert.equal(first.buildVersion, '1.22.2-emuhub-snes9x-ra-casual-canary.1');

  const second = checkRetroAchievementsCoreReadiness({ coresDir });
  assert.equal(second.ready, true);
  assert.equal(second.cached, true);
});

test('accepts the archive emitted by the canary metadata writer', (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-writer-'));
  const outDir = path.join(workDir, 'out');
  const snes9xSource = path.join(workDir, 'snes9x');
  const retroArchSource = path.join(workDir, 'retroarch');
  const rcheevosSource = path.join(workDir, 'rcheevos');
  for (const directory of [outDir, snes9xSource, retroArchSource, rcheevosSource]) {
    fs.mkdirSync(directory, { recursive: true });
  }
  const js = Buffer.from(`var EJS_Runtime = function(){};/* emuhub:ra-event */${'x'.repeat(12_000)}`);
  const wasm = Buffer.concat([Buffer.from([0x00, 0x61, 0x73, 0x6d]), Buffer.alloc(128, 1)]);
  fs.writeFileSync(path.join(outDir, JS_FILENAME), js);
  fs.writeFileSync(path.join(outDir, WASM_FILENAME), wasm);
  fs.writeFileSync(path.join(snes9xSource, 'LICENSE'), 'snes9x test license');
  fs.writeFileSync(path.join(retroArchSource, 'COPYING'), 'retroarch test license');
  fs.writeFileSync(path.join(rcheevosSource, 'LICENSE'), 'rcheevos test license');
  t.after(() => {
    clearRetroAchievementsCoreReadinessCache(path.join(outDir, DATA_FILENAME));
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const writer = spawnSync(process.execPath, [
    path.join(__dirname, '..', 'scripts', 'write-snes9x-ra-casual-core-metadata.mjs'),
    outDir,
    PINNED_COMMITS.snes9x,
    PINNED_COMMITS.retroarch,
    PINNED_COMMITS.rcheevos,
    snes9xSource,
    retroArchSource,
    rcheevosSource,
  ], { encoding: 'utf8' });
  assert.equal(writer.status, 0, writer.stderr);
  const emittedCore = JSON.parse(fs.readFileSync(path.join(outDir, 'core.json'), 'utf8'));
  assert.deepEqual(emittedCore.options, { supportsMouse: false });
  assert.equal(emittedCore.save, 'srm');
  assert.equal(emittedCore.license, 'license.txt');
  const result = checkRetroAchievementsCoreReadiness({ coresDir: outDir });
  assert.equal(result.ready, true, result.reason);
});

test('fails closed for missing, misplaced, or symlinked artifacts', (t) => {
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-empty-'));
  t.after(() => fs.rmSync(emptyDir, { recursive: true, force: true }));
  assert.equal(checkRetroAchievementsCoreReadiness({ coresDir: emptyDir }).code, 'RA_CORE_MISSING');
  assert.equal(checkRetroAchievementsCoreReadiness({ filePath: path.join(emptyDir, 'snes-wasm.data') }).code, 'RA_CORE_PATH');

  const { filePath } = fixture(t);
  const linkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-link-'));
  const linkPath = path.join(linkDir, DATA_FILENAME);
  fs.symlinkSync(filePath, linkPath);
  t.after(() => fs.rmSync(linkDir, { recursive: true, force: true }));
  assert.equal(checkRetroAchievementsCoreReadiness({ filePath: linkPath }).code, 'RA_CORE_FILE_TYPE');
});

test('rejects unsafe runtime flags and unrecognized archive members', (t) => {
  const threaded = fixture(t, buildFixtureArchive({ flags: { HAVE_THREADS: 1 } }));
  assert.equal(checkRetroAchievementsCoreReadiness({ coresDir: threaded.coresDir }).code, 'RA_CORE_METADATA_BUILD');

  const extraMember = fixture(t, buildFixtureArchive({
    extraEntries: [{ name: '../escape', data: Buffer.from('no') }],
  }));
  assert.equal(checkRetroAchievementsCoreReadiness({ coresDir: extraMember.coresDir }).code, 'RA_CORE_ZIP_MEMBER');
});

test('rejects a corrupted member instead of trusting metadata alone', (t) => {
  const archive = buildFixtureArchive();
  archive[80] ^= 0xff;
  const { coresDir } = fixture(t, archive);
  const result = checkRetroAchievementsCoreReadiness({ coresDir });
  assert.equal(result.ready, false);
  assert.match(result.code, /^RA_CORE_/);
});

test('publishes isolated Gambatte and mGBA handheld lane identities', (t) => {
  assert.deepEqual(Object.keys(HANDHELD_RA_LANES), ['gb', 'gbc', 'gba']);
  assert.equal(HANDHELD_RA_LANES.gb.coreId, 'gambatte-ra-casual');
  assert.equal(HANDHELD_RA_LANES.gbc.coreId, 'gambatte-ra-casual');
  assert.equal(HANDHELD_RA_LANES.gba.coreId, 'mgba-ra-casual');
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-handheld-empty-'));
  t.after(() => fs.rmSync(emptyDir, { recursive: true, force: true }));
  const missing = checkHandheldRetroAchievementsCoreReadiness({
    coresDir: emptyDir,
    systemId: 'gb',
    force: true,
  });
  assert.equal(missing.ready, false);
  assert.equal(missing.code, 'RA_CORE_MISSING');
});

test('publishes an isolated FCEUmm NES cartridge lane identity', (t) => {
  assert.deepEqual(Object.keys(NES_RA_LANES), ['nes']);
  assert.equal(NES_RA_LANES.nes.coreId, 'fceumm-ra-casual');
  assert.deepEqual(NES_RA_LANES.nes.metadataSystems, ['nes']);
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-nes-empty-'));
  t.after(() => fs.rmSync(emptyDir, { recursive: true, force: true }));
  const missing = checkNesRetroAchievementsCoreReadiness({
    coresDir: emptyDir,
    systemId: 'nes',
    force: true,
  });
  assert.equal(missing.ready, false);
  assert.equal(missing.code, 'RA_CORE_MISSING');
});
