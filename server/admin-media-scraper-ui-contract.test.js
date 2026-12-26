'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.resolve(__dirname, '..');
const scraperSource = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/MediaScraper.tsx'), 'utf8');
const serverSource = fs.readFileSync(path.join(repoRoot, 'server/server.js'), 'utf8');

test('Media Scraper keeps scan setup compact and action-oriented', () => {
  assert.match(scraperSource, /max-w-none/);
  assert.match(scraperSource, /Scan setup/);
  assert.match(scraperSource, /activeScope\.label/);
  assert.match(scraperSource, /activeScope\.description/);
  assert.match(scraperSource, /artTypes\.length}\/5 media types selected/);
  assert.match(scraperSource, /Standard Wheel \(default\)/);
  assert.match(scraperSource, /4:3 optional/);
  assert.match(scraperSource, /Start Scan/);
  assert.match(scraperSource, /Resume Saved Scan/);
  assert.match(scraperSource, />\s*Stop\s*</);
  assert.doesNotMatch(scraperSource, /max-w-5xl/);
  assert.doesNotMatch(scraperSource, /size="lg"/);
});

test('Media Scraper preserves the progress matrix and live log as one monitor', () => {
  assert.match(scraperSource, /Progress matrix/);
  assert.match(scraperSource, /Live log/);
  assert.match(scraperSource, /xl:grid-cols-\[minmax\(0,1\.45fr\)_minmax\(20rem,0\.85fr\)\]/);
  assert.match(scraperSource, /ref={resultsContainerRef}/);
  assert.match(scraperSource, /ref={logContainerRef}/);
  assert.match(scraperSource, /onScroll={handleResultsScroll}/);
  assert.match(scraperSource, /onScroll={handleLogScroll}/);
  assert.match(scraperSource, /gameResults\.map/);
  assert.match(scraperSource, /jobLogs\.map/);
  assert.match(scraperSource, /Results appear here when a scan starts/);
  assert.match(scraperSource, /No scan activity yet/);
});

test('Media Scraper distinguishes missing provider art from pending work', () => {
  assert.match(scraperSource, /'not_found' \| 'pending'/);
  assert.match(scraperSource, /s === 'not_found'/);
  assert.match(scraperSource, /No matching media found/);
  assert.match(scraperSource, /s === 'fail'/);
  assert.match(scraperSource, /Media download failed/);
  assert.match(scraperSource, /In progress/);
  assert.match(serverSource, /s === 'fail' \|\| s === 'not_found'/);
  assert.match(serverSource, /if \(!mediaUrl && !alreadySaved\) \{\s*gameResult\[type\] = 'not_found'/);
});

test('Media Scraper retains start, resume, cancel, and reconnect behavior', () => {
  assert.match(scraperSource, /systemId: selectedSystem === 'all' \? null : selectedSystem/);
  assert.match(scraperSource, /\/api\/admin\/scrape-media`/);
  assert.match(scraperSource, /\/api\/admin\/scrape-media-resume/);
  assert.match(scraperSource, /\/cancel`/);
  assert.match(scraperSource, /\/api\/admin\/scrape-media-active/);
  assert.match(scraperSource, /window\.setInterval/);
  assert.match(scraperSource, /s\.releaseStatus === 'beta'/);
});
