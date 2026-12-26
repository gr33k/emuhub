'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { inspectCIA, inspectNCCH } = require('./3ds-cia');
const { create3DSManagedDecryption } = require('./3ds-managed-decryption');

function makeContent() {
  const content = Buffer.alloc(0x4000);
  content.write('NCCH', 0x100);
  content.writeUInt32LE(content.length / 512, 0x104);
  content.writeBigUInt64LE(0x0004000000f58100n, 0x108);
  content[0x18f] = 4;
  content.writeUInt32LE(1, 0x1a0);
  content.writeUInt32LE(4, 0x1a4);
  content.write('.code', 0x200);
  content.writeUInt32LE(0x40, 0x20c);
  content.write('.CAA', 0x200 + 0x200 + 0x40 - 16);
  content.writeUInt32LE(1, 0x200 + 0x200 + 0x40 - 12);
  return content;
}

test('GBA Virtual Console CIA is identified and not offered for 3DS preparation', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-3ds-gba-vc-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sourceDir = path.join(root, 'roms', '3ds');
  fs.mkdirSync(sourceDir, { recursive: true });
  const content = makeContent();
  const contentOffset = 0x2040 + 0x40 * 3;
  const cia = Buffer.alloc(contentOffset + content.length);
  cia.writeUInt32LE(0x2020, 0);
  for (const offset of [8, 12, 16]) cia.writeUInt32LE(0x40, offset);
  cia.writeBigUInt64LE(BigInt(content.length), 24);
  content.copy(cia, contentOffset);
  const source = path.join(sourceDir, 'Example.cia');
  fs.writeFileSync(source, cia);
  const manager = create3DSManagedDecryption({ romsDir: path.join(root, 'roms'), configDir: path.join(root, 'private') });

  assert.equal(inspectCIA(source).gbaVirtualConsole, true);
  assert.deepEqual(manager.getState('Example.cia').state, 'unsupported');
  assert.match(manager.getState('Example.cia').message, /original GBA ROM/);
  assert.throws(() => manager.getManagedSource('Example.cia'), { code: 'THREEDS_GBA_VC_UNSUPPORTED' });
  await assert.rejects(manager.convert('Example.cia'), { code: 'THREEDS_GBA_VC_UNSUPPORTED' });
  assert.deepEqual(fs.readFileSync(source), cia);
  assert.equal(fs.existsSync(manager.root), false);
});

test('GBA marker detection is content-based for NCCH and ignores ordinary packages', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-3ds-gba-ncch-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'Example.cxi');
  const content = makeContent();
  fs.writeFileSync(source, content);
  assert.equal(inspectNCCH(source).gbaVirtualConsole, true);
  content.write('GAME', 0x200 + 0x200 + 0x40 - 16);
  fs.writeFileSync(source, content);
  assert.equal(inspectNCCH(source).gbaVirtualConsole, false);
});
