const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

test('Switch 2 platform scrape requests and validates the 32x32 ScreenScraper icon', () => {
  assert.match(source, /if \(sysId === 'switch2'\) \{\s*const iconPath = getPlatformAssetDestinations\(sysId, 'icon'\)/);
  assert.match(source, /maxWidth: 32, maxHeight: 32, outputFormat: 'png'/);
  assert.match(source, /iconBytes\.readUInt32BE\(16\) !== 32 \|\| iconBytes\.readUInt32BE\(20\) !== 32/);
  assert.match(source, /fs\.renameSync\(temporaryIconPath, iconPath\)/);
  assert.match(source, /isValidAssetFile\(iconPath, '\.png'\) \|\| hydratePlatformAssetFromBundledTheme/);
});

test('only Switch 2 prefers scraped icon over the bundled fallback', () => {
  const route = source.slice(source.indexOf("server.get('/api/platform-icon/:systemId'"));
  assert.match(route, /if \(sysId === 'switch2'\) \{[\s\S]*?platform-icon\.png[\s\S]*?res\.sendFile\(scrapedIcon\)/);
  assert.ok(route.indexOf("if (sysId === 'switch2')") < route.indexOf('// 1. Check bundled icons'));
});

test('Switch 2 game media uses strict, platform-specific title matching', () => {
  assert.match(source, /const isSwitch = Number\(ssSystemId\) === 225 \|\| Number\(ssSystemId\) === 296/);
  assert.match(source, /strictMatch: sysId === '3ds' \|\| sysId === 'wiiu' \|\| sysId === 'switch' \|\| sysId === 'switch2'/);
});

test('explicit Switch 2 root-NUP scans use the source-media job, without changing legacy scans', async () => {
  const start = source.indexOf('async function runMediaScrapeJob(');
  const end = source.indexOf('  const {\n    systemId,', start);
  assert.ok(start >= 0 && end > start);
  const calls = [];
  let candidates = [{}];
  const switch2SourceMedia = { candidates: () => candidates };
  const job = { id: 'fixture' };
  const context = {
    sanitizeMediaScrapePayload: value => value,
    switch2SourceMedia,
    appendScrapeLog: () => {},
    runSwitch2SourceScrapeJob: async (actual, payload, service, log) => {
      assert.equal(actual, job);
      assert.equal(payload.systemId, 'switch2');
      assert.equal(service, switch2SourceMedia);
      assert.equal(log, context.appendScrapeLog);
      calls.push('switch2');
    },
    clearMediaScrapeCheckpoint: () => calls.push('clear'),
    saveMediaScrapeLastState: actual => { assert.equal(actual, job); calls.push('persist'); },
    legacyPath: () => calls.push('legacy'),
    activeScrapeJobId: job.id,
  };
  const run = vm.runInNewContext('(' + source.slice(start, end) + 'legacyPath(); })', context);
  await run(job, { systemId: 'switch2' });
  assert.deepEqual(calls, ['switch2', 'clear', 'persist']);
  assert.equal(context.activeScrapeJobId, null);
  await run(job, { systemId: 'nes' });
  await run(job, { systemId: null });
  candidates = [];
  await run(job, { systemId: 'switch2' });
  assert.deepEqual(calls.slice(3), ['legacy', 'legacy', 'legacy']);
});
