'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.resolve(__dirname, '..');
const biosManagerSource = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/BiosManager.tsx'), 'utf8');

test('BIOS uses the compact system-first workbench', () => {
  assert.match(biosManagerSource, /max-w-none/);
  assert.match(biosManagerSource, /grid-cols-2[\s\S]*lg:grid-cols-5/);
  assert.match(biosManagerSource, /lg:grid-cols-\[17rem_minmax\(0,1fr\)\]/);
  assert.match(biosManagerSource, /Search systems or files/);
  assert.match(biosManagerSource, /setAttentionOnly/);
  assert.match(biosManagerSource, /systems need attention/);
  assert.match(biosManagerSource, /selectedInventory\.entries\.map/);
  assert.doesNotMatch(biosManagerSource, /function FirmwareMetric/);
  assert.doesNotMatch(biosManagerSource, /Upload and verify/);
});

test('BIOS uploads remain bound to exact registered targets', () => {
  assert.match(biosManagerSource, /uploadTargetRef = useRef<UploadTarget \| null>/);
  assert.match(biosManagerSource, /systemId: target\.systemId,[\s\S]*filename: target\.filename,[\s\S]*contentBase64: await toBase64\(file\)/);
  assert.match(biosManagerSource, /\/api\/admin\/bios-upload/);
  assert.match(biosManagerSource, /target\.systemId === 'ps3' && target\.filename === 'PS3UPDAT\.PUP'/);
  assert.match(biosManagerSource, /isPs3Firmware \? 'ps3' : 'vita'\}-firmware`[\s\S]*method: 'PUT'/);
  assert.match(biosManagerSource, /cache: 'no-store'/);
});

test('BIOS keeps verification and release-state evidence available on demand', () => {
  assert.match(biosManagerSource, /Expected MD5/);
  assert.match(biosManagerSource, /Current MD5/);
  assert.match(biosManagerSource, /entry\.required[\s\S]*label: 'Missing'[\s\S]*label: 'Not installed'/);
  assert.match(biosManagerSource, /label: 'Mismatch'/);
  assert.match(biosManagerSource, /system\.releaseStatus === 'beta'/);
});

test('Switch firmware versions show preferred selection and lazy per-version checksums', () => {
  assert.match(biosManagerSource, /Stored firmware versions/);
  assert.match(biosManagerSource, /switchFirmware\.versions\.map/);
  assert.match(biosManagerSource, /version === switchFirmware\.version/);
  assert.match(biosManagerSource, /\/api\/admin\/switch-firmware\/versions\/\$\{encodeURIComponent\(version\)\}\/checksums/);
  assert.match(biosManagerSource, /Current MD5/);
  assert.match(biosManagerSource, /Expected MD5/);
  assert.match(biosManagerSource, /No trusted reference recorded for this version/);
});
