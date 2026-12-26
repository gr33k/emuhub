'use strict';

// 3DS conversion is an explicit admin job. The read-only ROM mount is never
// passed to the decryptor; it receives only a private, verified working copy.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { inspectCIA, inspectNCCH, wrapNCCHAsCCI } = require('./3ds-cia');

const execFileAsync = promisify(execFile);
const TOOL_VERSION = 'aszuraz-3DS-Decrypt-bbe6514f0a575512b8e3d26455b78da32249d5b6-emuhub-namespace-v1';
const CIA_TOOL_VERSION = `${TOOL_VERSION}-single-ncch-cia-v1`;
const NCCH_TOOL_VERSION = `${TOOL_VERSION}-standalone-ncch-v1`;
const DEFAULT_TOOL = path.join(__dirname, 'vendor', '3ds-decrypt', 'decrypt_3ds.py');
const HEADER_BYTES = 0x200;

function error(message, code, status = 409) {
  return Object.assign(new Error(message), { code, status });
}

const GBA_VC_MESSAGE = 'This is a GBA Virtual Console package, which the 3DS browser core cannot run. Use your original GBA ROM in the Game Boy Advance system instead.';

function rejectGbaVirtualConsole(image) {
  if (image.gbaVirtualConsole) throw error(GBA_VC_MESSAGE, 'THREEDS_GBA_VC_UNSUPPORTED');
}

function pathInside(root, candidate) {
  return candidate.startsWith(`${root}${path.sep}`);
}

function resolveSource(romsDir, sourceFile) {
  const relative = String(sourceFile || '').replace(/\\/g, '/');
  const parts = relative.split('/');
  if (!relative || relative.length > 1024 || parts.some(part => !part || part === '.' || part === '..')
    || relative.startsWith('/') || relative.includes('\0') || !/\.(3ds|cci|cia|cxi|app|3dsx)$/i.test(relative)) {
    throw error('Select a supported 3DS game from the scanned library.', 'THREEDS_SOURCE_INVALID', 400);
  }
  const root = fs.realpathSync(path.resolve(romsDir, '3ds'));
  const candidate = path.resolve(root, relative);
  if (!pathInside(root, candidate)) throw error('The game path is outside the 3DS library.', 'THREEDS_SOURCE_INVALID', 400);
  let real;
  try { real = fs.realpathSync(candidate); } catch { throw error('The original game file is missing.', 'THREEDS_SOURCE_MISSING', 404); }
  if (!pathInside(root, real) || !fs.statSync(real).isFile()) {
    throw error('The game path is outside the 3DS library.', 'THREEDS_SOURCE_INVALID', 400);
  }
  return { relative, path: real, stat: fs.statSync(real) };
}

function inspectImage(filePath) {
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size < HEADER_BYTES * 2) throw error('Invalid 3DS image size.', 'THREEDS_IMAGE_INVALID');
  const fd = fs.openSync(filePath, 'r');
  try {
    const ncsd = Buffer.alloc(HEADER_BYTES);
    if (fs.readSync(fd, ncsd, 0, HEADER_BYTES, 0) !== HEADER_BYTES || ncsd.toString('ascii', 0x100, 0x104) !== 'NCSD') {
      throw error('The file is not an NCSD game image.', 'THREEDS_IMAGE_INVALID');
    }
    const sectorSize = 0x200 * (2 ** ncsd[0x18e]);
    if (!Number.isSafeInteger(sectorSize) || sectorSize > 0x100000) throw error('Invalid 3DS sector size.', 'THREEDS_IMAGE_INVALID');
    const partitions = [];
    for (let index = 0; index < 8; index += 1) {
      const offsetUnits = ncsd.readUInt32LE(0x120 + index * 8);
      const lengthUnits = ncsd.readUInt32LE(0x124 + index * 8);
      if (!offsetUnits && !lengthUnits) continue;
      const offset = offsetUnits * sectorSize;
      const length = lengthUnits * sectorSize;
      if (!offsetUnits || !lengthUnits || offset < HEADER_BYTES || offset + length > stat.size || length < HEADER_BYTES) {
        throw error('The NCSD partition map is invalid.', 'THREEDS_IMAGE_INVALID');
      }
      const ncch = Buffer.alloc(HEADER_BYTES);
      if (fs.readSync(fd, ncch, 0, HEADER_BYTES, offset) !== HEADER_BYTES || ncch.toString('ascii', 0x100, 0x104) !== 'NCCH') {
        throw error('The NCCH partition header is invalid.', 'THREEDS_IMAGE_INVALID');
      }
      const decrypted = Boolean(ncch[0x18f] & 0x04);
      const exHeaderLength = ncch.readUInt32LE(0x180);
      let extdataId = '';
      if (decrypted && exHeaderLength > 0) {
        if (exHeaderLength < 0x400 || sectorSize + 0x400 > length) {
          throw error('The decrypted ExHeader has an invalid length.', 'THREEDS_IMAGE_INVALID');
        }
        const exHeader = Buffer.alloc(0x400);
        if (fs.readSync(fd, exHeader, 0, exHeader.length, offset + sectorSize) !== exHeader.length
          || !crypto.createHash('sha256').update(exHeader).digest().equals(ncch.subarray(0x160, 0x180))) {
          throw error('The decrypted ExHeader checksum does not match the title.', 'THREEDS_OUTPUT_INVALID');
        }
        // With extended-save access this field contains accessible save IDs, not an extdata ID.
        if ((exHeader[0x24f] & 0x02) === 0) {
          extdataId = exHeader.readBigUInt64LE(0x230).toString(16).padStart(16, '0');
        }
      }
      partitions.push({ index, offset, length, titleId: ncch.readBigUInt64LE(0x108).toString(16), extdataId, decrypted });
    }
    if (!partitions.length) throw error('The 3DS image has no game partitions.', 'THREEDS_IMAGE_INVALID');
    return { bytes: stat.size, partitions, decrypted: partitions.every(partition => partition.decrypted) };
  } finally { fs.closeSync(fd); }
}

async function sha256(filePath) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath, { highWaterMark: 1024 * 1024 })) hash.update(chunk);
  return hash.digest('hex');
}

function atomicJson(filePath, value) {
  const temp = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(temp, filePath);
}

function create3DSManagedDecryption({ romsDir, configDir, toolPath = DEFAULT_TOOL, python = 'python3', logger = console }) {
  const root = path.resolve(configDir, 'managed', '3ds');
  const manifestDir = path.join(root, 'manifest');
  const outputDir = path.join(root, 'output');
  const workingDir = path.join(root, 'working');
  const jobPath = path.join(root, 'job.json');
  let active = null;

  function ensureDirs() {
    for (const dir of [root, manifestDir, outputDir, workingDir]) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.chmodSync(dir, 0o700);
    }
  }
  function manifestPath(relative) {
    return path.join(manifestDir, `${crypto.createHash('sha256').update(relative).digest('hex')}.json`);
  }
  function toolVersion(relative) {
    if (/\.cia$/i.test(relative)) return CIA_TOOL_VERSION;
    if (/\.(cxi|app)$/i.test(relative)) return NCCH_TOOL_VERSION;
    return TOOL_VERSION;
  }
  function inspectHomebrew(source) {
    const fd = fs.openSync(source.path, 'r');
    try {
      const magic = Buffer.alloc(4);
      if (source.stat.size < 0x20 || fs.readSync(fd, magic, 0, 4, 0) !== 4
        || magic.toString('ascii') !== '3DSX') {
        throw error('This is not a valid 3DSX homebrew file.', 'THREEDS_IMAGE_INVALID');
      }
    } finally { fs.closeSync(fd); }
  }
  function readManifest(source) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath(source.relative), 'utf8'));
      if (manifest.version !== 1 || manifest.relative !== source.relative || manifest.sourceBytes !== source.stat.size
        || manifest.sourceMtimeMs !== source.stat.mtimeMs || !/^[a-f0-9]{64}$/.test(manifest.sourceSha256)
        || !/^[a-f0-9]{64}$/.test(manifest.outputSha256)
        || manifest.tool !== toolVersion(source.relative)) return null;
      const output = path.join(outputDir, `${manifest.sourceSha256}.cci`);
      const stat = fs.lstatSync(output);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== manifest.outputBytes) return null;
      const image = inspectImage(output);
      if (!image.decrypted || image.partitions[0]?.titleId !== manifest.titleId) return null;
      return { manifest, output };
    } catch { return null; }
  }
  function getManagedSource(sourceFile) {
    const source = resolveSource(romsDir, sourceFile);
    if (/\.3dsx$/i.test(source.relative)) {
      inspectHomebrew(source);
      return { sourcePath: source.path, sourceFile: source.relative, original: true };
    }
    if (/\.(cxi|app)$/i.test(source.relative)) {
      rejectGbaVirtualConsole(inspectNCCH(source.path));
      const found = readManifest(source);
      return found ? { sourcePath: found.output, sourceFile: `${path.basename(source.relative, path.extname(source.relative))}.cci`, original: false } : null;
    }
    if (/\.cia$/i.test(source.relative)) {
      rejectGbaVirtualConsole(inspectCIA(source.path));
      const found = readManifest(source);
      return found ? { sourcePath: found.output, sourceFile: `${path.basename(source.relative, '.cia')}.cci`, original: false } : null;
    }
    const image = inspectImage(source.path);
    if (image.decrypted) return { sourcePath: source.path, sourceFile: source.relative, original: true };
    const found = readManifest(source);
    return found ? { sourcePath: found.output, sourceFile: `${path.basename(source.relative, path.extname(source.relative))}.cci`, original: false } : null;
  }
  function getState(sourceFile) {
    const source = resolveSource(romsDir, sourceFile);
    if (/\.3dsx$/i.test(source.relative)) {
      inspectHomebrew(source);
      return { sourceFile: source.relative, state: 'ready', bytes: source.stat.size };
    }
    if (/\.(cxi|app)$/i.test(source.relative)) {
      const image = inspectNCCH(source.path);
      if (image.gbaVirtualConsole) return { sourceFile: source.relative, state: 'unsupported',
        bytes: source.stat.size, titleId: image.titleId, message: GBA_VC_MESSAGE };
      return { sourceFile: source.relative, state: readManifest(source) ? 'converted' : 'package',
        bytes: source.stat.size, titleId: image.titleId };
    }
    if (/\.cia$/i.test(source.relative)) {
      const cia = inspectCIA(source.path);
      if (cia.gbaVirtualConsole) return { sourceFile: source.relative, state: 'unsupported',
        bytes: source.stat.size, titleId: cia.titleId, message: GBA_VC_MESSAGE };
      return {
        sourceFile: source.relative,
        state: readManifest(source) ? 'converted' : 'package',
        bytes: source.stat.size,
        titleId: cia.titleId,
      };
    }
    const image = inspectImage(source.path);
    return {
      sourceFile: source.relative,
      state: image.decrypted ? 'ready' : readManifest(source) ? 'converted' : 'encrypted',
      bytes: source.stat.size,
      titleId: image.partitions[0]?.titleId,
    };
  }
  function getJob() {
    try {
      const saved = JSON.parse(fs.readFileSync(jobPath, 'utf8'));
      if (saved.status === 'running' && !active) return { ...saved, status: 'interrupted' };
      return saved;
    } catch { return { status: 'idle', completed: 0, total: 0 }; }
  }
  function setJob(job) { ensureDirs(); atomicJson(jobPath, { ...job, updatedAt: new Date().toISOString() }); }

  async function convertPackage(source) {
    const isCIA = /\.cia$/i.test(source.relative);
    const packageInfo = isCIA ? inspectCIA(source.path) : inspectNCCH(source.path);
    rejectGbaVirtualConsole(packageInfo);
    if (readManifest(source)) return { sourceFile: source.relative, state: 'converted' };
    ensureDirs();
    const available = Number(fs.statfsSync(root).bavail) * Number(fs.statfsSync(root).bsize);
    if (available < packageInfo.outputBytes * 2 + 256 * 1024 * 1024) {
      throw error('The private NAS storage needs room for the prepared game and a working copy.', 'THREEDS_DISK_FULL', 507);
    }
    const temp = path.join(workingDir, `${crypto.randomUUID()}.cci`);
    try {
      const sourceSha256 = await sha256(source.path);
      await wrapNCCHAsCCI(source.path, temp, packageInfo);
      const sourceAfter = fs.statSync(source.path);
      if (sourceAfter.size !== source.stat.size || sourceAfter.mtimeMs !== source.stat.mtimeMs) {
        throw error('The original package changed during conversion. Try again.', 'THREEDS_SOURCE_CHANGED');
      }
      if (!packageInfo.decrypted) {
        await execFileAsync(python, [toolPath, temp], { timeout: 30 * 60 * 1000, maxBuffer: 1024 * 1024 });
      }
      const after = inspectImage(temp);
      if (!after.decrypted || after.bytes !== packageInfo.outputBytes
        || after.partitions.length !== 1 || after.partitions[0].titleId !== packageInfo.titleId) {
        throw error('The prepared 3DS game failed image validation.', 'THREEDS_OUTPUT_INVALID');
      }
      const outputSha256 = await sha256(temp);
      const output = path.join(outputDir, `${sourceSha256}.cci`);
      fs.renameSync(temp, output);
      fs.chmodSync(output, 0o600);
      atomicJson(manifestPath(source.relative), {
        version: 1, relative: source.relative, sourceSha256, sourceBytes: source.stat.size,
        sourceMtimeMs: source.stat.mtimeMs, outputSha256, outputBytes: after.bytes,
        titleId: packageInfo.titleId, tool: toolVersion(source.relative), convertedAt: new Date().toISOString(),
      });
      return { sourceFile: source.relative, state: 'converted', outputSha256 };
    } finally { try { fs.unlinkSync(temp); } catch {} }
  }

  async function convert(sourceFile) {
    const source = resolveSource(romsDir, sourceFile);
    if (/\.3dsx$/i.test(source.relative)) {
      inspectHomebrew(source);
      return { sourceFile, state: 'ready' };
    }
    if (/\.(cia|cxi|app)$/i.test(source.relative)) return convertPackage(source);
    const before = inspectImage(source.path);
    if (before.decrypted) return { sourceFile, state: 'ready' };
    if (readManifest(source)) return { sourceFile, state: 'converted' };
    ensureDirs();
    const available = Number(fs.statfsSync(root).bavail) * Number(fs.statfsSync(root).bsize);
    if (available < source.stat.size * 2 + 256 * 1024 * 1024) {
      throw error('The private NAS storage needs room for a working copy and the finished copy.', 'THREEDS_DISK_FULL', 507);
    }
    const temp = path.join(workingDir, `${crypto.randomUUID()}.3ds`);
    try {
      await fs.promises.copyFile(source.path, temp, fs.constants.COPYFILE_EXCL);
      const afterStat = fs.statSync(source.path);
      if (afterStat.size !== source.stat.size || afterStat.mtimeMs !== source.stat.mtimeMs || fs.statSync(temp).size !== source.stat.size) {
        throw error('The original changed during copying. Try again.', 'THREEDS_SOURCE_CHANGED');
      }
      const sourceSha256 = await sha256(temp);
      await execFileAsync(python, [toolPath, temp], { timeout: 30 * 60 * 1000, maxBuffer: 1024 * 1024 });
      const after = inspectImage(temp);
      if (!after.decrypted || after.bytes !== before.bytes || after.partitions.length !== before.partitions.length
        || after.partitions.some((partition, index) => partition.titleId !== before.partitions[index].titleId
          || partition.offset !== before.partitions[index].offset || partition.length !== before.partitions[index].length)) {
        throw error('The converter output did not pass 3DS image validation.', 'THREEDS_OUTPUT_INVALID');
      }
      const outputSha256 = await sha256(temp);
      const output = path.join(outputDir, `${sourceSha256}.cci`);
      fs.renameSync(temp, output);
      fs.chmodSync(output, 0o600);
      const manifest = {
        version: 1, relative: source.relative, sourceSha256, sourceBytes: source.stat.size,
        sourceMtimeMs: source.stat.mtimeMs, outputSha256, outputBytes: after.bytes,
        titleId: before.partitions[0].titleId, tool: TOOL_VERSION, convertedAt: new Date().toISOString(),
      };
      atomicJson(manifestPath(source.relative), manifest);
      return { sourceFile, state: 'converted', outputSha256 };
    } finally {
      try { fs.unlinkSync(temp); } catch {}
    }
  }

  function start(files) {
    if (active) throw error('A 3DS conversion is already running.', 'THREEDS_JOB_RUNNING');
    if (!Array.isArray(files) || files.length < 1 || files.length > 256 || files.some(file => typeof file !== 'string')) {
      throw error('Select one or more scanned 3DS games.', 'THREEDS_SELECTION_INVALID', 400);
    }
    const unique = [...new Set(files)];
    unique.forEach(file => resolveSource(romsDir, file));
    const job = { id: crypto.randomUUID(), status: 'running', completed: 0, total: unique.length, current: '', results: [] };
    setJob(job);
    active = (async () => {
      for (const sourceFile of unique) {
        job.current = sourceFile;
        setJob(job);
        try { job.results.push(await convert(sourceFile)); }
        catch (err) {
          logger?.error?.(`[3DS conversion] ${sourceFile}: ${err.code || err.message}`);
          job.results.push({ sourceFile, state: 'failed', code: err.code || 'THREEDS_CONVERSION_FAILED', message: err.message });
        }
        job.completed += 1;
        setJob(job);
      }
      job.current = '';
      job.status = job.results.some(result => result.state === 'failed') ? 'completed-with-errors' : 'completed';
      setJob(job);
    })().finally(() => { active = null; });
    return { id: job.id, status: job.status, total: job.total };
  }
  return { convert, getState, getJob, getManagedSource, start, root };
}

module.exports = { create3DSManagedDecryption, inspectImage, resolveSource, TOOL_VERSION };
