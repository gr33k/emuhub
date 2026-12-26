'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('Xbox 360 console icon is a bundled 32x32 PNG on the shared platform route', () => {
  const image = fs.readFileSync(path.join(root, 'public/default-theme/icons/xbox360.png'));
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16), 32);
  assert.equal(image.readUInt32BE(20), 32);
  assert.match(read('src/config/platformIcons.ts'), /'xbox', 'xbox360'/);
});

test('Xbox 360 is represented across admin surfaces without inventing BIOS files', () => {
  assert.match(read('src/config/systems.ts'), /xbox360:\s*\{/);
  assert.match(read('src/pages/admin/AdminDashboard.tsx'), /isWebNativeOnlySystem\(id\)/);
  assert.match(read('src/lib/webNativeOnly.ts'), /'xbox360'/);
  assert.match(read('src/pages/admin/RomScanner.tsx'), /'xbox360'/);
  assert.match(read('src/pages/admin/ConfigManager.tsx'), /'xbox360'/);
  assert.match(read('src/pages/admin/BiosManager.tsx'), /system\.id === 'xbox360'/);
  const server = read('server/server.js');
  assert.match(server, /xbox360: 33/);
  assert.match(server, /xbox360: \[\], \/\/ Xenia does not use console firmware or BIOS files/);
  assert.match(read('docker-compose.yml'), /\.\/roms\/xbox360:\/roms\/xbox360:ro/);
});

test('archive-only Xbox 360 is reported to admin but omitted from the playable wheel', () => {
  const source = read('server/server.js');
  const start = source.indexOf('function writeMainMenuConfigFromResults');
  const end = source.indexOf('function updateMainMenuConfigForSystem', start);
  assert.ok(start >= 0 && end > start);
  const writes = [];
  const writeMenu = vm.runInNewContext(`${source.slice(start, end)}; writeMainMenuConfigFromResults`, {
    fs: { existsSync: () => false, writeFileSync: (_file, data) => writes.push(data) },
    path,
    CONFIG_DIR: '/config',
    DATA_DIR: '/data',
    isVisibleSystemId: () => true,
  });
  writeMenu([
    { systemId: 'xbox360', romCount: 0, archiveCount: 47 },
    { systemId: 'nes', romCount: 1 },
  ]);
  const menu = JSON.parse(writes[0]);
  assert.deepEqual(Object.keys(menu.items), ['nes']);
  assert.equal(menu.display_items, 1);
  assert.match(source, /const archivedOnly = \['xbox360', 'switch2'\]\.includes\(systemId\) && romCount === 0 && archiveCount > 0/);
  assert.match(source, /romCount === 0 && !archivedOnly/);
});

test('dashboard archive inventory is cached and an archive-only rescan preserves config summaries', () => {
  const source = read('server/server.js');
  const start = source.indexOf('let archiveOnlyDashboardCache');
  const end = source.indexOf('function writeMainMenuConfigFromResults', start);
  assert.ok(start >= 0 && end > start);

  let mtimeMs = 1;
  let reads = 0;
  let scanData = { results: [{ systemId: 'xbox360', romCount: 0, archiveCount: 47 }] };
  const listSystems = vm.runInNewContext(`${source.slice(start, end)}; listArchiveOnlyDashboardSystems`, {
    fs: {
      statSync: () => ({ mtimeMs, size: 226544 }),
      readFileSync: () => { reads += 1; return JSON.stringify(scanData); },
    },
    path,
    CONFIG_DIR: '/config',
  });

  assert.deepEqual(JSON.parse(JSON.stringify(listSystems())), [{ id: 'xbox360', archiveCount: 47 }]);
  assert.equal(reads, 1);
  listSystems();
  assert.equal(reads, 1);
  mtimeMs = 2;
  scanData = { results: [{ systemId: 'xbox360', romCount: 1, archiveCount: 47 }] };
  assert.deepEqual(JSON.parse(JSON.stringify(listSystems())), []);
  assert.equal(reads, 2);
  mtimeMs = 3;
  scanData = { results: [{ systemId: 'switch2', romCount: 0, archiveCount: 3 }] };
  assert.deepEqual(JSON.parse(JSON.stringify(listSystems())), [{ id: 'switch2', archiveCount: 3 }]);
  assert.equal(reads, 3);
  assert.match(source, /if \(!archivedXbox360\) invalidateConfigCache\(\);/);
  assert.match(source, /archiveOnlySystems: listArchiveOnlyDashboardSystems\(\)/);
});

test('full ROM scans use one bounded worker instead of blocking admin asset requests', () => {
  const source = read('server/server.js');
  assert.match(source, /let activeFullRomScanWorker = null/);
  assert.match(source, /if \(activeFullRomScanWorker\)/);
  assert.match(source, /fork\(__filename, \[\], \{/);
  assert.match(source, /SERVER_MODE: 'scanner-worker'/);
  assert.match(source, /--max-old-space-size=768/);
  assert.match(source, /runFullRomScan\(\(data\) => process\.send\?/);
  assert.match(source, /if \(SERVER_MODE === 'scanner-worker'\)/);
  assert.match(source, /if \(SERVER_MODE !== 'scanner-worker'\)/);
});
