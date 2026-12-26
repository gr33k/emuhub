'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { resolvePS5PreparedDisc } = require('./ps5-prepared-disc');

test('admit only a bounded prepared CHD for an allowed disc system', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5-prepared-disc-'));
  try {
    const dir = path.join(root, 'ps5-prepared', 'pcfx');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'Battle Heat.chd');
    fs.writeFileSync(file, Buffer.from('MComprHDcontent'));
    assert.deepEqual(resolvePS5PreparedDisc(root, 'pcfx', 'Battle Heat.rar'), {
      filePath: fs.realpathSync(file), size: 15,
    });
    assert.equal(resolvePS5PreparedDisc(root, 'pcfx', '../Battle Heat.rar'), null);
    assert.equal(resolvePS5PreparedDisc(root, 'ps2', 'Battle Heat.rar'), null);
    fs.writeFileSync(file, Buffer.from('not-a-chd'));
    assert.equal(resolvePS5PreparedDisc(root, 'pcfx', 'Battle Heat.rar'), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Saturn ZIP source resolves only its prepared CHD', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5-saturn-prepared-'));
  try {
    const dir = path.join(root, 'ps5-prepared', 'segaSaturn');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, '3D Baseball (USA).chd');
    fs.writeFileSync(file, Buffer.from('MComprHDsaturn'));
    assert.deepEqual(resolvePS5PreparedDisc(root, 'segaSaturn', '3D Baseball (USA).zip'), {
      filePath: fs.realpathSync(file), size: 14,
    });
    assert.equal(resolvePS5PreparedDisc(root, 'segaSaturn', '3D Baseball (USA).rar'), null);
    assert.equal(resolvePS5PreparedDisc(root, 'segaSaturn', '../3D Baseball (USA).zip'), null);
    fs.writeFileSync(file, Buffer.from('not-a-chd'));
    assert.equal(resolvePS5PreparedDisc(root, 'segaSaturn', '3D Baseball (USA).zip'), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
