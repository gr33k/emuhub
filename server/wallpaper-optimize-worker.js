#!/usr/bin/env node

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { isEfficientBrowserVideo } = require('./media-video-policy');

const DATA_DIR = process.env.EMUHUB_DATA_DIR || '/data';
const MANIFEST_PATH = path.join(DATA_DIR, '.theme-media-optimization-manifest.json');
const ALL_MEDIA_MANIFEST_PATH = path.join(DATA_DIR, '.media-optimization-manifest.jsonl');
const OPTIMIZER_ENV = { ...process.env, OMP_NUM_THREADS: '2', RAYON_NUM_THREADS: '2' };

let cancelRequested = false;

function ensureDirectory(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function isNonEmptyFile(filePath, minBytes = 64) {
  try {
    return fs.statSync(filePath).isFile() && fs.statSync(filePath).size >= minBytes;
  } catch {
    return false;
  }
}

function detectExtFromBytes(buffer) {
  if (!buffer || buffer.length < 12) return '';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return '.png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return '.jpg';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return '.webp';
  if ((buffer[0] === 0x47) && (buffer[1] === 0x49) && (buffer[2] === 0x46)) return '.gif';
  if ((buffer[0] === 0x42) && (buffer[1] === 0x4d)) return '.bmp';
  return '';
}

function resolveOptionalCommandBinary(command) {
  const candidates = ['/usr/bin', '/usr/local/bin', '/opt/homebrew/bin'];
  for (const dir of candidates) {
    const full = path.join(dir, command);
    if (fs.existsSync(full)) return full;
  }
  return command;
}

const PNGQUANT_BIN = resolveOptionalCommandBinary('pngquant');
const FFMPEG_BIN = resolveOptionalCommandBinary('ffmpeg');
const FFPROBE_BIN = resolveOptionalCommandBinary('ffprobe');

function isVideoAlreadyEfficient(filePath) {
  if (!fs.existsSync(FFPROBE_BIN)) return false;
  try {
    const output = execFileSync(FFPROBE_BIN, [
      '-v', 'error', '-show_streams', '-show_format', '-of', 'json', filePath,
    ], { encoding: 'utf8', timeout: 10000, maxBuffer: 128 * 1024 });
    return isEfficientBrowserVideo(JSON.parse(output));
  } catch {
    return false;
  }
}

function pngQualityForFolder(folder) {
  if (folder === 'logos') return '65-90';
  if (folder.startsWith('corners')) return '60-88';
  return '55-82';
}

function optimizePngFileInPlace(filePath, folder = 'backgrounds') {
  if (!fs.existsSync(PNGQUANT_BIN) || !isNonEmptyFile(filePath, 64)) return false;
  const tempPath = `${filePath}.opt.png`;
  try {
    execFileSync(PNGQUANT_BIN, [
      '--strip',
      '--skip-if-larger',
      '--output', tempPath,
      '--quality', pngQualityForFolder(folder),
      filePath,
    ], { stdio: 'ignore', env: OPTIMIZER_ENV, timeout: 180000 });
    if (!isNonEmptyFile(tempPath, 64)
      || detectExtFromBytes(fs.readFileSync(tempPath)) !== '.png'
      || fs.statSync(tempPath).size >= fs.statSync(filePath).size) return false;
    fs.renameSync(tempPath, filePath);
    return true;
  } catch {
    return false;
  } finally {
    try { fs.unlinkSync(tempPath); } catch {}
  }
}

function transcodeImageFileToPng(sourcePath, destPath) {
  if (!fs.existsSync(FFMPEG_BIN)) return false;
  try {
    ensureDirectory(path.dirname(destPath));
    execFileSync(FFMPEG_BIN, [
      '-y', '-nostdin', '-loglevel', 'error', '-threads', '2',
      '-i', sourcePath,
      '-frames:v', '1',
      '-map_metadata', '-1',
      destPath,
    ], { stdio: 'ignore', env: OPTIMIZER_ENV, timeout: 180000 });
    return isNonEmptyFile(destPath, 64);
  } catch {
    try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch {}
    return false;
  }
}

function optimizeImageFileInPlace(filePath, folder = 'backgrounds') {
  if (!isNonEmptyFile(filePath, 64)) return false;
  const actualExt = detectExtFromBytes(fs.readFileSync(filePath));
  if (actualExt === '.png') {
    return optimizePngFileInPlace(filePath, folder);
  }
  if (['.jpg', '.jpeg', '.webp', '.gif', '.bmp'].includes(actualExt || '') && path.extname(filePath).toLowerCase() === '.png') {
    const tmpPath = `${filePath}.normalized.png`;
    if (!transcodeImageFileToPng(filePath, tmpPath)) return false;
    fs.renameSync(tmpPath, filePath);
    optimizePngFileInPlace(filePath, folder);
    return true;
  }
  return false;
}

function cleanupInvalidAsset(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (!isNonEmptyFile(filePath, ext === '.mp4' ? 10240 : 64)) return false;
  if (ext === '.mp4') {
    const header = Buffer.alloc(12);
    const fd = fs.openSync(filePath, 'r');
    try { fs.readSync(fd, header, 0, header.length, 0); } finally { fs.closeSync(fd); }
    return header.toString('ascii', 4, 8) === 'ftyp';
  }
  const actualExt = detectExtFromBytes(fs.readFileSync(filePath));
  return ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'].includes(actualExt || '');
}

function optimizeVideoFileInPlace(filePath) {
  if (!fs.existsSync(FFMPEG_BIN) || !cleanupInvalidAsset(filePath)) return false;
  if (isVideoAlreadyEfficient(filePath)) return false;
  const originalSize = fs.statSync(filePath).size;
  const tempPath = `${filePath}.opt.mp4`;
  try {
    execFileSync(FFMPEG_BIN, [
      '-y', '-nostdin', '-loglevel', 'error', '-filter_threads', '2',
      '-i', filePath, '-map_metadata', '-1', '-movflags', '+faststart',
      '-pix_fmt', 'yuv420p',
      '-vf', "scale='min(1280,iw)':-2:force_original_aspect_ratio=decrease",
      '-c:v', 'libx264', '-threads:v', '2', '-preset', 'veryfast',
      '-crf', '30', '-maxrate', '2500k', '-bufsize', '5000k',
      '-c:a', 'aac', '-b:a', '96k', tempPath,
    ], { stdio: 'ignore', env: OPTIMIZER_ENV, timeout: 180000 });
    if (!cleanupInvalidAsset(tempPath) || fs.statSync(tempPath).size > originalSize * 0.98) return false;
    fs.renameSync(tempPath, filePath);
    return true;
  } catch {
    return false;
  } finally {
    try { fs.unlinkSync(tempPath); } catch {}
  }
}

function loadManifest(manifestPath) {
  try {
    if (fs.existsSync(manifestPath)) {
      if (manifestPath.endsWith('.jsonl')) {
        const entries = {};
        for (const line of fs.readFileSync(manifestPath, 'utf8').split('\n')) {
          if (!line) continue;
          try {
            const record = JSON.parse(line);
            if (typeof record.filePath === 'string' && record.fingerprint) {
              entries[record.filePath] = record.fingerprint;
            }
          } catch {}
        }
        return entries;
      }
      return JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) || {};
    }
  } catch {}
  return {};
}

function saveManifest(manifest, manifestPath, pending = []) {
  try {
    ensureDirectory(path.dirname(manifestPath));
    if (manifestPath.endsWith('.jsonl')) {
      if (pending.length) {
        fs.appendFileSync(manifestPath, `${pending.map((entry) => JSON.stringify(entry)).join('\n')}\n`);
        pending.length = 0;
      }
      return;
    }
    const tempPath = `${manifestPath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(manifest));
    fs.renameSync(tempPath, manifestPath);
  } catch {}
}

function getFingerprint(filePath) {
  const stat = fs.statSync(filePath);
  return {
    size: stat.size,
    mtimeMs: Math.floor(stat.mtimeMs),
  };
}

function fingerprintMatches(manifest, filePath) {
  try {
    const entry = manifest[path.normalize(filePath)];
    if (!entry || !fs.existsSync(filePath)) return false;
    const current = getFingerprint(filePath);
    return Number(entry.size) === Number(current.size) && Number(entry.mtimeMs) === Number(current.mtimeMs);
  } catch {
    return false;
  }
}

function writeFingerprint(manifest, filePath, extra = {}) {
  if (!fs.existsSync(filePath)) return;
  manifest[path.normalize(filePath)] = {
    ...getFingerprint(filePath),
    optimizedAt: new Date().toISOString(),
    ...extra,
  };
}

function collectTargets(mode = 'wallpapers') {
  const results = [];
  const seen = new Set();

  const addFile = (filePath) => {
    if (!filePath || !fs.existsSync(filePath)) return;
    const normalized = path.normalize(filePath);
    const filename = path.basename(normalized);
    if (filename.startsWith('.') || /\.opt(?:\.|$)|\.normalized\./i.test(filename)) return;
    if (!['.png', '.mp4'].includes(path.extname(normalized).toLowerCase())) return;
    if (seen.has(normalized)) return;
    try {
      if (!fs.statSync(normalized).isFile()) return;
    } catch {
      return;
    }
    seen.add(normalized);
    results.push(normalized);
  };

  const folders = mode === 'all'
    ? ['backgrounds', 'logos', 'corners', 'corners-2d', 'corners-3d', 'videos']
    : ['backgrounds'];
  const roots = [
    path.join(DATA_DIR, 'scraped', 'main'),
    path.join(DATA_DIR, 'uploaded', 'main'),
    path.join(DATA_DIR, 'main'),
  ];

  for (const entry of fs.readdirSync(DATA_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (['main', 'scraped', 'uploaded'].includes(entry.name)) continue;
    if (entry.name.startsWith('.')) continue;
    roots.push(path.join(DATA_DIR, entry.name));
  }

  for (const root of roots) {
    for (const folder of folders) {
      const dir = path.join(root, folder);
      if (!fs.existsSync(dir)) continue;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isFile()) addFile(path.join(dir, entry.name));
      }
    }
  }

  return results;
}

function inventoryTargets(targets, manifest) {
  const inventory = {
    checkedAt: new Date().toISOString(),
    totalFiles: 0,
    totalBytes: 0,
    verifiedFiles: 0,
    verifiedBytes: 0,
    newFiles: 0,
    newBytes: 0,
    changedFiles: 0,
    changedBytes: 0,
  };
  for (const filePath of targets) {
    if (cancelRequested) break;
    try {
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) continue;
      inventory.totalFiles += 1;
      inventory.totalBytes += stat.size;
      const prior = manifest[path.normalize(filePath)];
      if (!prior) {
        inventory.newFiles += 1;
        inventory.newBytes += stat.size;
      } else if (Number(prior.size) === stat.size && Number(prior.mtimeMs) === Math.floor(stat.mtimeMs)) {
        inventory.verifiedFiles += 1;
        inventory.verifiedBytes += stat.size;
      } else {
        inventory.changedFiles += 1;
        inventory.changedBytes += stat.size;
      }
    } catch {}
  }
  return inventory;
}

function runInventory() {
  try { os.setPriority(10); } catch {}
  try {
    const manifest = loadManifest(ALL_MEDIA_MANIFEST_PATH);
    const inventory = inventoryTargets(collectTargets('all'), manifest);
    send({ type: 'inventory', inventory });
    process.exit(0);
  } catch (err) {
    send({ type: 'error', error: err.message });
    process.exit(1);
  }
}

function send(message) {
  if (typeof process.send === 'function') {
    process.send(message);
  }
}

function run(mode = 'wallpapers') {
  try { os.setPriority(10); } catch {}
  const manifestPath = mode === 'all' ? ALL_MEDIA_MANIFEST_PATH : MANIFEST_PATH;
  const manifest = loadManifest(manifestPath);
  const pendingFingerprints = [];
  const targets = collectTargets(mode);
  const label = mode === 'all' ? 'Media' : 'Wallpaper';
  const summary = {
    scanned: 0,
    optimized: 0,
    unchanged: 0,
    alreadyVerified: 0,
    missing: 0,
    invalid: 0,
    errors: 0,
    bytesBefore: 0,
    bytesAfter: 0,
    bytesSaved: 0,
  };

  send({ type: 'started', total: targets.length, current: '' });
  send({ type: 'log', level: 'info', message: `Starting ${label.toLowerCase()} optimization backfill for ${targets.length} file(s)` });

  for (let index = 0; index < targets.length; index += 1) {
    const filePath = targets[index];
    const current = path.relative(DATA_DIR, filePath) || path.basename(filePath);

    if (cancelRequested) {
      summary.bytesSaved = Math.max(0, summary.bytesBefore - summary.bytesAfter);
      saveManifest(manifest, manifestPath, pendingFingerprints);
      send({
        type: 'cancelled',
        completed: index,
        summary,
        revision: String(Date.now()),
        userMessage: `${label} optimization cancelled.`,
      });
      process.exit(0);
    }

    try {
      if (!fs.existsSync(filePath)) {
        summary.missing += 1;
      } else if (fingerprintMatches(manifest, filePath)) {
        summary.alreadyVerified += 1;
      } else if (!cleanupInvalidAsset(filePath)) {
        summary.invalid += 1;
      } else {
        const beforeSize = fs.statSync(filePath).size;
        summary.scanned += 1;
        summary.bytesBefore += beforeSize;
        const changed = path.extname(filePath).toLowerCase() === '.mp4'
          ? optimizeVideoFileInPlace(filePath)
          : optimizeImageFileInPlace(filePath, path.basename(path.dirname(filePath)));
        const afterSize = fs.existsSync(filePath) ? fs.statSync(filePath).size : beforeSize;
        summary.bytesAfter += afterSize;
        if (changed) summary.optimized += 1;
        else summary.unchanged += 1;
        writeFingerprint(manifest, filePath, {
          changed,
          bytesBefore: beforeSize,
          bytesAfter: afterSize,
        });
        if (mode === 'all') {
          const normalized = path.normalize(filePath);
          pendingFingerprints.push({ filePath: normalized, fingerprint: manifest[normalized] });
        }
      }
    } catch (err) {
      summary.errors += 1;
      send({ type: 'log', level: 'warn', message: `Failed: ${current} — ${err.message}` });
    }

    summary.bytesSaved = Math.max(0, summary.bytesBefore - summary.bytesAfter);
    if ((index + 1) % 25 === 0 || index + 1 === targets.length) {
      send({
        type: 'log',
        level: 'info',
        message: `Progress ${index + 1}/${targets.length} — optimized ${summary.optimized}, already verified ${summary.alreadyVerified}, unchanged ${summary.unchanged}`,
      });
      saveManifest(manifest, manifestPath, pendingFingerprints);
    }
    if (mode !== 'all' || (index + 1) % 10 === 0 || index + 1 === targets.length) {
      send({
        type: 'progress',
        current,
        completed: index + 1,
        summary,
        revision: String(Date.now()),
      });
    }
  }

  summary.bytesSaved = Math.max(0, summary.bytesBefore - summary.bytesAfter);
  saveManifest(manifest, manifestPath, pendingFingerprints);
  send({
    type: 'done',
    completed: targets.length,
    summary,
    inventory: mode === 'all' ? inventoryTargets(targets, manifest) : null,
    revision: String(Date.now()),
    userMessage: `Optimized ${summary.optimized} ${label.toLowerCase()} file(s), skipped ${summary.alreadyVerified} already-verified file(s), saved ${(summary.bytesSaved / (1024 * 1024)).toFixed(1)} MB.`,
  });
  process.exit(0);
}

process.on('message', (message) => {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'cancel') {
    cancelRequested = true;
    return;
  }
  if (message.type === 'start') {
    if (message.mode === 'inventory') runInventory();
    else run(message.mode === 'all' ? 'all' : 'wallpapers');
  }
});
