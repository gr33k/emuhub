'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  ISO_MODE1_SECTOR_BYTES,
  RAW_MODE1_DATA_OFFSET,
  RAW_MODE1_SECTOR_BYTES,
  convertRawMode1TrackToIso,
  cueTimeToSector,
  getMode1DataTrackSectorCount,
} = require('./dos-mode1-iso');

test('CloneCD cue timing resolves the first Mode1 data-track boundary', () => {
  const cue = `FILE "REDNECK.img" BINARY
  TRACK 1 MODE1/2352
    INDEX 1 00:00:00
  TRACK 2 AUDIO
    INDEX 1 24:45:29`;
  assert.equal(cueTimeToSector('24:45:29'), 111404);
  assert.equal(getMode1DataTrackSectorCount(cue), 111404);
  assert.equal(getMode1DataTrackSectorCount('TRACK 1 AUDIO\n INDEX 1 00:00:00'), 0);
});

test('raw Mode1 conversion strips sector framing and validates the ISO descriptor', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'emuhub-mode1-test-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const sourcePath = path.join(directory, 'disc.img');
  const outputPath = path.join(directory, 'disc.iso');
  const sectors = 18;
  const raw = Buffer.alloc(sectors * RAW_MODE1_SECTOR_BYTES, 0xcc);
  for (let index = 0; index < sectors; index += 1) {
    raw.fill(index, index * RAW_MODE1_SECTOR_BYTES + RAW_MODE1_DATA_OFFSET, index * RAW_MODE1_SECTOR_BYTES + RAW_MODE1_DATA_OFFSET + ISO_MODE1_SECTOR_BYTES);
  }
  raw[16 * RAW_MODE1_SECTOR_BYTES + RAW_MODE1_DATA_OFFSET] = 1;
  raw.write('CD001', 16 * RAW_MODE1_SECTOR_BYTES + RAW_MODE1_DATA_OFFSET + 1, 'ascii');
  await fs.promises.writeFile(sourcePath, raw);
  await convertRawMode1TrackToIso(sourcePath, outputPath, sectors);
  const iso = await fs.promises.readFile(outputPath);
  assert.equal(iso.length, sectors * ISO_MODE1_SECTOR_BYTES);
  assert.equal(iso[ISO_MODE1_SECTOR_BYTES], 1);
  assert.equal(iso.subarray(16 * ISO_MODE1_SECTOR_BYTES, 16 * ISO_MODE1_SECTOR_BYTES + 6).toString('latin1'), '\u0001CD001');
});
