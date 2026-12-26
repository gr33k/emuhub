'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function selectIOSSegaCDMountedArchive(sourcePath, readChdInfo = (filePath) => (
  execFileSync('chdman', ['info', '-i', filePath], {
    encoding: 'utf8',
    timeout: 30000,
    maxBuffer: 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
)) {
  if (path.extname(sourcePath).toLowerCase() !== '.chd') return null;
  let metadata;
  try {
    metadata = readChdInfo(sourcePath);
  } catch {
    return null;
  }
  if (!/\bTRACK:1\s+TYPE:MODE1\b/i.test(metadata)
    || /\bTRACK:\d+\s+TYPE:AUDIO\b/i.test(metadata)) return null;
  const basename = path.basename(sourcePath, path.extname(sourcePath));
  const archiveDirectory = path.join(path.dirname(sourcePath), 'thezips');
  for (const extension of ['.zip', '.7z', '.rar']) {
    const candidate = path.join(archiveDirectory, `${basename}${extension}`);
    try {
      const stat = fs.lstatSync(candidate);
      if (stat.isFile() && !stat.isSymbolicLink() && stat.size > 0) return candidate;
    } catch {
      // Keep the original CHD when no same-title mounted archive exists.
    }
  }
  return null;
}

function createIOSSegaCDFallbackPreparer({ romsDir, prepareContent, selectArchive = selectIOSSegaCDMountedArchive }) {
  if (typeof prepareContent !== 'function') throw new TypeError('prepareContent must be a function');
  const systemRoot = path.resolve(romsDir, 'segaCD');
  return (runtimeGame, mapping, source) => {
    if (runtimeGame.systemId !== 'segaCD') return prepareContent(runtimeGame, mapping, source);
    const archivePath = selectArchive(source.sourcePath);
    if (!archivePath) return prepareContent(runtimeGame, mapping, source);
    const sourceFile = path.relative(systemRoot, archivePath);
    if (sourceFile.startsWith('..') || path.isAbsolute(sourceFile)) {
      return prepareContent(runtimeGame, mapping, source);
    }
    const stat = fs.lstatSync(archivePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0) {
      return prepareContent(runtimeGame, mapping, source);
    }
    return prepareContent(
      {
        ...runtimeGame,
        game: {
          ...runtimeGame.game,
          source_file: sourceFile,
          archive_first_entry: null,
          launch_entry: null,
        },
      },
      { ...mapping, normalizeIOSSegaCDCloneCD: true },
      { ...source, sourcePath: archivePath, sourceFile, stat },
    );
  };
}

function framesToMsf(frames) {
  const value = Math.max(0, frames);
  const minute = Math.floor(value / 4500);
  const second = Math.floor((value % 4500) / 75);
  return `${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}:${String(value % 75).padStart(2, '0')}`;
}

function synthesizeIOSSegaCDCloneCDCue(contentRoot, ccdPath, files) {
  const directory = path.dirname(ccdPath);
  const base = path.basename(ccdPath, path.extname(ccdPath));
  const image = files.find((candidate) => (
    path.dirname(candidate) === directory
    && path.basename(candidate, path.extname(candidate)).toLowerCase() === base.toLowerCase()
    && ['.img', '.bin', '.iso'].includes(path.extname(candidate).toLowerCase())
  ));
  if (!image || path.relative(contentRoot, image).startsWith('..')) {
    throw new Error('Sega CD CloneCD archive has no matching disc image');
  }
  const imageName = path.basename(image);
  if (/["\r\n]/.test(imageName)) throw new Error('Unsafe Sega CD disc image name');

  const imageStat = fs.statSync(image);
  if (!imageStat.isFile() || imageStat.size % 2352 !== 0) {
    throw new Error('Sega CD CloneCD image has invalid sector size');
  }
  const fd = fs.openSync(image, 'r');
  let bootHeader;
  try {
    bootHeader = Buffer.alloc(64);
    fs.readSync(fd, bootHeader, 0, bootHeader.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (bootHeader.toString('ascii', 16, 30) !== 'SEGADISCSYSTEM') {
    throw new Error('Sega CD CloneCD image has no boot header');
  }

  const ccd = fs.readFileSync(ccdPath, 'utf8');
  const tracks = [...ccd.matchAll(/\[Entry\s+\d+\]([\s\S]*?)(?=\[Entry\s+\d+\]|$)/gi)]
    .map((match) => {
      const block = match[1];
      const point = block.match(/^Point=(0x[0-9a-f]+|\d+)\s*$/im)?.[1];
      const control = block.match(/^Control=(0x[0-9a-f]+|\d+)\s*$/im)?.[1];
      const plba = block.match(/^PLBA=(-?\d+)\s*$/im)?.[1];
      if (!point || !control || plba == null) return null;
      const trackNo = Number.parseInt(point, 0);
      const controlValue = Number.parseInt(control, 0);
      const frame = Number.parseInt(plba, 10);
      if (!Number.isInteger(trackNo) || trackNo < 1 || trackNo > 99
        || !Number.isInteger(controlValue) || controlValue < 0 || controlValue > 255) return null;
      if (!Number.isInteger(frame) || frame < 0 || frame >= imageStat.size / 2352) return null;
      return { trackNo, control: controlValue, frame };
    })
    .filter(Boolean)
    .sort((left, right) => left.trackNo - right.trackNo);
  if (!tracks.length || tracks[0].trackNo !== 1 || !(tracks[0].control & 4)) {
    throw new Error('Sega CD CloneCD archive has no first data track');
  }
  for (let index = 1; index < tracks.length; index += 1) {
    if (tracks[index].trackNo !== tracks[index - 1].trackNo + 1
      || tracks[index].frame <= tracks[index - 1].frame) {
      throw new Error('Sega CD CloneCD track order is invalid');
    }
  }

  const lines = [`FILE "${imageName}" BINARY`];
  for (const track of tracks) {
    const audio = !(track.control & 4);
    lines.push(`  TRACK ${String(track.trackNo).padStart(2, '0')} ${audio ? 'AUDIO' : 'MODE1/2352'}`);
    if (audio && track.trackNo > 1 && track.frame >= 150) {
      lines.push(`    INDEX 00 ${framesToMsf(track.frame - 150)}`);
    }
    lines.push(`    INDEX 01 ${framesToMsf(track.frame)}`);
  }
  const cuePath = path.join(directory, `${base}.cue`);
  if (fs.existsSync(cuePath)) throw new Error('Sega CD CloneCD cue target already exists');
  fs.writeFileSync(cuePath, `${lines.join('\n')}\n`, { mode: 0o600, flag: 'wx' });
  return cuePath;
}

module.exports = {
  createIOSSegaCDFallbackPreparer,
  selectIOSSegaCDMountedArchive,
  synthesizeIOSSegaCDCloneCDCue,
};
