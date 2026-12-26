'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

test('admin editors use the available viewport without fixed desktop caps', () => {
  const themes = read('src/pages/admin/ThemeManager.tsx');
  const layout = read('src/components/LayoutEditor.tsx');
  const community = read('src/components/HyperspinBrowser.tsx');
  const configs = read('src/pages/admin/ConfigManager.tsx');
  const bios = read('src/pages/admin/BiosManager.tsx');
  const scraper = read('src/pages/admin/MediaScraper.tsx');

  assert.match(themes, /w-full min-w-0 space-y-4/);
  assert.match(layout, /lg:h-\[calc\(100dvh-10rem\)\]/);
  assert.match(community, /auto-rows-min content-start/);
  assert.match(configs, /md:h-\[calc\(100dvh-10rem\)\]/);
  assert.doesNotMatch(configs, /md:max-h-\[760px\]/);
  assert.match(bios, /lg:h-\[calc\(100dvh-15rem\)\]/);
  assert.doesNotMatch(bios, /lg:max-h-\[42rem\]/);
  assert.match(scraper, /min-h-\[21rem\] flex-1/);
  assert.doesNotMatch(scraper, /xl:h-\[21rem\]/);
});

test('Library and ROM Scanner preserve dense rows in full-width workspaces', () => {
  const library = read('src/pages/admin/LibraryManager.tsx');
  const scanner = read('src/pages/admin/RomScanner.tsx');
  const scannerStyles = read('src/pages/admin/RomScanner.css');

  assert.match(library, /min-h-\[calc\(100dvh-7rem\)\] w-full min-w-0/);
  assert.match(library, /lg:h-\[calc\(100dvh-7rem\)\].*lg:overflow-hidden/);
  assert.match(library, /min-h-0 flex-1 overflow-y-auto/);
  assert.match(library, /const LIBRARY_PAGE_SIZE = 200/);
  assert.match(library, /filteredGames\.slice\(start, start \+ LIBRARY_PAGE_SIZE\)/);
  assert.match(library, /visibleGames\.map\(\(game\) =>/);
  assert.doesNotMatch(library, /space-y-8 max-w-6xl/);
  assert.match(scanner, /rom-scanner-systems/);
  assert.match(scannerStyles, /grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 12\.5rem\), 1fr\)\)/);
  assert.match(scanner, /px-4 py-1/);
  assert.doesNotMatch(scanner, /space-y-8 max-w-4xl/);
});

test('Dashboard media summary reports coverage rather than touched systems', () => {
  const dashboard = read('src/pages/admin/AdminDashboard.tsx');

  assert.match(dashboard, /const totalMediaAssets = totalGames \* 4/);
  assert.match(dashboard, /presentMediaAssets\.toLocaleString\(\).*missingMediaAssets\.toLocaleString\(\)/s);
  assert.match(dashboard, /secondaryLabel \? 'whitespace-nowrap' : 'truncate'/);
  assert.doesNotMatch(dashboard, /Systems with media/);
});
