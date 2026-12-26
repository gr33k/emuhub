const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { hashSegaCdNormalizedZip } = require('./retroachievements-sega-cd-hash');

for (const compression of ['-0', '-1']) {
  test(`hashes a ${compression === '-0' ? 'stored' : 'deflated'} normalized Sega CD cue bundle like rcheevos`, async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-segacd-hash-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const header = Buffer.alloc(512, 0x5a);
    Buffer.from('SEGADISCSYSTEM  ', 'ascii').copy(header, 0);
    const sector = Buffer.concat([Buffer.alloc(16, 0), header, Buffer.alloc(2352 - 16 - 512, 0)]);
    fs.writeFileSync(path.join(root, 'track01.bin'), sector);
    fs.writeFileSync(path.join(root, 'game.cue'), 'FILE "track01.bin" BINARY\n  TRACK 01 MODE1/2352\n    INDEX 01 00:00:00\n');
    const archive = path.join(root, `game-${compression.slice(1)}.zip`);
    execFileSync('zip', ['-X', compression, archive, 'game.cue', 'track01.bin'], { cwd: root, stdio: 'ignore' });
    assert.equal(await hashSegaCdNormalizedZip(archive), crypto.createHash('md5').update(header).digest('hex'));
  });
}
