'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { resolvePS5SingleRom } = require('./ps5-single-rom');

test('only one bounded ROM of the matching format can stream from a trusted ZIP', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ps5-rom-'));
  try {
    for (const system of ['supergrafx', 'pokemini']) fs.mkdirSync(path.join(root, system));
    const pce = path.join(root, 'sample.pce');
    const mini = path.join(root, 'sample.min');
    fs.writeFileSync(pce, Buffer.alloc(1024, 0x41));
    fs.writeFileSync(mini, Buffer.alloc(512, 0x42));
    execFileSync('zip', ['-j', path.join(root, 'supergrafx', 'good.zip'), pce]);
    execFileSync('zip', ['-j', path.join(root, 'pokemini', 'good.zip'), mini]);

    const sg = resolvePS5SingleRom(root, 'supergrafx', 'good.zip');
    assert.equal(sg?.entryName, 'sample.pce');
    assert.equal(sg?.size, 1024);
    assert.equal(sg?.extension, 'pce');
    const pm = resolvePS5SingleRom(root, 'pokemini', 'good.zip');
    assert.equal(pm?.entryName, 'sample.min');
    assert.equal(pm?.size, 512);
    assert.equal(resolvePS5SingleRom(root, 'supergrafx', 'good.zip', 100), null);
    assert.equal(resolvePS5SingleRom(root, 'pokemini', 'good.zip', 100), null);

    assert.equal(resolvePS5SingleRom(root, 'supergrafx', '../good.zip'), null);
    assert.equal(resolvePS5SingleRom(root, 'supergrafx', 'sub/good.zip'), null);
    assert.equal(resolvePS5SingleRom(root, 'supergrafx', 'good.pce'), null);
    assert.equal(resolvePS5SingleRom(root, 'nes', 'good.zip'), null);
    fs.symlinkSync(path.join(root, 'pokemini', 'good.zip'), path.join(root, 'supergrafx', 'link.zip'));
    assert.equal(resolvePS5SingleRom(root, 'supergrafx', 'link.zip'), null);

    execFileSync('zip', ['-j', path.join(root, 'supergrafx', 'multi.zip'), pce]);
    const second = path.join(root, 'second.pce');
    fs.writeFileSync(second, Buffer.alloc(16));
    execFileSync('zip', ['-j', path.join(root, 'supergrafx', 'multi.zip'), second]);
    assert.equal(resolvePS5SingleRom(root, 'supergrafx', 'multi.zip'), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
