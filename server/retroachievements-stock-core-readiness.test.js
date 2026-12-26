const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  STOCK_RA_LANES,
  checkStockRetroAchievementsCoreReadiness,
  getStockRetroAchievementsCoreCapabilityRefreshStatus,
  probeStockRetroAchievementsCore,
  scheduleStockRetroAchievementsCoreCapabilityRefresh,
} = require('./retroachievements-stock-core-readiness');

function hasSevenZip() {
  return childProcess.spawnSync('7z', ['i'], { stdio: 'ignore' }).status === 0;
}

function makeArtifact(root, { coreId, flavor = 'wasm', marker = true }) {
  const staging = path.join(root, `staging-${coreId}-${flavor}`);
  const coresDir = path.join(root, 'cores');
  fs.mkdirSync(staging, { recursive: true });
  fs.mkdirSync(path.join(coresDir, 'reports'), { recursive: true });
  fs.writeFileSync(path.join(staging, 'core.json'), JSON.stringify({
    name: coreId,
    extensions: ['zip'],
  }));
  fs.writeFileSync(path.join(staging, `${coreId}_libretro.js`), 'var EJS_Runtime = {};');
  fs.writeFileSync(
    path.join(staging, `${coreId}_libretro.wasm`),
    Buffer.concat([
      Buffer.from([0x00, 0x61, 0x73, 0x6d]),
      Buffer.from(marker ? 'cheevos_enable' : 'ordinary-core'),
    ]),
  );
  fs.writeFileSync(path.join(staging, 'build.json'), '{"minimumEJSVersion":"4.2.2"}');
  fs.writeFileSync(path.join(staging, 'license.txt'), crypto.randomBytes(4096));
  const artifact = path.join(coresDir, `${coreId}-${flavor}.data`);
  childProcess.execFileSync('7z', ['a', '-t7z', '-mx=1', artifact, '.'], {
    cwd: staging,
    stdio: 'ignore',
  });
  return { artifact, coresDir };
}

test('stock achievement lanes preserve normal update-channel core IDs and thread policies', () => {
  assert.equal(STOCK_RA_LANES.arduboy.coreId, 'ardens');
  assert.deepEqual(STOCK_RA_LANES.arduboy.artifactFlavors, ['wasm']);
  assert.equal(STOCK_RA_LANES.arcade.coreId, 'fbneo');
  assert.equal(STOCK_RA_LANES.neogeoaes.coreId, 'fbneo');
  assert.equal(STOCK_RA_LANES.neogeoaes.consoleId, 27);
  assert.equal(STOCK_RA_LANES.neogeoaes.contentTransform, 'arcade-filename');
  assert.equal(STOCK_RA_LANES.n64, undefined);
  assert.equal(STOCK_RA_LANES.nds.coreId, 'melonds');
  assert.equal(STOCK_RA_LANES.psx, undefined);
  assert.equal(STOCK_RA_LANES.segaSaturn.coreId, 'yabause');
  assert.deepEqual(STOCK_RA_LANES.segaSaturn.artifactFlavors, ['wasm', 'thread-wasm']);
  assert.equal(STOCK_RA_LANES.segaSaturn.archiveMemberStrategy, 'disc-set');
  assert.equal(STOCK_RA_LANES.segaSaturn.threadMode, 'preserve');
  assert.equal(STOCK_RA_LANES.psp.coreId, 'ppsspp');
  assert.equal(STOCK_RA_LANES.psp.threadMode, 'required');
  assert.deepEqual(STOCK_RA_LANES.psp.artifactFlavors, ['thread-wasm']);
  assert.equal(STOCK_RA_LANES.dreamcast.coreId, 'flycast');
  assert.equal(STOCK_RA_LANES.dreamcast.contentTransform, 'dreamcast-chd');
  assert.equal(STOCK_RA_LANES.arcade.eventTransport, 'broker-poll');
});

test('a stock core is ready only after its current artifact passes the capability probe', {
  skip: !hasSevenZip(),
}, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-stock-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const first = makeArtifact(root, { coreId: 'ppsspp', flavor: 'thread-wasm' });
  assert.equal(checkStockRetroAchievementsCoreReadiness({
    coresDir: first.coresDir,
    systemId: 'psp',
  }).ready, false);

  const capabilities = await probeStockRetroAchievementsCore({
    coresDir: first.coresDir,
    systemId: 'psp',
  });
  assert.equal(capabilities.length, 1);
  assert.equal(capabilities[0].rcheevos, true);
  assert.equal(checkStockRetroAchievementsCoreReadiness({
    coresDir: first.coresDir,
    systemId: 'psp',
  }).ready, true);

  fs.appendFileSync(first.artifact, 'changed');
  const stale = checkStockRetroAchievementsCoreReadiness({
    coresDir: first.coresDir,
    systemId: 'psp',
  });
  assert.equal(stale.ready, false);
  assert.equal(stale.code, 'RA_STOCK_CORE_UNPROBED');
});

test('the capability probe rejects a core archive without rcheevos support', {
  skip: !hasSevenZip(),
}, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-stock-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const fixture = makeArtifact(root, {
    coreId: 'ppsspp',
    flavor: 'thread-wasm',
    marker: false,
  });
  await assert.rejects(
    probeStockRetroAchievementsCore({
      coresDir: fixture.coresDir,
      systemId: 'psp',
    }),
    /does not expose the RetroAchievements runtime/,
  );
});

test('background capability refreshes deduplicate and publish bounded status', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-stock-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const first = scheduleStockRetroAchievementsCoreCapabilityRefresh({ coresDir: root });
  const second = scheduleStockRetroAchievementsCoreCapabilityRefresh({ coresDir: root });
  assert.strictEqual(second, first);
  const results = await first;
  assert.deepEqual(Object.keys(results), Object.keys(STOCK_RA_LANES));
  assert.equal(Object.values(results).every((result) => result.ready === false), true);
  const status = getStockRetroAchievementsCoreCapabilityRefreshStatus();
  assert.equal(status.active, false);
  assert.match(status.last.completedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(status.last.results, results);
});
