'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'emulator-player.html'), 'utf8');

test('the Red Alert URL has a verified, separately bundled archive on clean installs', () => {
  const server = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  const table = server.match(/const BUNDLED_CDN_CORE_ARCHIVES = (new Map\(\[[\s\S]*?\]\));/);
  assert.ok(table);
  const archives = vm.runInNewContext(table[1], { path });
  const filename = source.match(/\/emulatorjs\/cores\/(dosbox_pure-red-alert-[a-f0-9]+-thread-legacy-wasm\.data)/)[1];
  const { relativePath, sha256 } = archives.get(filename);
  assert.equal(filename, 'dosbox_pure-red-alert-' + sha256.slice(0, 16) + '-thread-legacy-wasm.data');
  assert.equal(relativePath, path.join('dosbox_pure', filename));
  const bytes = fs.readFileSync(path.join(__dirname, 'bundled-core-archives', relativePath));
  assert.equal(require('node:crypto').createHash('sha256').update(bytes).digest('hex'), sha256);
  assert.notEqual(archives.get('dosbox_pure-thread-legacy-wasm.data')?.sha256, sha256);
});

const start = source.indexOf('function readDosActiveDiscStatus()');
const end = source.indexOf('function syncDosActiveDiscStatus(', start);
assert(start >= 0 && end > start);
const readStatus = new vm.Script(source.slice(start, end) + '\nreadDosActiveDiscStatus()');
const allied = 'cd/Red Alert CD1.iso';
const soviet = 'cd/Red Alert CD2.iso';
const aftermath = 'cd/Red Alert Aftermath CD4.cue';
const manifestUrl = '/api/dos-external-manifest/Command%20and%20Conquer%20-%20Red%20Alert%20(1997)?source=original';

function run({ selected = allied, mounted = true, style = 'selected_family_only',
  mode = 'restart_required', lane = 'web', manifest = manifestUrl, currentDisk = 0 } = {}) {
  const state = {
    bootMediaOptions: [aftermath, allied, soviet, 'cd/Red Alert Counterstrike CD3.cue'],
    selectedBootMedia: selected,
    manifestUrl: manifest,
    switchMode: mode,
  };
  const result = readStatus.runInNewContext({
    clientCoreLane: lane,
    URL,
    window: {
      location: { origin: 'http://localhost' },
      EJS_emulator: { gameManager: { FS: {}, getCurrentDisk: () => currentDisk } },
    },
    getDosDiscSwapState: () => state,
    getDosOpticalStartupStyle: () => style,
    resolveDosBootMediaIndex: (options, value) => options.indexOf(value),
    doesFsPathExist: (_fs, file) => mounted && file === '/comconra/' + selected,
    calibrateDosDiskNumbering: () => 'zero-based',
  });
  return JSON.parse(JSON.stringify(result));
}

test('Red Alert keeps Allied CD1 when the singleton mounted disk reports index zero', () => {
  assert.deepEqual(run(), { bootMedia: allied, diskIndex: 1, currentDisk: null, numbering: '', redAlertMounted: true });
});
test('only the current frame, launch and disc can clear Red Alert restart progress', () => {
  const host = fs.readFileSync(path.join(__dirname, '..', 'src/pages/EmulatorPlayer.tsx'), 'utf8');
  const active = host.indexOf('if (status === "active")', host.indexOf('data.type === "dos-disc-swap-status"'));
  const success = host.indexOf('if (status === "success")', active);
  assert(active > 0 && success > active);
  const body = host.slice(active, success).replace(' as unknown as HTMLIFrameElement | null', '');
  const report = new vm.Script('(function(){' + body + '})()');
  const origin = 'https://example.test';
  const frame = { contentWindow: {}, src: '/player?launchId=new&dosBootMedia=' + encodeURIComponent(soviet) };
  function receive(overrides, event = {}) {
    const calls = [];
    report.runInNewContext({
      status: 'active', systemId: 'dos', URL, window: { location: { origin } },
      containerRef: { current: frame }, event: { origin, source: frame.contentWindow, ...event },
      data: { launchId: 'new', bootMedia: soviet, redAlertMounted: true, ...overrides },
      normalizeDosBootMediaValue: value => value,
      setDosSwapBusy: value => calls.push(value), setDosSwapError: value => calls.push(value),
      setDosRuntimeDisc: value => calls.push(value),
    });
    return calls;
  }
  assert.deepEqual(receive(), [false, null, soviet]);
  assert.deepEqual(receive({ launchId: 'old' }), []);
  assert.deepEqual(receive({ bootMedia: allied }), []);
  assert.deepEqual(receive({}, { source: {} }), []);
  assert.deepEqual(receive({}, { origin: 'https://other.test' }), []);
  assert.deepEqual(receive({ redAlertMounted: false }), [soviet]);
});
test('selecting Soviet CD2 keeps its label regardless of the singleton core index', () => {
  assert.equal(run({ selected: soviet, currentDisk: 1 }).bootMedia, soviet);
});
test('missing or unmounted original image is not reported active', () => {
  assert.equal(run({ mounted: false }), null);
  assert.equal(run({ selected: 'missing.iso' }), null);
});
test('all-disc live swap still follows the core disk index', () => {
  assert.equal(run({ style: 'startup_mount_set', mode: 'live_swap', currentDisk: 2 }).bootMedia, soviet);
});
test('other DOS titles, custom sources and native clients keep their existing path', () => {
  assert.equal(run({ manifest: '/api/dos-external-manifest/Other?source=original' }).bootMedia, aftermath);
  assert.equal(run({ manifest: manifestUrl.replace('original', 'normalized') }).bootMedia, aftermath);
  assert.equal(run({ lane: 'desktop-windows' }).bootMedia, aftermath);
});
