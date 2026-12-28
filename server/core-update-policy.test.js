'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const coreUpdate = require('./core-update-policy');
const maintenance = require('./core-maintenance');
const server = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

function root(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'core-update-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('a dashboard selection cannot expand to unselected, disabled or invalid cores', () => {
  const ids = ['fceumm', 'other'];
  assert.deepEqual(coreUpdate.selection({ coreIds: ['fceumm', 'fceumm'], includeRuntime: false }, ids),
    { coreIds: ['fceumm'], includeRuntime: false });
  for (const body of [{}, { coreIds: ['fceumm'] }, { coreIds: ['disabled'], includeRuntime: true },
    { coreIds: ['../bad'], includeRuntime: true }, { coreIds: [], includeRuntime: 'false' }]) {
    assert.equal(coreUpdate.selection(body, ids), null);
  }
});

test('only five known stable absences are quiet and only with a playable threaded variant', () => {
  for (const id of ['dosbox_pure', 'ppsspp']) {
    const missing = [id + '-wasm.data', id + '-legacy-wasm.data'];
    if (id === 'ppsspp') missing.push(id + '-thread-legacy-wasm.data');
    const good = [id + '-thread-wasm.data'];
    assert.deepEqual(coreUpdate.unexpectedMissing('stable', id, [...missing, 'x'], good), ['x']);
    assert.deepEqual(coreUpdate.unexpectedMissing('stable', id, missing, []), missing);
    assert.deepEqual(coreUpdate.unexpectedMissing('nightly', id, missing, good), missing);
  }
});

test('every companion file, including a newly added variant or link, must match its receipt', t => {
  const dir = root(t);
  fs.mkdirSync(path.join(dir, 'reports'));
  const names = coreUpdate.artifacts('abc');
  const check = () => coreUpdate.protectedReason(dir, 'abc', new Map());
  assert.equal(check(), null);
  const put = (file, data) => fs.writeFileSync(path.join(dir, file), data);
  put(names[0], 'original');
  assert.ok(check());
  const installedSha256 = coreUpdate.receipt(dir, names);
  put('abc-manifest.json', JSON.stringify({ coreId: 'abc', installedSha256 }));
  assert.equal(check(), null);
  assert.equal(coreUpdate.protectedReason(dir, 'abc', new Map([[names[0], { sha256: installedSha256[names[0]] }]])), 'bundled build');
  for (const file of names.slice(1)) {
    put(file, 'local');
    assert.ok(check());
    fs.unlinkSync(path.join(dir, file));
  }
  put(names[0], 'modified');
  assert.ok(check());
  fs.symlinkSync('nonexistent', path.join(dir, names[1]));
  put(names[0], 'original');
  assert.ok(check());
});

test('legacy manifest accepts identical aliases but not a different threaded file', t => {
  const dir = root(t);
  const id = 'old';
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), data);
  write('old-wasm.data', 'abc');
  write('old-legacy-wasm.data', 'abc');
  write('old-manifest.json', JSON.stringify({ coreId: id, hash: '900150983cd2' }));
  assert.equal(coreUpdate.protectedReason(dir, id, new Map()), null);
  write('old-thread-wasm.data', 'changed');
  assert.ok(coreUpdate.protectedReason(dir, id, new Map()));
});

// Exercise the actual job without starting the HTTP server, timers or download services.
function loadJob(context) {
  const start = server.indexOf('async function updateCheckedRuntime(');
  const end = server.indexOf('/**', server.indexOf('function startCoreUpdateJob(', start));
  assert.ok(start > 0 && end > start);
  return vm.runInNewContext(server.slice(start, end) + '\n({startCoreUpdateJob, updateCheckedRuntime})', {
    fs, path, coreUpdate, ...maintenance, activeConfigJob: null, serverLog() {}, ...context,
  });
}

test('extra-only job rechecks the one selection, skips stale results and never enters runtime or config paths', async () => {
  for (const available of [true, false, null]) {
    const calls = [];
    const job = loadJob({
      loadExtraCoresConfig: () => ({ enabledCores: ['fceumm', 'other'] }),
      fetchExtraCoreCatalog: async () => ({}), yieldLoop: async () => {},
      getExtraCoreUpdateStatus: async id => { calls.push('check ' + id); return { updateAvailable: available }; },
      installExtraCore: async (id, opts) => {
        calls.push('install ' + id);
        assert.equal(opts.verifiedUpdate, true);
        assert.equal(opts.patchRuntime, false);
        assert.equal(opts.registerSystems, false);
      },
      hasCompleteExtraCore: () => true, formatCompactItemList: String, groupMaintenanceIssues: () => [],
      invalidateCoreStatusCache() {}, computeRuntimeRevision() {},
    }).startCoreUpdateJob('stable', { coreIds: ['fceumm'], includeRuntime: false });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(job.status, available === null ? 'error' : 'done', JSON.stringify(job.steps));
    assert.deepEqual(calls, available ? ['check fceumm', 'install fceumm'] : ['check fceumm']);
  }
});

test('failed compatibility check restores the old JS, source and metadata byte for byte', async t => {
  const dir = root(t);
  fs.mkdirSync(path.join(dir, 'src'));
  const files = ['emulator.min.js', 'src/emulator.js', 'emulatorjs-cores.json'];
  for (const f of files) fs.writeFileSync(path.join(dir, f), 'original');
  const api = loadJob({
    CONFIG_DIR: dir, EMULATORJS_DIR: dir, EMULATORJS_REQUIRED_RUNTIME_FILES: files.slice(0, 2),
    downloadEmulatorJsRuntime: async () => {
      for (const f of files) fs.writeFileSync(path.join(dir, f), 'wrong runtime');
      return {};
    },
    computeRuntimeRevision() {}, invalidateCoreStatusCache() {},
  });
  await assert.rejects(api.updateCheckedRuntime(() => {}, 'stable', {}), /SuperGrafx/);
  for (const f of files) assert.equal(fs.readFileSync(path.join(dir, f), 'utf8'), 'original');
});

test('manifest additions do not touch the runtime, enabled extras, disabled custom packages or achievement lanes', async t => {
  const dir = root(t);
  const cores = path.join(dir, 'cores');
  fs.mkdirSync(path.join(cores, 'reports'), { recursive: true });
  const local = ['fceumm', 'fbneo', 'achievement', 'unrelated'];
  const all = [...local, 'newcore'];
  const existing = ['emulator.min.js', 'cores/fbneo-manifest.json',
    ...local.flatMap(id => ['cores/' + id + '-wasm.data', 'cores/reports/' + id + '.json'])];
  for (const f of existing) fs.writeFileSync(path.join(dir, f), 'custom');
  const before = coreUpdate.receipt(dir, existing);
  const requested = [];
  const start = server.indexOf('async function downloadEmulatorJsRuntime(');
  const end = server.indexOf('// (buildbot core functions removed', start);
  const download = vm.runInNewContext(server.slice(start, end) + '\n downloadEmulatorJsRuntime', {
    ...maintenance, path, fs, crypto: require('node:crypto'), coreUpdate,
    EMULATORJS_CDN_BASE: 'https://example.invalid', EMULATORJS_DIR: dir, CONFIG_DIR: dir,
    ensureDirectory: dest => fs.mkdirSync(dest, { recursive: true }), sanitizeCoreChannel: String,
    fetch: async url => ({ ok: true, json: async () => url.endsWith('version.json') ? { version: '1' } : all }),
    normalizeCdnManifestCoreNames: names => names, writeFileAtomic: fs.writeFileSync,
    UNAVAILABLE_CORES: new Set(), isRetroAchievementsCoreId: id => id === 'achievement',
    loadExtraCoresConfig: () => ({ enabledCores: ['fceumm'] }),
    loadEmulatorJsCoreFileMetadata: () => ({}), saveEmulatorJsCoreFileMetadata() {},
    installBundledCdnCoreArchive: () => ({}), installBundledCdnCoreReport: () => ({}),
    tryDownloadToFile: async url => { requested.push(path.basename(url)); return { ok: true }; },
    tryDownloadToFileWithMetadata: async (url, dest) => {
      requested.push(path.basename(url));
      fs.writeFileSync(dest, 'variant');
      return { ok: true, size: 7 };
    },
    isValidCoreArchive: file => fs.readFileSync(file, 'utf8') === 'variant',
    yieldLoop() {}, serverLog() {}, computeRuntimeRevision() {}, runtimeRevision: 'test',
    validateEmulatorJsRuntime: () => ({ valid: true }),
  });
  const options = { skipExtraCores: true, skipDolphinBundle: true,
    runtimeCheck: { reason: 'manifest_changed', newCoreFamilies: all.filter(id => id !== 'unrelated'), availableVersion: '1' } };
  const meta = await download(() => {}, 'stable', options);
  assert.equal(meta.coreVariantsRefreshed, 4);
  assert.equal(requested.length, 5);
  assert.ok(requested.every(name => name.startsWith('newcore')));
  assert.deepEqual(coreUpdate.receipt(dir, existing), before);
  options.runtimeCheck.reason = 'version_changed';
  await assert.rejects(download(() => {}, 'stable', options), /custom or unverified/);
  assert.deepEqual(coreUpdate.receipt(dir, existing), before);
});
