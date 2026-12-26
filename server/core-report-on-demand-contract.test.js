const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(path.resolve(__dirname, 'server.js'), 'utf8');

test('cold CDN core reports are fetched once and validated before serving', () => {
  assert.match(source, /const coreReportInstallInflight = new Map\(\)/);
  assert.match(source, /function isValidCoreReportJson\(filePath\)/);
  assert.match(source, /if \(!isSafeCoreId\(coreId\)\) return '';/);
  assert.match(source, /coreReportInstallInflight\.get\(coreId\)/);
  assert.match(source, /coreReportInstallInflight\.set\(coreId, installPromise\)/);
  assert.match(source, /isValidCoreReportJson\(tempPath\)/);
  assert.match(source, /fs\.renameSync\(tempPath, reportPath\)/);
});

test('frontend and management report routes use the cold-install helper', () => {
  assert.equal((source.match(/await ensureCdnCoreReportAvailable\(coreId\)/g) || []).length, 2);
  assert.equal((source.match(/return sendCoreReportFile\(res, reportPath\)/g) || []).length, 2);
});
