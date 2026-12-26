'use strict';

const fs = require('node:fs');

const RAW_MODE1_SECTOR_BYTES = 2352;
const ISO_MODE1_SECTOR_BYTES = 2048;
const RAW_MODE1_DATA_OFFSET = 16;

function cueTimeToSector(value) {
  const match = String(value || '').trim().match(/^(\d+):(\d{2}):(\d{2})$/);
  if (!match) return 0;
  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  const frames = Number(match[3]);
  if (!Number.isSafeInteger(minutes) || seconds > 59 || frames > 74) return 0;
  return ((minutes * 60) + seconds) * 75 + frames;
}

function getMode1DataTrackSectorCount(cueText) {
  const lines = String(cueText || '').split(/\r?\n/);
  let inFirstTrack = false;
  let firstTrackIsMode1 = false;
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    const track = line.match(/^\s*TRACK\s+(\d+)\s+(\S+)/i);
    if (track) {
      const trackNumber = Number(track[1]);
      if (trackNumber === 1) {
        inFirstTrack = true;
        firstTrackIsMode1 = /^MODE1\/2352$/i.test(track[2]);
        continue;
      }
      if (inFirstTrack && firstTrackIsMode1) {
        for (let index = lineIndex + 1; index < lines.length; index += 1) {
          const boundary = lines[index].match(/^\s*INDEX\s+0?1\s+(\d+:\d{2}:\d{2})/i);
          if (boundary) return cueTimeToSector(boundary[1]);
          if (/^\s*TRACK\s+/i.test(lines[index])) break;
        }
        return 0;
      }
    }
  }
  return 0;
}

async function convertRawMode1TrackToIso(sourcePath, outputPath, sectorCount) {
  const sectors = Number(sectorCount);
  if (!Number.isSafeInteger(sectors) || sectors <= 16) {
    throw new Error('Invalid Mode1 data-track sector count');
  }
  const sourceStat = await fs.promises.stat(sourcePath);
  const requiredBytes = sectors * RAW_MODE1_SECTOR_BYTES;
  if (sourceStat.size < requiredBytes) {
    throw new Error('Raw CD image is shorter than its Mode1 data track');
  }

  const tempPath = `${outputPath}.${process.pid}.${Date.now()}.tmp`;
  await fs.promises.mkdir(require('node:path').dirname(outputPath), { recursive: true });
  const input = await fs.promises.open(sourcePath, 'r');
  const output = await fs.promises.open(tempPath, 'w', 0o644);
  const batchSectors = 512;

  try {
    let completed = 0;
    while (completed < sectors) {
      const count = Math.min(batchSectors, sectors - completed);
      const raw = Buffer.allocUnsafe(count * RAW_MODE1_SECTOR_BYTES);
      const { bytesRead } = await input.read(raw, 0, raw.length, completed * RAW_MODE1_SECTOR_BYTES);
      if (bytesRead !== raw.length) throw new Error('Short read while converting Mode1 data track');
      const iso = Buffer.allocUnsafe(count * ISO_MODE1_SECTOR_BYTES);
      for (let index = 0; index < count; index += 1) {
        const sourceOffset = index * RAW_MODE1_SECTOR_BYTES + RAW_MODE1_DATA_OFFSET;
        raw.copy(iso, index * ISO_MODE1_SECTOR_BYTES, sourceOffset, sourceOffset + ISO_MODE1_SECTOR_BYTES);
      }
      await output.write(iso, 0, iso.length, null);
      completed += count;
    }
  } catch (error) {
    await input.close().catch(() => {});
    await output.close().catch(() => {});
    await fs.promises.rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }

  await input.close();
  await output.close();
  const isoStat = await fs.promises.stat(tempPath);
  if (isoStat.size !== sectors * ISO_MODE1_SECTOR_BYTES) {
    await fs.promises.rm(tempPath, { force: true }).catch(() => {});
    throw new Error('Converted Mode1 ISO has an unexpected size');
  }
  const check = await fs.promises.open(tempPath, 'r');
  try {
    const signature = Buffer.alloc(6);
    await check.read(signature, 0, signature.length, 16 * ISO_MODE1_SECTOR_BYTES);
    if (signature[0] !== 1 || signature.toString('ascii', 1) !== 'CD001') {
      throw new Error('Converted Mode1 ISO is missing its primary volume descriptor');
    }
  } finally {
    await check.close();
  }
  await fs.promises.rename(tempPath, outputPath);
  return outputPath;
}

module.exports = {
  ISO_MODE1_SECTOR_BYTES,
  RAW_MODE1_DATA_OFFSET,
  RAW_MODE1_SECTOR_BYTES,
  convertRawMode1TrackToIso,
  cueTimeToSector,
  getMode1DataTrackSectorCount,
};
