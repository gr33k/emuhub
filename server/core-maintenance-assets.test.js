'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { hasRecognizedRetroArchAssetLayout } = require('./core-maintenance');

test('RetroArch assets accept current and legacy menu layouts but reject incomplete archives', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-retroarch-assets-'));
  try {
    for (const name of ['rgui', 'xmb', 'ozone']) fs.mkdirSync(path.join(dir, name));
    assert.equal(hasRecognizedRetroArchAssetLayout(dir), true);

    fs.rmSync(path.join(dir, 'ozone'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'fonts'));
    assert.equal(hasRecognizedRetroArchAssetLayout(dir), true);

    fs.rmSync(path.join(dir, 'xmb'), { recursive: true });
    assert.equal(hasRecognizedRetroArchAssetLayout(dir), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
