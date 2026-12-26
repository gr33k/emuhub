const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'server', 'server.js'), 'utf8');
const uiSource = fs.readFileSync(path.join(root, 'src', 'pages', 'admin', 'MediaScraper.tsx'), 'utf8');

test('missing scan scopes are decided from local media before API work', () => {
  assert.match(serverSource, /function shouldQueueMediaScrapeGame/);
  assert.match(serverSource, /scope === 'empty'/);
  assert.match(serverSource, /\['logos', 'backgrounds', 'corners', 'videos'\]/);
  assert.match(serverSource, /getExistingMediaCount\(systemId, gameName, requestedTypes, artIndex, bezelFormats\) < requestedTypes\.length/);
  assert.match(serverSource, /allGameNames\.filter/);
});

test('quota and cancellation save a credential-free resumable checkpoint', () => {
  const sanitizerStart = serverSource.indexOf('function sanitizeMediaScrapePayload');
  const sanitizerEnd = serverSource.indexOf('\nfunction loadMediaScrapeCheckpoint', sanitizerStart);
  const sanitizer = serverSource.slice(sanitizerStart, sanitizerEnd);

  assert.ok(sanitizerStart >= 0);
  assert.doesNotMatch(sanitizer, /screenscraper|password|pass:/i);
  assert.match(serverSource, /saveMediaScrapeCheckpoint\(job, safePayload, 'quota_reached'\)/);
  assert.match(serverSource, /saveMediaScrapeCheckpoint\(job, safePayload, 'cancelled'\)/);
  assert.match(serverSource, /mgmt\.post\('\/api\/admin\/scrape-media-resume'/);
  assert.match(serverSource, /mediaScrapeCheckpointResponse/);
});

test('admin UI offers explicit empty, missing, and all scopes plus resume', () => {
  assert.match(uiSource, /value: 'empty'/);
  assert.match(uiSource, /value: 'missing'/);
  assert.match(uiSource, /value: 'all'/);
  assert.match(uiSource, /Games With No Media/);
  assert.match(uiSource, /Games Missing Selected Media/);
  assert.match(uiSource, /Resume Saved Scan/);
  assert.match(uiSource, /\/api\/admin\/scrape-media-resume/);
});

test('completed scans remain discoverable and stale polling reconciles without a false resume 404', () => {
  assert.match(serverSource, /MEDIA_SCRAPE_LAST_STATE_PATH/);
  assert.match(serverSource, /saveMediaScrapeLastState\(job\)/);
  assert.match(serverSource, /The most recent media scan already completed; there is nothing to resume/);
  assert.match(serverSource, /if \(lastState\) return res\.json\(lastState\)/);
  assert.match(uiSource, /if \(res\.status === 404\)/);
  assert.match(uiSource, /\/api\/admin\/scrape-media-active/);
  assert.match(uiSource, /Connection interrupted; retrying job status/);
  assert.match(uiSource, /The most recent media scan already completed/);
  assert.match(uiSource, /if \(data && data\.id && data\.status === 'running'\)/);
  assert.doesNotMatch(uiSource, /pollJob\(data\.id\)\.catch\(\(\) => \{ stopPolling\(\); setDownloading\(false\); \}\)/);
});

test('a process restart converts an orphaned running checkpoint into a resumable interruption', () => {
  assert.match(serverSource, /markPersistedMediaScrapeCheckpointInterrupted/);
  assert.match(serverSource, /checkpoint\.status !== 'running'/);
  assert.match(serverSource, /status: 'interrupted'/);
  assert.match(serverSource, /Scan stopped when EmuHub restarted\. Resume to continue/);
  assert.match(uiSource, /Scan paused after restart/);
  assert.match(uiSource, /jobStatus === 'interrupted'/);
});
