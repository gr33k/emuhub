const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const activeRemuxes = new Map();

function normalizeTargetAspectMilli(value) {
  const source = String(value || '').trim();
  if (!/^\d{3,4}$/.test(source)) return null;
  const parsed = Number.parseInt(source, 10);
  return Number.isInteger(parsed) && parsed >= 500 && parsed <= 3000 ? parsed : null;
}

function targetDimensions(targetAspectMilli) {
  if (!targetAspectMilli) return null;
  const aspect = targetAspectMilli / 1000;
  if (aspect >= 4 / 3) {
    return { width: 640, height: Math.max(2, Math.round((640 / aspect) / 2) * 2) };
  }
  return { width: Math.max(2, Math.round((480 * aspect) / 2) * 2), height: 480 };
}

function resolveWebOsVideoPaths(dataDir, sourceUrl) {
  let pathname = '';
  let targetAspectMilli = null;
  try {
    const parsed = new URL(String(sourceUrl || ''), 'https://emuhub.invalid');
    pathname = parsed.pathname;
    targetAspectMilli = normalizeTargetAspectMilli(parsed.searchParams.get('fit'));
  } catch {
    return null;
  }
  let decoded = '';
  try {
    decoded = decodeURIComponent(pathname).replace(/\\/g, '/');
  } catch {
    return null;
  }
  const match = decoded.match(/^\/data\/([^/]+)\/videos\/(.+\.mp4)$/i);
  if (!match || match[1].startsWith('.') || match[2].split('/').some((part) => !part || part === '..' || part.startsWith('.'))) {
    return null;
  }
  const relativePath = path.join(match[1], 'videos', ...match[2].split('/'));
  const dataRoot = path.resolve(dataDir);
  const sourcePath = path.resolve(dataRoot, relativePath);
  // System-wheel previews need a new square-pixel generation for exact Layout
  // Editor rectangles. Preserve the large, already-warmed per-game v2 cache;
  // those overlays were already physically aligned and invalidating them would
  // reintroduce first-play transcodes across hundreds of games.
  const cacheGeneration = match[1] === 'main'
    ? 'baseline-aac-v3-square-pixels'
    : 'baseline-aac-v2';
  const cacheRoot = path.resolve(dataRoot, '.client-media', 'lg-webos', cacheGeneration);
  const cacheVariant = targetAspectMilli ? `fit-${targetAspectMilli}` : 'source';
  const variantRoot = path.resolve(cacheRoot, cacheVariant);
  const cachePath = path.resolve(variantRoot, relativePath);
  if (!sourcePath.startsWith(`${dataRoot}${path.sep}`) || !cachePath.startsWith(`${variantRoot}${path.sep}`)) {
    return null;
  }
  return { sourcePath, cachePath, targetAspectMilli };
}

function isFreshCache(sourcePath, cachePath) {
  try {
    const sourceStat = fs.statSync(sourcePath);
    const cacheStat = fs.statSync(cachePath);
    return sourceStat.isFile() && sourceStat.size >= 256
      && cacheStat.isFile() && cacheStat.size >= 256
      && cacheStat.mtimeMs >= sourceStat.mtimeMs;
  } catch {
    return false;
  }
}

function buildVideoFilter(targetAspectMilli) {
  const dimensions = targetDimensions(normalizeTargetAspectMilli(targetAspectMilli));
  if (!dimensions) {
    return "scale='min(1280,iw)':-2:force_original_aspect_ratio=decrease";
  }
  // The LG hardware plane honors sample-aspect metadata even when CSS uses
  // object-fit: fill. Force square pixels so the encoded display aspect is the
  // exact Layout Editor rectangle and the TV cannot add its own side bars.
  return `scale=${dimensions.width}:${dimensions.height},setsar=1`;
}

function runFastStartRemux(sourcePath, cachePath, options = {}) {
  const ffmpegBin = options.ffmpegBin || process.env.FFMPEG_BIN || 'ffmpeg';
  const timeoutMs = options.timeoutMs || 120000;
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  const temporaryPath = `${cachePath}.${process.pid}.${Date.now()}.tmp.mp4`;
  const videoFilter = buildVideoFilter(options.targetAspectMilli);
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegBin, [
      '-nostdin',
      '-hide_banner',
      '-loglevel', 'error',
      '-y',
      '-i', sourcePath,
      '-map', '0:v:0',
      '-map', '0:a:0?',
      '-map_metadata', '-1',
      '-vf', videoFilter,
      '-c:v', 'libx264',
      '-profile:v', 'baseline',
      '-level:v', '3.0',
      '-preset', 'veryfast',
      '-crf', '27',
      '-maxrate', '2500k',
      '-bufsize', '5000k',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '96k',
      '-ac', '2',
      '-ar', '44100',
      '-movflags', '+faststart',
      temporaryPath,
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, timeoutMs);
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 4000) stderr += String(chunk);
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      try { fs.rmSync(temporaryPath, { force: true }); } catch {}
      reject(error);
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code !== 0) {
        try { fs.rmSync(temporaryPath, { force: true }); } catch {}
        reject(new Error(`ffmpeg LG compatibility transcode failed (${signal || code}): ${stderr.slice(-1000)}`));
        return;
      }
      try {
        fs.renameSync(temporaryPath, cachePath);
        resolve(cachePath);
      } catch (error) {
        try { fs.rmSync(temporaryPath, { force: true }); } catch {}
        reject(error);
      }
    });
  });
}

async function ensureWebOsFastStartVideo(dataDir, sourceUrl, options = {}) {
  const resolved = resolveWebOsVideoPaths(dataDir, sourceUrl);
  if (!resolved) {
    const error = new Error('Invalid LG webOS video source');
    error.statusCode = 400;
    throw error;
  }
  if (!fs.existsSync(resolved.sourcePath)) {
    const error = new Error('LG webOS video source not found');
    error.statusCode = 404;
    throw error;
  }
  if (isFreshCache(resolved.sourcePath, resolved.cachePath)) return resolved.cachePath;
  if (!activeRemuxes.has(resolved.cachePath)) {
    const remux = runFastStartRemux(resolved.sourcePath, resolved.cachePath, {
      ...options,
      targetAspectMilli: resolved.targetAspectMilli,
    })
      .finally(() => activeRemuxes.delete(resolved.cachePath));
    activeRemuxes.set(resolved.cachePath, remux);
  }
  return activeRemuxes.get(resolved.cachePath);
}

module.exports = {
  buildVideoFilter,
  ensureWebOsFastStartVideo,
  isFreshCache,
  normalizeTargetAspectMilli,
  resolveWebOsVideoPaths,
  runFastStartRemux,
  targetDimensions,
};
