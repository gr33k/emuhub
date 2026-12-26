const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'server', 'server.js'), 'utf8');

test('uses the authenticated ScreenScraper account thread allowance', () => {
  assert.match(serverSource, /async function getScreenScraperAccountLimits/);
  assert.match(serverSource, /ssApiRequest\('ssuserInfos\.php'/);
  assert.match(serverSource, /userInfo\.maxthreads/);
  assert.match(serverSource, /Math\.max\(1, Math\.min\(allowedWorkers, requested\)\)/);
  assert.match(serverSource, /userInfo\.maxrequestspermin \|\| userInfo\.maxrequestsperdmin/);
});

test('runs missing-media games in bounded authorized batches', () => {
  assert.match(serverSource, /batchStart \+= workerLimit/);
  assert.match(serverSource, /gameNames\.slice\(batchStart, batchStart \+ workerLimit\)/);
  assert.match(serverSource, /await Promise\.all\(batch\.map\(async \(name\) =>/);
  assert.match(serverSource, /job\.status === 'quota_reached'/);
});

test('paces API calls from account limits instead of a fixed batch delay', () => {
  const scrapeStart = serverSource.indexOf('async function runMediaScrapeJob');
  const scrapeEnd = serverSource.indexOf('\n// --- Route handlers ---', scrapeStart);
  const scrapeSource = serverSource.slice(scrapeStart, scrapeEnd);

  assert.match(serverSource, /function createScreenScraperRequestScheduler/);
  assert.match(serverSource, /requestTimes\[0\] \+ 60_100/);
  assert.match(serverSource, /isScreenScraperThrottleError/);
  assert.doesNotMatch(scrapeSource, /setTimeout\(resolve, 300\)/);
});
