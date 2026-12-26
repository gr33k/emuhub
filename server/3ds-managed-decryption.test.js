'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { create3DSManagedDecryption, inspectImage, resolveSource } = require('./3ds-managed-decryption');
const { inspectCIA, inspectNCCH } = require('./3ds-cia');
const { resolve3DSWebGame } = require('./3ds-web-game');

function fixture(root, name = 'Example.3ds') {
  const romsDir = path.join(root, 'roms');
  const sourceDir = path.join(romsDir, '3ds');
  fs.mkdirSync(sourceDir, { recursive: true });
  const buffer = Buffer.alloc(4096);
  buffer.write('NCSD', 0x100);
  buffer.writeUInt32LE(2, 0x120);
  buffer.writeUInt32LE(4, 0x124);
  buffer.write('NCCH', 1024 + 0x100);
  buffer.writeBigUInt64LE(0x000400000010f600n, 1024 + 0x108);
  const source = path.join(sourceDir, name);
  fs.writeFileSync(source, buffer);
  return { romsDir, source, buffer };
}

test('managed conversion preserves the original, validates output, and reuses one private copy', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-3ds-managed-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const { romsDir, source, buffer } = fixture(root);
  const tool = path.join(root, 'fake-tool.py');
  fs.writeFileSync(tool, "import sys\np=sys.argv[1]\nwith open(p,'r+b') as f:\n f.seek(1024+0x18f)\n f.write(bytes([4]))\n");
  const manager = create3DSManagedDecryption({ romsDir, configDir: path.join(root, 'private'), toolPath: tool });
  assert.equal(manager.getState('Example.3ds').state, 'encrypted');
  const first = await manager.convert('Example.3ds');
  assert.equal(first.state, 'converted');
  assert.deepEqual(fs.readFileSync(source), buffer);
  const managed = manager.getManagedSource('Example.3ds');
  assert.ok(managed?.sourcePath.startsWith(path.join(root, 'private')));
  assert.equal(inspectImage(managed.sourcePath).decrypted, true);
  assert.equal(manager.getState('Example.3ds').state, 'converted');
  assert.equal((await manager.convert('Example.3ds')).state, 'converted');
  assert.equal(fs.readdirSync(path.join(manager.root, 'output')).length, 1);
});

test('source validation rejects traversal and links outside the ROM root', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-3ds-path-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const { romsDir } = fixture(root);
  assert.throws(() => resolveSource(romsDir, '../outside.3ds'), { code: 'THREEDS_SOURCE_INVALID' });
  assert.throws(() => resolveSource(romsDir, '/tmp/outside.3ds'), { code: 'THREEDS_SOURCE_INVALID' });
  const outside = path.join(root, 'outside.3ds');
  fs.writeFileSync(outside, Buffer.alloc(4096));
  fs.symlinkSync(outside, path.join(romsDir, '3ds', 'linked.3ds'));
  assert.throws(() => resolveSource(romsDir, 'linked.3ds'), { code: 'THREEDS_SOURCE_INVALID' });
});

test('an already decrypted source is playable without creating a second file', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-3ds-ready-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const { romsDir, source } = fixture(root);
  const image = fs.readFileSync(source);
  image[1024 + 0x18f] = 4;
  fs.writeFileSync(source, image);
  const manager = create3DSManagedDecryption({ romsDir, configDir: path.join(root, 'private') });
  assert.equal(manager.getState('Example.3ds').state, 'ready');
  assert.deepEqual(manager.getManagedSource('Example.3ds'), {
    sourcePath: fs.realpathSync(source), sourceFile: 'Example.3ds', original: true,
  });
  assert.equal(fs.existsSync(manager.root), false);
});

test('bad decrypted ExHeader checksum is rejected without publishing an output', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-3ds-bad-hash-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const { romsDir, source } = fixture(root);
  const image = fs.readFileSync(source);
  image.writeUInt32LE(0x400, 1024 + 0x180);
  image.fill(0xff, 1024 + 0x160, 1024 + 0x180);
  fs.writeFileSync(source, image);
  const tool = path.join(root, 'fake-tool.py');
  fs.writeFileSync(tool, "import sys\nwith open(sys.argv[1],'r+b') as f:\n f.seek(1024+0x18f)\n f.write(bytes([4]))\n");
  const manager = create3DSManagedDecryption({ romsDir, configDir: path.join(root, 'private'), toolPath: tool });
  await assert.rejects(manager.convert('Example.3ds'), { code: 'THREEDS_OUTPUT_INVALID' });
  assert.equal(manager.getManagedSource('Example.3ds'), null);
  assert.deepEqual(fs.readFileSync(source), image);
  assert.deepEqual(fs.readdirSync(path.join(manager.root, 'working')), []);
});

test('single-content CIA is prepared privately and its source remains unchanged', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-3ds-cia-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sourceDir = path.join(root, 'roms', '3ds');
  fs.mkdirSync(sourceDir, { recursive: true });
  const contentOffset = 0x2040 + 0x40 * 3;
  const packageData = Buffer.alloc(contentOffset + 0x4000);
  packageData.writeUInt32LE(0x2020, 0);
  for (const offset of [8, 12, 16]) packageData.writeUInt32LE(0x40, offset);
  packageData.writeBigUInt64LE(0x4000n, 24);
  packageData.write('NCCH', contentOffset + 0x100);
  packageData.writeUInt32LE(32, contentOffset + 0x104);
  packageData.writeBigUInt64LE(0x000400000010f600n, contentOffset + 0x108);
  const source = path.join(sourceDir, 'Example.cia');
  fs.writeFileSync(source, packageData);
  const tool = path.join(root, 'fake-tool.py');
  fs.writeFileSync(tool, "import sys\nwith open(sys.argv[1],'r+b') as f:\n f.seek(512+0x18f)\n f.write(bytes([4]))\n");
  const manager = create3DSManagedDecryption({ romsDir: path.join(root, 'roms'), configDir: path.join(root, 'private'), toolPath: tool });
  assert.equal(manager.getState('Example.cia').state, 'package');
  assert.equal(manager.getManagedSource('Example.cia'), null);
  assert.equal((await manager.convert('Example.cia')).state, 'converted');
  assert.deepEqual(fs.readFileSync(source), packageData);
  const output = manager.getManagedSource('Example.cia');
  assert.ok(output?.sourcePath.startsWith(path.join(root, 'private')));
  assert.equal(inspectImage(output.sourcePath).decrypted, true);
  assert.equal(manager.getState('Example.cia').state, 'converted');
  assert.equal((await manager.convert('Example.cia')).state, 'converted');
  packageData.writeUInt32LE(9, contentOffset + 0x104);
  fs.writeFileSync(source, packageData);
  assert.throws(() => inspectCIA(source), /single-content/);
});

test('standalone CXI and APP images are wrapped and prepared without touching the originals', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-3ds-ncch-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sourceDir = path.join(root, 'roms', '3ds');
  fs.mkdirSync(sourceDir, { recursive: true });
  const content = Buffer.alloc(0x4000);
  content.write('NCCH', 0x100);
  content.writeUInt32LE(content.length / 512, 0x104);
  content.writeBigUInt64LE(0x000400000010f600n, 0x108);
  content[0x18f] = 4;
  const manager = create3DSManagedDecryption({ romsDir: path.join(root, 'roms'), configDir: path.join(root, 'private') });
  for (const extension of ['cxi', 'app']) {
    const name = `Example.${extension}`;
    const source = path.join(sourceDir, name);
    fs.writeFileSync(source, content);
    assert.equal(inspectNCCH(source).decrypted, true);
    assert.equal(manager.getState(name).state, 'package');
    assert.equal((await manager.convert(name)).state, 'converted');
    const output = manager.getManagedSource(name);
    assert.equal(inspectImage(output.sourcePath).decrypted, true);
    assert.deepEqual(fs.readFileSync(source), content);
  }
  const bad = path.join(sourceDir, 'Bad.cxi');
  fs.writeFileSync(bad, Buffer.alloc(0x4000));
  assert.throws(() => inspectNCCH(bad), /not a complete/);
});

test('a 3DSX homebrew source is accepted only with its native magic', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-3ds-homebrew-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sourceDir = path.join(root, 'roms', '3ds');
  fs.mkdirSync(sourceDir, { recursive: true });
  const valid = path.join(sourceDir, 'Example.3dsx');
  const content = Buffer.alloc(0x40);
  content.write('3DSX');
  fs.writeFileSync(valid, content);
  const manager = create3DSManagedDecryption({ romsDir: path.join(root, 'roms'), configDir: path.join(root, 'private') });
  assert.equal(manager.getState('Example.3dsx').state, 'ready');
  assert.equal(manager.getManagedSource('Example.3dsx').sourcePath, fs.realpathSync(valid));
  fs.writeFileSync(valid, Buffer.alloc(0x40));
  assert.throws(() => manager.getState('Example.3dsx'), { code: 'THREEDS_IMAGE_INVALID' });
});

test('ARM ELF and AXF homebrew pass bounded validation without conversion', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-3ds-arm-homebrew-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sourceDir = path.join(root, 'roms', '3ds');
  fs.mkdirSync(sourceDir, { recursive: true });
  const header = Buffer.alloc(52);
  Buffer.from([0x7f, 0x45, 0x4c, 0x46, 1, 1, 1]).copy(header);
  header.writeUInt16LE(40, 18);
  header.writeUInt32LE(1, 20);
  header.writeUInt16LE(52, 40);
  const manager = create3DSManagedDecryption({ romsDir: path.join(root, 'roms'), configDir: path.join(root, 'private') });
  for (const extension of ['elf', 'axf']) {
    const name = `Example.${extension}`;
    const source = path.join(sourceDir, name);
    fs.writeFileSync(source, header);
    assert.equal(manager.getState(name).state, 'ready');
    assert.equal(manager.getManagedSource(name).sourcePath, fs.realpathSync(source));
    assert.equal((await manager.convert(name)).state, 'ready');
    assert.equal(resolve3DSWebGame({ items: { Example: { source_file: name } } }, 'Example', manager).extension, extension);
    const wrongMachine = Buffer.from(header);
    wrongMachine.writeUInt16LE(62, 18);
    fs.writeFileSync(source, wrongMachine);
    assert.throws(() => manager.getState(name), { code: 'THREEDS_IMAGE_INVALID' });
  }
  assert.equal(fs.existsSync(manager.root), false);
});
