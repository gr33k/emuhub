'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readWuaBaseTitleId } = require('./wiiu-wua-metadata');
const { resolveDesktopNativeContent, resolveWiiuSaveSlot } = require('./desktop-native-session');

function writeMetadataFixture(filePath, names) {
  const nameParts = [];
  const nameOffsets = [];
  let nameSize = 0;
  for (const name of names) {
    const text = Buffer.from(name, 'ascii');
    nameOffsets.push(nameSize);
    nameParts.push(Buffer.from([text.length]), text);
    nameSize += text.length + 1;
  }
  const nameTable = Buffer.concat(nameParts);
  const tree = Buffer.alloc((names.length + 1) * 16);
  tree.writeUInt32BE(0x7fffffff, 0);
  tree.writeUInt32BE(1, 4);
  tree.writeUInt32BE(names.length, 8);
  nameOffsets.forEach((offset, index) => tree.writeUInt32BE(offset, (index + 1) * 16));
  const nameOffset = 32;
  const treeOffset = nameOffset + nameTable.length;
  const total = treeOffset + tree.length + 144;
  const fixture = Buffer.alloc(total);
  nameTable.copy(fixture, nameOffset);
  tree.copy(fixture, treeOffset);
  const footer = fixture.subarray(total - 144);
  footer.writeBigUInt64BE(BigInt(nameOffset), 32);
  footer.writeBigUInt64BE(BigInt(nameTable.length), 40);
  footer.writeBigUInt64BE(BigInt(treeOffset), 48);
  footer.writeBigUInt64BE(BigInt(tree.length), 56);
  footer.writeBigUInt64BE(BigInt(total), 128);
  footer.writeUInt32BE(0x61bf3a01, 136);
  footer.writeUInt32BE(0x169f52d6, 140);
  fs.writeFileSync(filePath, fixture);
}

test('WUA metadata selects one base title and ignores update/DLC IDs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-wua-id-'));
  try {
    const archive = path.join(dir, 'game.wua');
    writeMetadataFixture(archive, [
      '0005000e1011c100_v16', '000500001011c100_v0', '0005000c1011c100_v32',
    ]);
    assert.equal(readWuaBaseTitleId(archive), '000500001011c100');
    writeMetadataFixture(archive, ['000500001011c100_v0', '00050000101b9b00_v0']);
    assert.throws(() => readWuaBaseTitleId(archive), /no unique base title ID/);
    writeMetadataFixture(archive, ['0005000e1011c100_v16']);
    assert.throws(() => readWuaBaseTitleId(archive), /no unique base title ID/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('WUA metadata rejects truncated or forged section bounds', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-wua-id-'));
  try {
    const archive = path.join(dir, 'game.wua');
    fs.writeFileSync(archive, Buffer.alloc(50));
    assert.throws(() => readWuaBaseTitleId(archive), /too small/);
    writeMetadataFixture(archive, ['000500001011c100_v0']);
    const bytes = fs.readFileSync(archive);
    bytes.writeBigUInt64BE(BigInt(bytes.length + 1), bytes.length - 144 + 40);
    fs.writeFileSync(archive, bytes);
    assert.throws(() => readWuaBaseTitleId(archive), /outside the file/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('native Wii U sessions carry a verified base title ID without changing other lanes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-wua-session-'));
  try {
    const wiiuRoot = path.join(dir, 'wiiu');
    fs.mkdirSync(wiiuRoot);
    const archive = path.join(wiiuRoot, 'game.wua');
    writeMetadataFixture(archive, ['000500001011c100_v0', '0005000e1011c100_v16']);
    assert.equal(resolveDesktopNativeContent(dir, 'wiiu', 'game.wua').titleId, '000500001011c100');
    writeMetadataFixture(archive, ['00050000101b9b00_v0']);
    assert.equal(resolveDesktopNativeContent(dir, 'wiiu', 'game.wua').titleId, '00050000101b9b00');
    fs.writeFileSync(archive, 'legacy-game');
    assert.equal(resolveDesktopNativeContent(dir, 'wiiu', 'game.wua').titleId, '');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Wii U cloud slot binds the claimed title and content revision', () => {
  const content = { systemId: 'wiiu', titleId: '000500001011c100', revision: '17290668-1234' };
  assert.equal(resolveWiiuSaveSlot(content, content.titleId, content.revision), 'wiiu:000500001011c100');
  for (const [titleId, revision] of [
    ['00050000101b9b00', content.revision],
    [content.titleId, '17290668-1235'],
    ['', content.revision],
  ]) {
    assert.throws(
      () => resolveWiiuSaveSlot(content, titleId, revision),
      (error) => error.code === 'DESKTOP_NATIVE_WIIU_SAVE_IDENTITY_MISMATCH' && error.statusCode === 409,
    );
  }
});
