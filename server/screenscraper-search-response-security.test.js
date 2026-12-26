'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const start = source.indexOf("mgmt.post('/api/admin/search-game'");
const end = source.indexOf("mgmt.post('/api/admin/scrape-game-by-id'", start);
const route = source.slice(start, end);

test('manual search never returns credential-bearing ScreenScraper media URLs', () => {
  assert.ok(start >= 0 && end > start);
  assert.match(route, /thumbnail: screenScraperPreviews\.add\(thumb\?\.url\)/);
  assert.doesNotMatch(route, /thumbnail:\s*\w+\??\.url/);
  assert.equal(route.match(/\bthumbnail:/g)?.length, 1);
});

test('manual 3DS and Wii U searches include the bounded title fallback', () => {
  assert.match(route, /systemId === '3ds'\s*\? build3dsScreenScraperSearchVariants\(query\)\s*: buildScreenScraperSearchVariants\(query, systemId === 'wiiu'\)/);
  assert.match(route, /if \(collectedGames\.length >= 40\) break;/);
});
