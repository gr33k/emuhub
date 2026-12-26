const crypto = require('crypto');
const fs = require('fs');
const zlib = require('zlib');

const MAX_DIRECTORY_BYTES = 512 * 1024;
const MAX_MEMBER_COUNT = 512;
const MAX_CUE_BYTES = 1024 * 1024;

class SegaCdHashError extends Error {
  constructor(message = 'This Sega CD image cannot be hashed safely for RetroAchievements') {
    super(message);
    this.code = 'RA_GAME_HASH_UNAVAILABLE';
  }
}

function readExact(descriptor, length, position) {
  const buffer = Buffer.alloc(length);
  let offset = 0;
  while (offset < length) {
    const count = fs.readSync(descriptor, buffer, offset, length - offset, position + offset);
    if (count < 1) throw new SegaCdHashError();
    offset += count;
  }
  return buffer;
}

function inspectZipMembers(zipPath) {
  const descriptor = fs.openSync(zipPath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const stats = fs.fstatSync(descriptor);
    if (!stats.isFile() || stats.size < 22) throw new SegaCdHashError();
    const tailBytes = Math.min(stats.size, 65_557);
    const tail = readExact(descriptor, tailBytes, stats.size - tailBytes);
    let end = -1;
    for (let index = tail.length - 22; index >= 0; index -= 1) {
      if (tail.readUInt32LE(index) === 0x06054b50) { end = index; break; }
    }
    if (end < 0) throw new SegaCdHashError();
    const entries = tail.readUInt16LE(end + 10);
    const directoryBytes = tail.readUInt32LE(end + 12);
    const directoryOffset = tail.readUInt32LE(end + 16);
    if (entries < 2 || entries > MAX_MEMBER_COUNT || directoryBytes > MAX_DIRECTORY_BYTES) throw new SegaCdHashError();
    const directory = readExact(descriptor, directoryBytes, directoryOffset);
    const members = new Map();
    let cursor = 0;
    for (let index = 0; index < entries; index += 1) {
      if (directory.readUInt32LE(cursor) !== 0x02014b50) throw new SegaCdHashError();
      const flags = directory.readUInt16LE(cursor + 8);
      const method = directory.readUInt16LE(cursor + 10);
      const compressedBytes = directory.readUInt32LE(cursor + 20);
      const bytes = directory.readUInt32LE(cursor + 24);
      const nameBytes = directory.readUInt16LE(cursor + 28);
      const extraBytes = directory.readUInt16LE(cursor + 30);
      const commentBytes = directory.readUInt16LE(cursor + 32);
      const localOffset = directory.readUInt32LE(cursor + 42);
      const name = directory.subarray(cursor + 46, cursor + 46 + nameBytes).toString('utf8').replace(/\\/g, '/');
      if ((flags & 1) || ![0, 8].includes(method) || !name || name.includes('..') || members.has(name)) throw new SegaCdHashError();
      const local = readExact(descriptor, 30, localOffset);
      if (local.readUInt32LE(0) !== 0x04034b50) throw new SegaCdHashError();
      const localNameBytes = local.readUInt16LE(26);
      const localExtraBytes = local.readUInt16LE(28);
      members.set(name, {
        name,
        method,
        compressedBytes,
        bytes,
        dataOffset: localOffset + 30 + localNameBytes + localExtraBytes,
      });
      cursor += 46 + nameBytes + extraBytes + commentBytes;
    }
    return { descriptor, members };
  } catch (error) {
    fs.closeSync(descriptor);
    if (error instanceof SegaCdHashError) throw error;
    throw new SegaCdHashError();
  }
}

function readMemberRange(zipPath, member, offset, length) {
  if (offset < 0 || length < 1 || offset + length > member.bytes) return Promise.reject(new SegaCdHashError());
  if (member.method === 0) {
    const descriptor = fs.openSync(zipPath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    try {
      return Promise.resolve(readExact(descriptor, length, member.dataOffset + offset));
    } finally {
      fs.closeSync(descriptor);
    }
  }
  return new Promise((resolve, reject) => {
    const input = fs.createReadStream(zipPath, {
      start: member.dataOffset,
      end: member.dataOffset + member.compressedBytes - 1,
    });
    const inflate = zlib.createInflateRaw();
    const chunks = [];
    let produced = 0;
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      input.destroy();
      inflate.destroy();
      if (error) reject(error instanceof SegaCdHashError ? error : new SegaCdHashError());
      else resolve(value);
    };
    inflate.on('data', (chunk) => {
      const previous = produced;
      produced += chunk.length;
      const wantedStart = Math.max(0, offset - previous);
      const wantedEnd = Math.min(chunk.length, offset + length - previous);
      if (wantedEnd > wantedStart) chunks.push(chunk.subarray(wantedStart, wantedEnd));
      if (produced >= offset + length) finish(null, Buffer.concat(chunks, length));
    });
    input.on('error', finish);
    inflate.on('error', finish);
    inflate.on('end', () => finish(new SegaCdHashError()));
    input.pipe(inflate);
  });
}

function findMember(members, requestedName) {
  const normalized = String(requestedName || '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (members.has(normalized)) return members.get(normalized);
  const lower = normalized.toLowerCase();
  const matches = Array.from(members.values()).filter((member) => member.name.toLowerCase() === lower || member.name.toLowerCase().endsWith(`/${lower}`));
  return matches.length === 1 ? matches[0] : null;
}

function parseFirstDataTrack(cueText) {
  let currentFile = '';
  let selected = null;
  for (const line of String(cueText || '').split(/\r?\n/)) {
    const fileMatch = line.match(/^\s*FILE\s+(?:"([^"]+)"|(\S+))\s+\S+/i);
    if (fileMatch) { currentFile = fileMatch[1] || fileMatch[2] || ''; continue; }
    const trackMatch = line.match(/^\s*TRACK\s+(\d+)\s+(MODE[12]\/\d+|AUDIO)/i);
    if (trackMatch && !selected && !/^AUDIO$/i.test(trackMatch[2])) {
      selected = { file: currentFile, mode: trackMatch[2].toUpperCase(), frames: 0 };
      continue;
    }
    const indexMatch = line.match(/^\s*INDEX\s+01\s+(\d+):(\d+):(\d+)/i);
    if (selected && indexMatch) {
      selected.frames = (Number(indexMatch[1]) * 60 * 75) + (Number(indexMatch[2]) * 75) + Number(indexMatch[3]);
      return selected;
    }
  }
  return selected;
}

function sectorShape(mode) {
  if (mode === 'MODE1/2048') return { bytes: 2048, header: 0 };
  if (mode === 'MODE1/2352') return { bytes: 2352, header: 16 };
  if (mode === 'MODE2/2336') return { bytes: 2336, header: 8 };
  if (mode === 'MODE2/2352') return { bytes: 2352, header: 24 };
  throw new SegaCdHashError();
}

async function hashSegaCdNormalizedZip(zipPath) {
  const inspection = inspectZipMembers(zipPath);
  try {
    const cueMembers = Array.from(inspection.members.values()).filter((member) => /\.cue$/i.test(member.name) && member.bytes <= MAX_CUE_BYTES);
    if (cueMembers.length !== 1) throw new SegaCdHashError();
    const cue = await readMemberRange(zipPath, cueMembers[0], 0, cueMembers[0].bytes);
    const track = parseFirstDataTrack(cue.toString('utf8'));
    const dataMember = track && findMember(inspection.members, track.file);
    if (!track || !dataMember) throw new SegaCdHashError();
    const shape = sectorShape(track.mode);
    const payloadOffset = (track.frames * shape.bytes) + shape.header;
    const header = await readMemberRange(zipPath, dataMember, payloadOffset, 512);
    if (!header.subarray(0, 16).equals(Buffer.from('SEGADISCSYSTEM  ', 'ascii'))) throw new SegaCdHashError();
    return crypto.createHash('md5').update(header).digest('hex');
  } finally {
    fs.closeSync(inspection.descriptor);
  }
}

module.exports = {
  SegaCdHashError,
  hashSegaCdNormalizedZip,
  parseFirstDataTrack,
  sectorShape,
};
