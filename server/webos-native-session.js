'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const express = require('express');
const { pipeline } = require('stream/promises');
const { synthesizeIOSSegaCDCloneCDCue } = require('./ios-segacd-clonecd');

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const SAFE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.+-]{0,127}$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const ALLOWED_PROFILES = new Set([
  'default',
  'pixel-2d',
  'gameboy-dmg',
  'modern-3d',
  'computer',
  'arcade',
]);
const AUDIO_PACED_VIDEO_PROFILES = new Set([
  'pixel-2d',
  'gameboy-dmg',
  'arcade',
  'computer',
]);
const MODERN_CONSOLE_KEYBOARD_SYSTEMS = new Set(['gamecube', 'psp', 'wii']);
const MODERN_CONSOLE_KEYBOARD_BINDINGS = Object.freeze([
  'input_player1_b = "z"',
  'input_player1_y = "a"',
  'input_player1_a = "x"',
  'input_player1_x = "s"',
  'input_player1_l = "q"',
  'input_player1_r = "w"',
  'input_player1_l2 = "e"',
  'input_player1_r2 = "r"',
  'input_player1_l3 = "t"',
  'input_player1_r3 = "y"',
  'input_player1_l_x_plus = "right"',
  'input_player1_l_x_minus = "left"',
  'input_player1_l_y_plus = "down"',
  'input_player1_l_y_minus = "up"',
  'input_player1_r_x_plus = "l"',
  'input_player1_r_x_minus = "j"',
  'input_player1_r_y_plus = "k"',
  'input_player1_r_y_minus = "i"',
]);
const ARCHIVE_EXTENSIONS = new Set(['.7z', '.rar', '.zip']);
const EXTRACTED_DISC_SYSTEMS = new Set([
  '3do',
  'cdi',
  'dreamcast',
  'neocd',
  'pcecd',
  'pcfx',
  'psx',
  'segaCD',
  'segaSaturn',
]);
const DIRECT_DISC_DESCRIPTOR_EXTENSIONS = new Set([
  '.ccd',
  '.cue',
  '.gdi',
  '.m3u',
  '.toc',
]);
const SYSTEM_ARCHIVE_LAUNCH_EXTENSIONS = Object.freeze({
  arduboy: ['.hex', '.arduboy'],
  nds: ['.nds', '.dsi'],
  wolf3d: ['.wl6', '.wl1', '.sod', '.sdm', '.n3d'],
  x1: ['.m3u', '.d88', '.88d', '.2d', '.2hd', '.t88', '.tap', '.dx1', '.tfd'],
});
const CONTEXT_TREE_SYSTEMS = new Set(['quake', 'quake2']);
const MAX_DIRECT_DISC_FILES = 256;
const MAX_DISC_DESCRIPTOR_BYTES = 1024 * 1024;
const MAX_CONTEXT_TREE_FILES = 1024;
const DISC_LAUNCH_EXTENSIONS = Object.freeze({
  '3do': ['.cue', '.chd', '.iso'],
  cdi: ['.chd', '.cue', '.iso'],
  dreamcast: ['.m3u', '.chd', '.gdi', '.cdi', '.cue'],
  neocd: ['.m3u', '.chd', '.cue', '.ccd', '.toc', '.iso'],
  pcecd: ['.m3u', '.chd', '.cue', '.ccd', '.toc', '.iso'],
  pcfx: ['.m3u', '.chd', '.cue', '.ccd', '.toc', '.iso'],
  psx: ['.m3u', '.chd', '.cue', '.ccd', '.pbp'],
  segaCD: ['.m3u', '.chd', '.cue', '.ccd', '.toc', '.iso'],
  segaSaturn: ['.m3u', '.chd', '.cue', '.ccd', '.toc'],
});
const CONTENT_BUNDLE_SUFFIX = '.emuhub-content.tar.gz';
const DEFAULT_MAX_CONTENT_BYTES = 512 * 1024 * 1024;
const MAX_EXTERNAL_CONTENT_BYTES = 8 * 1024 * 1024 * 1024;
const DOLPHIN_RANGE_EXTENSIONS = new Set(['.gcz', '.rvz']);
const FLYCAST_RANGE_EXTENSIONS = new Set(['.chd']);
const PCSX2_RANGE_EXTENSIONS = new Set(['.chd', '.cso', '.iso', '.isz']);
const PPSSPP_RANGE_EXTENSIONS = new Set(['.iso', '.cso']);
const PPSSPP_RANGE_MIN_BYTES = 256 * 1024 * 1024;
const DEFAULT_SESSION_TTL_MS = 10 * 60 * 60 * 1000;
const MAX_SAVE_UPLOAD_BYTES = 64 * 1024 * 1024;
const MAX_NATIVE_CHEATS = 256;
const MAX_NATIVE_CHEAT_FILE_BYTES = 512 * 1024;
const WEBOS_NATIVE_APP_ROOT =
  '/media/developer/apps/usr/palm/applications/com.retroarch.webos';
const NATIVE_CORE_OPTION_DEFAULTS = Object.freeze({
  flycast: Object.freeze({
    // Flycast timing changes can abort RetroArch's PulseAudio stream on webOS.
    reicast_threaded_rendering: 'disabled',
  }),
  dolphin: Object.freeze({
    dolphin_anti_aliasing: '0',
    dolphin_aspect_ratio: '0',
    dolphin_defer_efb_copies: 'disabled',
    dolphin_dsp_hle: 'enabled',
    dolphin_dsp_jit: 'enabled',
    dolphin_early_xfb_output: 'disabled',
    dolphin_efb_access_enable: 'disabled',
    dolphin_efb_scale: '1',
    dolphin_efb_scaled_copy: 'disabled',
    dolphin_efb_to_texture: 'enabled',
    dolphin_fast_depth_calculation: 'enabled',
    dolphin_fast_texture_sampling: 'enabled',
    dolphin_fastmem: 'enabled',
    dolphin_fastmem_arena: 'enabled',
    dolphin_force_progressive: 'enabled',
    // Dolphin exposes this key as Dual Core Mode.
    dolphin_main_cpu_thread: 'enabled',
    dolphin_immediate_xfb: 'disabled',
    dolphin_max_anisotropy: '0',
    dolphin_pixel_lighting: 'disabled',
    dolphin_shader_compilation_mode: '0',
    dolphin_skip_dupe_frames: 'disabled',
    dolphin_texture_cache_accuracy: '128',
    dolphin_wait_for_shaders: 'disabled',
    dolphin_vi_skip: 'disabled',
    dolphin_widescreen_hack: 'disabled',
    dolphin_xfb_to_texture_enable: 'enabled',
  }),
  ppsspp: Object.freeze({
    ppsspp_auto_frameskip: 'disabled',
    ppsspp_cheats: 'disabled',
    ppsspp_cpu_core: 'jit',
    ppsspp_fast_memory: 'enabled',
    ppsspp_frameskip: '0',
    ppsspp_internal_resolution: '480x272',
    ppsspp_texture_anisotropic_filtering: 'off',
    ppsspp_texture_deposterize: 'disabled',
    ppsspp_texture_filtering: 'auto',
    ppsspp_texture_scaling_level: '0',
  }),
  pcsx2: Object.freeze({
    pcsx2_bios: 'scph39001.bin',
    pcsx2_fastboot: 'enabled',
    pcsx2_fastcdvd: 'enabled',
    pcsx2_fastmem: 'enabled',
    pcsx2_mtvu: 'enabled',
    pcsx2_upscale_multiplier: '1x (Native)',
  }),
});
const PSP_RENDER_RESOLUTIONS = Object.freeze({
  performance: '480x272',
  balanced: '960x544',
  quality: '1440x816',
});
const DOLPHIN_EFB_SCALES = Object.freeze({
  performance: '1',
  balanced: '2',
  quality: '3',
});
const DREAMCAST_RENDER_RESOLUTIONS = Object.freeze({
  performance: '960x720',
  balanced: '1280x960',
  quality: '1440x1080',
});
const NATIVE_SHADER_PRESETS = Object.freeze({
  'crt-aperture': 'crt/crt-aperture.glslp',
  'crt-aperture.glslp': 'crt/crt-aperture.glslp',
  'crt-easymode': 'crt/crt-easymode.glslp',
  'crt-easymode.glslp': 'crt/crt-easymode.glslp',
  'soft-crt': 'crt/crt-easymode.glslp',
  'crt-geom': 'crt/crt-geom.glslp',
  'crt-geom.glslp': 'crt/crt-geom.glslp',
  'gb-dot-matrix-dmg.glslp': '../gb-dot-matrix/gb-dot-matrix-DMG.glslp',
  'lcd-grid-v2': 'handheld/lcd-grid-v2.glslp',
  'lcd-grid-v2.glslp': 'handheld/lcd-grid-v2.glslp',
  'lcd-shader': 'handheld/lcd-shader.glslp',
  'lcd-shader.glslp': 'handheld/lcd-shader.glslp',
  'lcd-shader-gba-color.glslp': 'handheld/lcd-shader-gba-color.glslp',
  'lcd-shader-gbc-color.glslp': 'handheld/lcd-shader-gbc-color.glslp',
  'lcd-shader-nds-color.glslp': 'handheld/lcd-shader-nds-color.glslp',
  'lcd-shader-psp-color.glslp': 'handheld/lcd-shader-psp-color.glslp',
  'lcd-shader-vba-color.glslp': 'handheld/lcd-shader-vba-color.glslp',
  'zfast-lcd': 'handheld/zfast-lcd.glslp',
  'zfast-lcd.glslp': 'handheld/zfast-lcd.glslp',
});

class WebOsNativeSessionError extends Error {
  constructor(message, code, status = 400) {
    super(message);
    this.name = 'WebOsNativeSessionError';
    this.code = code;
    this.status = status;
  }
}

function readDiscDescriptor(descriptorPath) {
  const stat = fs.lstatSync(descriptorPath);
  if (stat.size > MAX_DISC_DESCRIPTOR_BYTES) {
    throw new WebOsNativeSessionError(
      'The native disc descriptor is too large',
      'WEBOS_NATIVE_DISC_DESCRIPTOR_INVALID',
      409,
    );
  }
  return fs.readFileSync(descriptorPath, 'utf8');
}

function quotedOrBareReference(line, keywords) {
  const match = String(line || '').match(
    new RegExp(`^\\s*(?:${keywords.join('|')})\\s+(?:"([^"]+)"|(\\S+))`, 'i'),
  );
  return String(match?.[1] || match?.[2] || '').trim();
}

function cueReferences(descriptorPath) {
  return readDiscDescriptor(descriptorPath)
    .split(/\r?\n/)
    .map((line) => quotedOrBareReference(line, ['FILE', 'AUDIOFILE', 'DATAFILE']))
    .filter(Boolean);
}

function normalizeExtractedCueReferences(descriptorPath, contentRoot) {
  const descriptorDirectory = path.dirname(descriptorPath);
  const filesByCaseInsensitivePath = new Map();
  for (const filePath of listRegularFiles(contentRoot)) {
    const relativePath = path.relative(contentRoot, filePath).split(path.sep).join('/');
    const key = relativePath.toLowerCase();
    const matches = filesByCaseInsensitivePath.get(key) || [];
    matches.push(relativePath);
    filesByCaseInsensitivePath.set(key, matches);
  }

  const original = readDiscDescriptor(descriptorPath);
  const normalized = original.split(/(\r?\n)/).map((line) => {
    if (/^\r?\n$/.test(line)) return line;
    const match = line.match(
      /^(\s*(?:FILE|AUDIOFILE|DATAFILE)\s+)(?:"([^"]+)"|(\S+))(.*)$/i,
    );
    if (!match) return line;
    const rawReference = String(match[2] || match[3] || '').trim().replace(/\\/g, '/');
    if (
      !rawReference
      || rawReference.includes('\0')
      || path.posix.isAbsolute(rawReference)
      || /^[A-Za-z]:\//.test(rawReference)
      || rawReference.split('/').includes('..')
    ) {
      throw new WebOsNativeSessionError(
        'The native disc descriptor contains an unsafe path',
        'WEBOS_NATIVE_DISC_DESCRIPTOR_UNSAFE',
        409,
      );
    }
    const descriptorRelativeDirectory = path.relative(
      contentRoot,
      descriptorDirectory,
    ).split(path.sep).join('/');
    const referencedRelativePath = path.posix.normalize(path.posix.join(
      descriptorRelativeDirectory === '.' ? '' : descriptorRelativeDirectory,
      rawReference,
    ));
    const matches = filesByCaseInsensitivePath.get(referencedRelativePath.toLowerCase()) || [];
    if (matches.length !== 1) {
      throw new WebOsNativeSessionError(
        `Native disc companion is missing or ambiguous: ${path.basename(rawReference)}`,
        'WEBOS_NATIVE_DISC_COMPANION_NOT_FOUND',
        409,
      );
    }
    const correctedReference = path.posix.relative(
      descriptorRelativeDirectory === '.' ? '' : descriptorRelativeDirectory,
      matches[0],
    );
    return `${match[1]}"${correctedReference}"${match[4]}`;
  }).join('');
  if (normalized !== original) fs.writeFileSync(descriptorPath, normalized, { mode: 0o600 });
}

function m3uReferences(descriptorPath) {
  return readDiscDescriptor(descriptorPath)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
}

function gdiReferences(descriptorPath) {
  const lines = readDiscDescriptor(descriptorPath)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
  if (!/^\d+$/.test(lines[0] || '')) return [];
  return lines.slice(1).map((line) => {
    const match = line.match(
      /^\d+\s+\d+\s+\d+\s+\d+\s+(?:"([^"]+)"|(.+?))\s+\d+\s*$/,
    );
    return String(match?.[1] || match?.[2] || '').trim();
  }).filter(Boolean);
}

function collectDirectDiscFiles(sourcePath) {
  const rootPath = path.dirname(sourcePath);
  const realRootPath = fs.realpathSync(rootPath);
  const collected = new Map();
  const visitedDescriptors = new Set();

  function unsafeDescriptor(message = 'The native disc descriptor contains an unsafe path') {
    throw new WebOsNativeSessionError(
      message,
      'WEBOS_NATIVE_DISC_DESCRIPTOR_UNSAFE',
      409,
    );
  }

  function resolveReference(descriptorPath, reference, { required = true } = {}) {
    const raw = String(reference || '').trim();
    const forward = raw.replace(/\\/g, '/');
    if (
      !forward
      || forward.includes('\0')
      || path.posix.isAbsolute(forward)
      || /^[A-Za-z]:\//.test(forward)
      || forward.split('/').includes('..')
    ) {
      unsafeDescriptor();
    }
    const normalized = path.posix.normalize(forward).replace(/^\.\/+/, '');
    if (!normalized || normalized === '.' || normalized.split('/').includes('..')) {
      unsafeDescriptor();
    }
    const candidatePath = path.resolve(
      path.dirname(descriptorPath),
      ...normalized.split('/'),
    );
    if (!isPathInside(rootPath, candidatePath)) unsafeDescriptor();

    let stat;
    try {
      stat = fs.lstatSync(candidatePath);
    } catch {
      if (!required) return null;
      throw new WebOsNativeSessionError(
        `Native disc companion is missing: ${path.basename(candidatePath)}`,
        'WEBOS_NATIVE_DISC_COMPANION_NOT_FOUND',
        409,
      );
    }
    if (!stat.isFile() || stat.isSymbolicLink()) unsafeDescriptor(
      'Native disc companions must be regular files',
    );
    const realCandidatePath = fs.realpathSync(candidatePath);
    if (!isPathInside(realRootPath, realCandidatePath)) unsafeDescriptor();
    const relativePath = path.relative(rootPath, candidatePath).split(path.sep).join('/');
    if (!relativePath || relativePath.split('/').includes('..')) unsafeDescriptor();
    const existing = collected.get(relativePath);
    if (existing && existing.sourcePath !== candidatePath) unsafeDescriptor(
      'Native disc descriptor paths collide',
    );
    collected.set(relativePath, { relativePath, sourcePath: candidatePath, stat });
    if (collected.size > MAX_DIRECT_DISC_FILES) {
      throw new WebOsNativeSessionError(
        'The native disc descriptor references too many files',
        'WEBOS_NATIVE_DISC_DESCRIPTOR_INVALID',
        409,
      );
    }
    return { relativePath, sourcePath: candidatePath, stat };
  }

  function collectDescriptor(descriptorPath) {
    const relativeDescriptor = path.relative(rootPath, descriptorPath).split(path.sep).join('/');
    if (visitedDescriptors.has(relativeDescriptor)) return;
    visitedDescriptors.add(relativeDescriptor);
    const descriptorExtension = path.extname(descriptorPath).toLowerCase();
    let references = [];
    if (descriptorExtension === '.cue' || descriptorExtension === '.toc') {
      references = cueReferences(descriptorPath);
    } else if (descriptorExtension === '.gdi') {
      references = gdiReferences(descriptorPath);
    } else if (descriptorExtension === '.m3u') {
      references = m3uReferences(descriptorPath);
    } else if (descriptorExtension === '.ccd') {
      const baseName = path.basename(descriptorPath, descriptorExtension);
      const directoryPath = path.dirname(descriptorPath);
      const siblingNames = fs.readdirSync(directoryPath);
      const findSibling = (extension) => siblingNames.find(
        (name) => name.toLowerCase() === `${baseName}${extension}`.toLowerCase(),
      );
      const imageName = findSibling('.img');
      if (!imageName) {
        throw new WebOsNativeSessionError(
          `Native disc companion is missing: ${baseName}.img`,
          'WEBOS_NATIVE_DISC_COMPANION_NOT_FOUND',
          409,
        );
      }
      references.push(imageName);
      const subName = findSibling('.sub');
      if (subName) references.push(subName);
    }
    if (!references.length) {
      throw new WebOsNativeSessionError(
        'The native disc descriptor has no launchable entries',
        'WEBOS_NATIVE_DISC_DESCRIPTOR_INVALID',
        409,
      );
    }
    for (const reference of references) {
      const entry = resolveReference(descriptorPath, reference);
      if (DIRECT_DISC_DESCRIPTOR_EXTENSIONS.has(path.extname(entry.sourcePath).toLowerCase())) {
        collectDescriptor(entry.sourcePath);
      }
    }
  }

  const sourceEntry = resolveReference(
    path.join(rootPath, '.emuhub-root'),
    path.basename(sourcePath),
  );
  collectDescriptor(sourceEntry.sourcePath);
  return [...collected.values()].sort((left, right) => (
    left.relativePath.localeCompare(right.relativePath)
  ));
}

function ensureDirectory(directoryPath) {
  fs.mkdirSync(directoryPath, { recursive: true, mode: 0o700 });
}

function isPathInside(rootPath, candidatePath) {
  const root = path.resolve(rootPath);
  const candidate = path.resolve(candidatePath);
  return candidate === root || candidate.startsWith(`${root}${path.sep}`);
}

function safePathPart(value, fallback = 'item') {
  const normalized = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_.+-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
  return normalized && !normalized.startsWith('.') && !normalized.includes('..')
    ? normalized
    : fallback;
}

function quoteRetroArchValue(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n\t]/g, ' ');
}

function buildNativeCheatConfig(cheats) {
  if (!Array.isArray(cheats)) return '';
  const normalized = [];
  const seen = new Set();
  for (const raw of cheats) {
    if (normalized.length >= MAX_NATIVE_CHEATS) break;
    const title = String(raw?.title || raw?.name || '').trim().slice(0, 240);
    const code = String(raw?.code || raw?.value || '').trim().slice(0, 4096);
    if (!title || !code || title.includes('??') || code.includes('??')) continue;
    const identity = `${title}\0${code}`;
    if (seen.has(identity)) continue;
    seen.add(identity);
    normalized.push({ title, code, enabled: raw?.enabled === true });
  }
  if (!normalized.length) return '';
  const lines = [`cheats = ${normalized.length}`];
  for (const [index, cheat] of normalized.entries()) {
    lines.push(`cheat${index}_desc = "${quoteRetroArchValue(cheat.title)}"`);
    lines.push(`cheat${index}_code = "${quoteRetroArchValue(cheat.code)}"`);
    lines.push(`cheat${index}_enable = "${cheat.enabled ? 'true' : 'false'}"`);
  }
  const text = `${lines.join('\n')}\n`;
  return Buffer.byteLength(text) <= MAX_NATIVE_CHEAT_FILE_BYTES ? text : '';
}

function resolveNativeShaderPath(shaderId) {
  const normalized = String(shaderId || '').trim().toLowerCase();
  const relativePath = NATIVE_SHADER_PRESETS[normalized];
  if (!relativePath) return '';
  return path.posix.join(WEBOS_NATIVE_APP_ROOT, 'shaders', 'emuhub', relativePath);
}

function resolveNativePreference(preferences, key) {
  const effective = preferences?.effective;
  const requested = preferences?.requested;
  const source = preferences?.sources?.[key];
  if (
    source === 'system'
    && requested
    && typeof requested === 'object'
    && Object.hasOwn(requested, key)
  ) {
    return requested[key];
  }
  return effective && typeof effective === 'object' ? effective[key] : undefined;
}

function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(filePath), hash);
  return hash.digest('hex');
}

function statSignature(filePath) {
  const stat = fs.statSync(filePath, { bigint: true });
  return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}`;
}

function parseRuntimeIndex(source) {
  const entries = new Map();
  for (const line of String(source || '').split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const fields = line.split('\t');
    if (fields.length !== 10) {
      throw new Error('Invalid native runtime index record');
    }
    const [
      architecture,
      core,
      archiveFilename,
      archiveSize,
      archiveSha256,
      libraryFilename,
      librarySize,
      librarySha256,
      sourceDate,
      sourceRevision,
    ] = fields;
    if (
      !['aarch64', 'armv7a'].includes(architecture)
      || !SAFE_ID_PATTERN.test(core)
      || !/^[A-Za-z0-9_.+-]+\.zip$/.test(archiveFilename)
      || !SHA256_PATTERN.test(archiveSha256)
      || !SHA256_PATTERN.test(librarySha256)
    ) {
      throw new Error('Unsafe native runtime index record');
    }
    const archiveByteSize = Number(archiveSize);
    const libraryByteSize = Number(librarySize);
    if (
      !Number.isSafeInteger(archiveByteSize)
      || archiveByteSize <= 0
      || !Number.isSafeInteger(libraryByteSize)
      || libraryByteSize <= 0
    ) {
      throw new Error('Invalid native runtime index size');
    }
    const key = `${architecture}\t${core}`;
    if (entries.has(key)) {
      throw new Error(`Duplicate native runtime entry: ${architecture}/${core}`);
    }
    entries.set(key, Object.freeze({
      architecture,
      core,
      archiveFilename,
      archiveSize: archiveByteSize,
      archiveSha256,
      libraryFilename,
      librarySize: libraryByteSize,
      librarySha256,
      sourceDate,
      sourceRevision,
    }));
  }
  return entries;
}

function resolveNativeMapping(sessionMap, systemId, requestedCore = '') {
  const system = sessionMap?.systems?.[systemId];
  if (!system || typeof system !== 'object') {
    throw new WebOsNativeSessionError(
      'This system does not have a locked LG native core',
      'WEBOS_NATIVE_SYSTEM_UNAVAILABLE',
      409,
    );
  }

  let mapping = system.default;
  const requested = String(requestedCore || '').trim();
  if (requested) {
    const variants = system.variants && typeof system.variants === 'object'
      ? system.variants
      : {};
    const exactKey = Object.keys(variants).find((key) => key === requested);
    const caseInsensitiveKey = Object.keys(variants).find(
      (key) => key.toLowerCase() === requested.toLowerCase(),
    );
    mapping = variants[exactKey || caseInsensitiveKey] || null;
    if (!mapping) {
      throw new WebOsNativeSessionError(
        'The selected core variant is not available in the locked LG native set',
        'WEBOS_NATIVE_CORE_VARIANT_UNAVAILABLE',
        409,
      );
    }
  }

  const profile = String(system.profile || 'default');
  if (
    !mapping
    || !['aarch64', 'armv7a'].includes(mapping.architecture)
    || !SAFE_ID_PATTERN.test(String(mapping.core || ''))
    || !ALLOWED_PROFILES.has(profile)
  ) {
    throw new WebOsNativeSessionError(
      'The LG native mapping is invalid',
      'WEBOS_NATIVE_MAPPING_INVALID',
      500,
    );
  }
  return {
    architecture: mapping.architecture,
    core: mapping.core,
    profile,
  };
}

const POWER_VR_ARMV7_MODELS = /^43UT8000AUA(?:\.|$)/i;
const POWER_VR_SOFTWARE_PROFILES = new Set([
  'default',
  'pixel-2d',
  'gameboy-dmg',
  'computer',
  'arcade',
]);

function applyWebOsCompatibilityMapping(mapping, requestSettings, runtimeIndex) {
  const modelName = String(requestSettings?.webOsModelName || '').trim();
  if (
    !POWER_VR_ARMV7_MODELS.test(modelName)
    || mapping.architecture !== 'aarch64'
    || !POWER_VR_SOFTWARE_PROFILES.has(mapping.profile)
    || !runtimeIndex.has(`armv7a\t${mapping.core}`)
  ) {
    return mapping;
  }
  return {
    ...mapping,
    architecture: 'armv7a',
    compatibilityProfile: 'powervr-armv7',
  };
}

function runCommand(command, args, { cwd, timeoutMs = 10 * 60 * 1000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, timeoutMs);
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 16 * 1024) stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(
        `${command} failed (${signal || code}): ${stderr.trim().slice(0, 2048)}`,
      ));
    });
  });
}

function listRegularFiles(rootPath, { maxFiles = 50000 } = {}) {
  const files = [];
  const stack = [rootPath];
  while (stack.length) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const absolutePath = path.join(current, entry.name);
      const stat = fs.lstatSync(absolutePath);
      if (stat.isSymbolicLink()) {
        throw new WebOsNativeSessionError(
          'Native content archives may not contain links',
          'WEBOS_NATIVE_ARCHIVE_UNSAFE',
          409,
        );
      }
      if (stat.isDirectory()) {
        stack.push(absolutePath);
      } else if (stat.isFile()) {
        files.push(absolutePath);
        if (files.length > maxFiles) {
          throw new WebOsNativeSessionError(
            'Native content archive has too many files',
            'WEBOS_NATIVE_ARCHIVE_TOO_LARGE',
            413,
          );
        }
      } else {
        throw new WebOsNativeSessionError(
          'Native content archives may contain only files and directories',
          'WEBOS_NATIVE_ARCHIVE_UNSAFE',
          409,
        );
      }
    }
  }
  return files;
}

function collectContextTreeFiles(systemId, systemRoot, sourcePath) {
  const sourceRelative = path.relative(systemRoot, sourcePath).split(path.sep).join('/');
  const sourceParts = sourceRelative.split('/').filter(Boolean);
  if (
    sourceParts.length < 2
    || sourceParts.includes('..')
    || !CONTEXT_TREE_SYSTEMS.has(systemId)
  ) {
    throw new WebOsNativeSessionError(
      'The native context-tree launch path is unsafe',
      'WEBOS_NATIVE_CONTEXT_TREE_UNSAFE',
      409,
    );
  }

  const variantDirectory = sourceParts[0].toLowerCase();
  const includeDirectories = systemId === 'quake'
    ? (variantDirectory === 'id1' ? ['id1'] : ['id1', variantDirectory])
    : (variantDirectory === 'baseq2' ? ['baseq2'] : ['baseq2', variantDirectory]);
  const variantMusicRoot = path.join(systemRoot, variantDirectory, 'music');
  const musicSourceDirectory = systemId === 'quake2'
    && !fs.existsSync(variantMusicRoot)
    ? 'baseq2'
    : variantDirectory;
  const files = new Map();

  function addFile(filePath, relativePath) {
    const stat = fs.lstatSync(filePath);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      throw new WebOsNativeSessionError(
        'Native context trees may contain only regular files and directories',
        'WEBOS_NATIVE_CONTEXT_TREE_UNSAFE',
        409,
      );
    }
    const normalizedRelative = normalizeArchiveRelativePath(relativePath);
    if (!normalizedRelative || normalizedRelative.split('/').includes('..')) {
      throw new WebOsNativeSessionError(
        'The native context-tree member is unsafe',
        'WEBOS_NATIVE_CONTEXT_TREE_UNSAFE',
        409,
      );
    }
    const collisionKey = normalizedRelative.toLowerCase();
    if (!files.has(collisionKey)) {
      files.set(collisionKey, { sourcePath: filePath, relativePath: normalizedRelative, stat });
      if (files.size > MAX_CONTEXT_TREE_FILES) {
        throw new WebOsNativeSessionError(
          'The native context tree contains too many files',
          'WEBOS_NATIVE_CONTEXT_TREE_TOO_LARGE',
          413,
        );
      }
    }
  }

  for (const directoryName of includeDirectories) {
    const directoryPath = path.join(systemRoot, directoryName);
    if (!fs.existsSync(directoryPath) || !fs.statSync(directoryPath).isDirectory()) continue;
    const stack = [{ directoryPath, relativePath: directoryName }];
    while (stack.length) {
      const current = stack.pop();
      const entries = fs.readdirSync(current.directoryPath, { withFileTypes: true })
        .sort((left, right) => left.name.localeCompare(right.name));
      for (const entry of entries) {
        if (entry.name === '__MACOSX' || entry.name === '.DS_Store' || entry.name.startsWith('._')) {
          continue;
        }
        const entryPath = path.join(current.directoryPath, entry.name);
        const entryRelative = `${current.relativePath}/${entry.name}`;
        if (entry.isDirectory()) {
          stack.push({ directoryPath: entryPath, relativePath: entryRelative });
          continue;
        }
        if (!entry.isFile()) {
          throw new WebOsNativeSessionError(
            'Native context trees may contain only regular files and directories',
            'WEBOS_NATIVE_CONTEXT_TREE_UNSAFE',
            409,
          );
        }
        if (systemId === 'quake2') {
          const extension = path.extname(entry.name).toLowerCase();
          const musicMatch = entryRelative.match(/^([^/]+)\/music\/(?:track)?(\d{2})\.ogg$/i);
          if (extension !== '.pak' && !musicMatch) continue;
          if (musicMatch) {
            if (directoryName !== musicSourceDirectory) continue;
            const numberedSibling = path.join(path.dirname(entryPath), `${musicMatch[2]}.ogg`);
            if (/\/track\d{2}\.ogg$/i.test(entryRelative) && fs.existsSync(numberedSibling)) continue;
          }
          const targetRelative = musicMatch && musicSourceDirectory !== variantDirectory
            ? entryRelative.replace(/^baseq2\//i, `${variantDirectory}/`)
            : entryRelative;
          addFile(entryPath, targetRelative);
          continue;
        }
        addFile(entryPath, entryRelative);
      }
    }
  }

  const sourceEntry = [...files.values()].find(
    (entry) => path.resolve(entry.sourcePath) === path.resolve(sourcePath),
  );
  if (!sourceEntry) {
    throw new WebOsNativeSessionError(
      'The native context-tree launch file is unavailable',
      'WEBOS_NATIVE_CONTEXT_TREE_TARGET_NOT_FOUND',
      409,
    );
  }
  return {
    files: [...files.values()].sort((left, right) => (
      left.relativePath.localeCompare(right.relativePath)
    )),
    launchRelativePath: sourceEntry.relativePath,
  };
}

function findSingleContentRoot(contentRoot) {
  const entries = fs.readdirSync(contentRoot, { withFileTypes: true })
    .filter((entry) => entry.name !== '.emuhub-launch');
  return entries.length === 1 && entries[0].isDirectory()
    ? path.join(contentRoot, entries[0].name)
    : contentRoot;
}

function normalizeArchiveRelativePath(value) {
  return String(value || '')
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '');
}

function selectArchiveLaunchPath(
  systemId,
  contentRoot,
  files,
  game,
  allowedExtensions = null,
) {
  const configuredCandidates = [
    game?.dreamcast_archive_first_entry,
    game?.wolf3d_launch_entry,
    game?.archive_first_entry,
    game?.launch_entry,
  ]
    .map(normalizeArchiveRelativePath)
    .filter(Boolean);
  for (const relativePath of configuredCandidates) {
    const candidatePath = path.resolve(contentRoot, ...relativePath.split('/'));
    if (
      isPathInside(contentRoot, candidatePath)
      && fs.existsSync(candidatePath)
      && fs.statSync(candidatePath).isFile()
    ) {
      return candidatePath;
    }
  }

  const allowed = Array.isArray(allowedExtensions)
    ? allowedExtensions
    : (DISC_LAUNCH_EXTENSIONS[systemId] || []);
  const ranked = files
    .map((filePath) => ({
      filePath,
      relativePath: path.relative(contentRoot, filePath),
      extensionRank: allowed.indexOf(path.extname(filePath).toLowerCase()),
    }))
    .filter((entry) => entry.extensionRank >= 0)
    .sort((left, right) => (
      left.extensionRank - right.extensionRank
      || left.relativePath.split(path.sep).length - right.relativePath.split(path.sep).length
      || left.relativePath.localeCompare(right.relativePath)
    ));
  return ranked[0]?.filePath || '';
}

function resourceMetadata(filePath, filename, sha256 = '') {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    throw new Error(`Native resource is not a regular file: ${filePath}`);
  }
  return {
    path: filePath,
    filename,
    size: stat.size,
    sha256,
  };
}

function optionalManifestFields(resource) {
  return resource
    ? [String(resource.size), resource.sha256]
    : ['0', '-'];
}

async function validateSaveArchive(archivePath) {
  await runCommand('tar', ['-tzf', archivePath]);
  const outputPath = `${archivePath}.members`;
  const output = fs.createWriteStream(outputPath, { mode: 0o600 });
  await new Promise((resolve, reject) => {
    const child = spawn('tar', ['-tzf', archivePath], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stdout.pipe(output);
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 4096) stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => {
      output.end();
      if (code === 0) resolve();
      else reject(new Error(stderr || 'tar member listing failed'));
    });
  });
  const members = fs.readFileSync(outputPath, 'utf8').split(/\r?\n/).filter(Boolean);
  fs.rmSync(outputPath, { force: true });
  for (const member of members) {
    const sourceMember = member.replace(/\\/g, '/');
    const normalized = normalizeArchiveRelativePath(sourceMember).replace(/\/+$/, '');
    if (
      !normalized
      || sourceMember.startsWith('/')
      || normalized !== sourceMember.replace(/^\.\/+/, '').replace(/\/+$/, '')
      || normalized.includes('\0')
      || normalized.split('/').includes('..')
      || !/^(?:saves|states)(?:\/|$)/.test(normalized)
    ) {
      throw new WebOsNativeSessionError(
        'Native save archive contains an unsafe member',
        'WEBOS_NATIVE_SAVE_UNSAFE',
        400,
      );
    }
  }
}

function createWebOsNativeSessionService({
  dataDir,
  romsDir,
  nativeCacheDir,
  nativeSourceDir,
  resolveGame,
  resolvePreferences = () => null,
  resolveAchievements = () => null,
  resolveCheats = () => [],
  resolveCloudSavePolicy = () => true,
  resolveContentFile = () => null,
  resolveBiosFiles = () => [],
  resolveDOSCoreOptions = () => ({}),
  logger = console,
  maxContentBytes = DEFAULT_MAX_CONTENT_BYTES,
  sessionTtlMs = DEFAULT_SESSION_TTL_MS,
}) {
  if (typeof resolveGame !== 'function') {
    throw new TypeError('resolveGame is required');
  }
  if (typeof resolvePreferences !== 'function') {
    throw new TypeError('resolvePreferences must be a function');
  }
  if (typeof resolveAchievements !== 'function') {
    throw new TypeError('resolveAchievements must be a function');
  }
  if (typeof resolveCheats !== 'function') {
    throw new TypeError('resolveCheats must be a function');
  }
  if (typeof resolveCloudSavePolicy !== 'function') {
    throw new TypeError('resolveCloudSavePolicy must be a function');
  }
  if (typeof resolveDOSCoreOptions !== 'function') {
    throw new TypeError('resolveDOSCoreOptions must be a function');
  }
  const sessionMapPath = path.join(nativeSourceDir, 'NATIVE_SESSION_MAP.json');
  const runtimeIndexPath = path.join(nativeSourceDir, 'CORE_RUNTIME_INDEX.tsv');
  const sessionMap = JSON.parse(fs.readFileSync(sessionMapPath, 'utf8'));
  const runtimeIndex = parseRuntimeIndex(fs.readFileSync(runtimeIndexPath, 'utf8'));
  const coreRoot = path.join(nativeCacheDir, 'cores');
  const stateRoot = path.join(dataDir, 'webos-native');
  const sessionRoot = path.join(stateRoot, 'sessions');
  const saveRoot = path.join(stateRoot, 'saves');
  const preparedContentRoot = path.join(dataDir, '.cache', 'webos-native-content');
  const contentHashRoot = path.join(preparedContentRoot, '.hashes');
  const preparedSystemRoot = path.join(dataDir, '.cache', 'webos-native-system');
  const preparePromises = new Map();
  const hashPromises = new Map();

  ensureDirectory(sessionRoot);
  ensureDirectory(saveRoot);
  ensureDirectory(preparedContentRoot);
  ensureDirectory(contentHashRoot);
  ensureDirectory(preparedSystemRoot);

  async function cachedContentSha256(source) {
    const signature = statSignature(source.sourcePath);
    const cacheKey = sha256Buffer(Buffer.from(signature));
    const metadataPath = path.join(contentHashRoot, `${cacheKey}.json`);
    try {
      const cached = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
      if (
        cached.signature === signature
        && cached.size === source.stat.size
        && SHA256_PATTERN.test(String(cached.sha256 || ''))
      ) {
        return cached.sha256;
      }
    } catch {}
    if (hashPromises.has(cacheKey)) return hashPromises.get(cacheKey);
    const hashPromise = (async () => {
      const sha256 = await sha256File(source.sourcePath);
      const tempPath = `${metadataPath}.${process.pid}.${Date.now()}.part`;
      fs.writeFileSync(tempPath, JSON.stringify({
        signature,
        size: source.stat.size,
        sha256,
        generatedAt: new Date().toISOString(),
      }), { mode: 0o600 });
      fs.renameSync(tempPath, metadataPath);
      return sha256;
    })();
    hashPromises.set(cacheKey, hashPromise);
    try {
      return await hashPromise;
    } finally {
      hashPromises.delete(cacheKey);
    }
  }

  function supportsRangeDelivery(runtimeGame, mapping, source) {
    if (mapping?.architecture !== 'aarch64') return false;
    const extension = path.extname(source.sourcePath).toLowerCase();
    return (
      mapping.core === 'dolphin'
      && ['gamecube', 'wii'].includes(runtimeGame.systemId)
      && DOLPHIN_RANGE_EXTENSIONS.has(extension)
    ) || (
      mapping.core === 'flycast'
      && runtimeGame.systemId === 'dreamcast'
      && FLYCAST_RANGE_EXTENSIONS.has(extension)
    ) || (
      mapping.core === 'ppsspp'
      && runtimeGame.systemId === 'psp'
      && PPSSPP_RANGE_EXTENSIONS.has(extension)
    ) || (
      mapping.core === 'pcsx2'
      && runtimeGame.systemId === 'ps2'
      && PCSX2_RANGE_EXTENSIONS.has(extension)
    );
  }

  function prefersRangeDelivery(runtimeGame, mapping, source, contentLimitBytes) {
    if (!supportsRangeDelivery(runtimeGame, mapping, source)) return false;
    if (source.stat.size > contentLimitBytes) return true;
    return mapping.core === 'ppsspp'
      && runtimeGame.systemId === 'psp'
      && source.stat.size >= PPSSPP_RANGE_MIN_BYTES;
  }

  function sessionDirectory(sessionId) {
    return path.join(sessionRoot, sessionId);
  }

  function sessionMetadataPath(sessionId) {
    return path.join(sessionDirectory(sessionId), 'session.json');
  }

  function removeSession(sessionId) {
    if (!SESSION_ID_PATTERN.test(String(sessionId || ''))) return;
    fs.rmSync(sessionDirectory(sessionId), { recursive: true, force: true });
  }

  function cleanupExpiredSessions(now = Date.now()) {
    let entries = [];
    try {
      entries = fs.readdirSync(sessionRoot, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || !SESSION_ID_PATTERN.test(entry.name)) continue;
      try {
        const metadata = JSON.parse(fs.readFileSync(sessionMetadataPath(entry.name), 'utf8'));
        if (Number(metadata.expiresAt || 0) <= now) removeSession(entry.name);
      } catch {
        removeSession(entry.name);
      }
    }
  }

  function readSession(sessionId) {
    if (!SESSION_ID_PATTERN.test(String(sessionId || ''))) {
      throw new WebOsNativeSessionError(
        'Native session was not found',
        'WEBOS_NATIVE_SESSION_NOT_FOUND',
        404,
      );
    }
    let metadata;
    try {
      metadata = JSON.parse(fs.readFileSync(sessionMetadataPath(sessionId), 'utf8'));
    } catch {
      throw new WebOsNativeSessionError(
        'Native session was not found',
        'WEBOS_NATIVE_SESSION_NOT_FOUND',
        404,
      );
    }
    if (
      metadata.id !== sessionId
      || Number(metadata.expiresAt || 0) <= Date.now()
    ) {
      removeSession(sessionId);
      throw new WebOsNativeSessionError(
        'Native session expired',
        'WEBOS_NATIVE_SESSION_EXPIRED',
        410,
      );
    }
    return metadata;
  }

  async function verifyCoreResource(mapping) {
    const indexEntry = runtimeIndex.get(`${mapping.architecture}\t${mapping.core}`);
    if (!indexEntry) {
      throw new WebOsNativeSessionError(
        'The selected native core is absent from the locked runtime index',
        'WEBOS_NATIVE_CORE_NOT_LOCKED',
        409,
      );
    }
    const archivePath = path.resolve(
      coreRoot,
      mapping.architecture,
      indexEntry.archiveFilename,
    );
    if (!isPathInside(path.join(coreRoot, mapping.architecture), archivePath)) {
      throw new WebOsNativeSessionError(
        'The native core cache path is invalid',
        'WEBOS_NATIVE_CORE_CACHE_INVALID',
        500,
      );
    }
    let metadata;
    try {
      metadata = resourceMetadata(
        archivePath,
        indexEntry.archiveFilename,
        indexEntry.archiveSha256,
      );
    } catch {
      throw new WebOsNativeSessionError(
        'The selected native core is not mirrored on this EmuHub server',
        'WEBOS_NATIVE_CORE_NOT_MIRRORED',
        503,
      );
    }
    if (
      metadata.size !== indexEntry.archiveSize
      || await sha256File(archivePath) !== indexEntry.archiveSha256
    ) {
      throw new WebOsNativeSessionError(
        'The mirrored native core failed its lock check',
        'WEBOS_NATIVE_CORE_LOCK_MISMATCH',
        503,
      );
    }
    return metadata;
  }

  function resolveRomPath(runtimeGame) {
    const resolvedOverride = resolveContentFile(runtimeGame);
    if (resolvedOverride?.sourcePath) {
      const sourcePath = path.resolve(String(resolvedOverride.sourcePath));
      let stat;
      try {
        stat = fs.lstatSync(sourcePath);
      } catch {
        stat = null;
      }
      if (!stat?.isFile() || stat.isSymbolicLink()) {
        throw new WebOsNativeSessionError(
          'The prepared native content file is unavailable',
          'WEBOS_NATIVE_CONTENT_NOT_FOUND',
          404,
        );
      }
      return {
        sourceFile: String(resolvedOverride.sourceFile || path.basename(sourcePath)),
        sourcePath,
        stat,
      };
    }
    const sourceFile = String(
      runtimeGame.game?.source_file
      || runtimeGame.game?.file
      || runtimeGame.game?.filename
      || runtimeGame.game?.path
      || `${runtimeGame.gameKey}${runtimeGame.game?.rom_extension || runtimeGame.defaults?.rom_extension || ''}`,
    ).trim();
    if (!sourceFile || sourceFile.includes('\0')) {
      throw new WebOsNativeSessionError(
        'The configured game has no native content file',
        'WEBOS_NATIVE_CONTENT_UNAVAILABLE',
        409,
      );
    }
    const systemRoot = path.resolve(romsDir, runtimeGame.systemId);
    const sourcePath = path.resolve(systemRoot, sourceFile);
    if (!isPathInside(systemRoot, sourcePath)) {
      throw new WebOsNativeSessionError(
        'The configured game content path is unsafe',
        'WEBOS_NATIVE_CONTENT_UNSAFE',
        409,
      );
    }
    const sourceExtension = path.extname(sourcePath).toLowerCase();
    if (
      ['gamecube', 'wii'].includes(runtimeGame.systemId)
      && ['.iso', '.wbfs'].includes(sourceExtension)
    ) {
      const rvzPath = path.resolve(
        path.dirname(sourcePath),
        `${path.basename(sourcePath, sourceExtension)}.rvz`,
      );
      if (isPathInside(systemRoot, rvzPath)) {
        let rvzStat;
        try {
          rvzStat = fs.lstatSync(rvzPath);
        } catch {
          rvzStat = null;
        }
        if (rvzStat?.isFile() && !rvzStat.isSymbolicLink()) {
          return {
            sourceFile: path.relative(systemRoot, rvzPath),
            sourcePath: rvzPath,
            stat: rvzStat,
          };
        }
      }
    }
    if (
      runtimeGame.systemId === 'dreamcast'
      && ARCHIVE_EXTENSIONS.has(sourceExtension)
    ) {
      const chdPath = path.resolve(
        path.dirname(sourcePath),
        `${path.basename(sourcePath, sourceExtension)}.chd`,
      );
      if (isPathInside(systemRoot, chdPath)) {
        let chdStat;
        try {
          chdStat = fs.lstatSync(chdPath);
        } catch {
          chdStat = null;
        }
        if (chdStat?.isFile() && !chdStat.isSymbolicLink()) {
          return {
            sourceFile: path.relative(systemRoot, chdPath),
            sourcePath: chdPath,
            stat: chdStat,
          };
        }
      }
    }
    let stat;
    try {
      stat = fs.lstatSync(sourcePath);
    } catch {
      throw new WebOsNativeSessionError(
        'The configured game content file was not found',
        'WEBOS_NATIVE_CONTENT_NOT_FOUND',
        404,
      );
    }
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new WebOsNativeSessionError(
        'The configured game content is not a regular file',
        'WEBOS_NATIVE_CONTENT_UNSAFE',
        409,
      );
    }
    return { sourceFile, sourcePath, stat };
  }

  async function buildPreparedContent(runtimeGame, source, mapping, contentLimitBytes) {
    const sourceExtension = path.extname(source.sourcePath).toLowerCase();
    const needsScummBundle = runtimeGame.systemId === 'scummvm';
    const needsDiscBundle = EXTRACTED_DISC_SYSTEMS.has(runtimeGame.systemId)
      && ARCHIVE_EXTENSIONS.has(sourceExtension);
    const needsDirectDiscBundle = EXTRACTED_DISC_SYSTEMS.has(runtimeGame.systemId)
      && DIRECT_DISC_DESCRIPTOR_EXTENSIONS.has(sourceExtension);
    const directDiscFiles = needsDirectDiscBundle
      ? collectDirectDiscFiles(source.sourcePath)
      : [];
    const needsContextTreeBundle = CONTEXT_TREE_SYSTEMS.has(runtimeGame.systemId)
      && sourceExtension === '.pak';
    const contextTree = needsContextTreeBundle
      ? collectContextTreeFiles(
        runtimeGame.systemId,
        path.resolve(romsDir, runtimeGame.systemId),
        source.sourcePath,
      )
      : null;
    const configuredArchiveExtensions = [
      ...(SYSTEM_ARCHIVE_LAUNCH_EXTENSIONS[runtimeGame.systemId] || []),
      ...(Array.isArray(mapping?.archiveLaunchExtensions) ? mapping.archiveLaunchExtensions : []),
    ]
      .map((extension) => String(extension || '').trim().toLowerCase())
      .filter((extension, index, extensions) => (
        /^\.[a-z0-9]{1,12}$/.test(extension)
        && extensions.indexOf(extension) === index
      ));
    const needsConfiguredArchiveBundle = configuredArchiveExtensions.length > 0
      && ARCHIVE_EXTENSIONS.has(sourceExtension);
    if (
      !needsScummBundle
      && !needsDiscBundle
      && !needsDirectDiscBundle
      && !needsContextTreeBundle
      && !needsConfiguredArchiveBundle
    ) {
      return null;
    }

    const directDiscBytes = directDiscFiles.reduce(
      (total, entry) => total + entry.stat.size,
      0,
    );
    const contextTreeBytes = contextTree?.files.reduce(
      (total, entry) => total + entry.stat.size,
      0,
    ) || 0;
    if (
      source.stat.size > contentLimitBytes
      || (needsDirectDiscBundle && directDiscBytes > contentLimitBytes)
      || (needsContextTreeBundle && contextTreeBytes > contentLimitBytes)
    ) {
      throw new WebOsNativeSessionError(
        'This title is larger than the bounded LG TV runtime',
        'WEBOS_NATIVE_CONTENT_TOO_LARGE',
        413,
      );
    }

    const signature = crypto.createHash('sha256')
      .update([
        'webos-native-content-v5',
        runtimeGame.systemId,
        runtimeGame.gameKey,
        String(mapping?.core || ''),
        statSignature(source.sourcePath),
        String(runtimeGame.game?.scummvm_id || ''),
        String(runtimeGame.game?.dreamcast_archive_first_entry || ''),
        configuredArchiveExtensions.join('|'),
        mapping?.normalizeDiscDescriptorReferences ? 'normalize-cue-references-v1' : '',
        mapping?.normalizeIOSSegaCDCloneCD ? 'ios-segacd-clonecd-cue-v1' : '',
        needsDirectDiscBundle ? 'direct-disc-v1' : '',
        needsContextTreeBundle ? 'context-tree-v1' : '',
        ...directDiscFiles.map((entry) => (
          `${entry.relativePath}:${statSignature(entry.sourcePath)}`
        )),
        ...(contextTree?.files || []).map((entry) => (
          `${entry.relativePath}:${statSignature(entry.sourcePath)}`
        )),
      ].join('\0'))
      .digest('hex');
    const systemCacheRoot = path.join(preparedContentRoot, safePathPart(runtimeGame.systemId, 'system'));
    const bundlePath = path.join(systemCacheRoot, `${signature}${CONTENT_BUNDLE_SUFFIX}`);
    const metadataPath = `${bundlePath}.json`;
    ensureDirectory(systemCacheRoot);
    if (fs.existsSync(bundlePath) && fs.existsSync(metadataPath)) {
      try {
        const cached = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
        if (cached.signature === signature && cached.sha256 && cached.size === fs.statSync(bundlePath).size) {
          return resourceMetadata(
            bundlePath,
            `${safePathPart(runtimeGame.gameKey, 'game')}${CONTENT_BUNDLE_SUFFIX}`,
            cached.sha256,
          );
        }
      } catch {
        fs.rmSync(bundlePath, { force: true });
        fs.rmSync(metadataPath, { force: true });
      }
    }
    if (preparePromises.has(signature)) return preparePromises.get(signature);

    const preparePromise = (async () => {
      const buildRoot = fs.mkdtempSync(path.join(systemCacheRoot, `.${signature.slice(0, 12)}-`));
      const packageRoot = path.join(buildRoot, 'package');
      const contentRoot = path.join(packageRoot, 'content');
      const tempBundlePath = path.join(buildRoot, 'content.tar.gz');
      ensureDirectory(contentRoot);
      try {
        let files = [];
        let launchPath = '';
        if (needsDirectDiscBundle || needsContextTreeBundle) {
          const copiedFiles = needsDirectDiscBundle
            ? directDiscFiles
            : contextTree.files;
          for (const entry of copiedFiles) {
            const targetPath = path.resolve(
              contentRoot,
              ...entry.relativePath.split('/'),
            );
            if (!isPathInside(contentRoot, targetPath)) {
              throw new WebOsNativeSessionError(
                'The native disc descriptor contains an unsafe path',
                'WEBOS_NATIVE_DISC_DESCRIPTOR_UNSAFE',
                409,
              );
            }
            ensureDirectory(path.dirname(targetPath));
            fs.copyFileSync(entry.sourcePath, targetPath);
            files.push(targetPath);
          }
          launchPath = needsDirectDiscBundle
            ? path.join(contentRoot, path.basename(source.sourcePath))
            : path.resolve(contentRoot, ...contextTree.launchRelativePath.split('/'));
        } else {
          try {
            await runCommand('7z', [
              'x',
              '-y',
              '-bb0',
              '-bso0',
              '-bsp0',
              `-o${contentRoot}`,
              source.sourcePath,
            ]);
          } catch (sevenZipError) {
            fs.rmSync(contentRoot, { recursive: true, force: true });
            ensureDirectory(contentRoot);
            try {
              await runCommand('unar', [
                '-f',
                '-o',
                contentRoot,
                source.sourcePath,
              ]);
            } catch (unarError) {
              throw new Error(
                `Native archive extraction failed: ${sevenZipError.message}; ${unarError.message}`,
              );
            }
          }
          files = listRegularFiles(contentRoot);
        }
        if (needsScummBundle) {
          const scummVmId = safePathPart(
            runtimeGame.game?.scummvm_id || runtimeGame.gameKey,
            'game',
          );
          const gameRoot = findSingleContentRoot(contentRoot);
          launchPath = path.join(gameRoot, `${scummVmId}.scummvm`);
          fs.writeFileSync(launchPath, `${String(runtimeGame.game?.scummvm_id || scummVmId).trim()}\n`, {
            mode: 0o600,
          });
          files.push(launchPath);
        } else if (!needsDirectDiscBundle && !needsContextTreeBundle) {
          launchPath = selectArchiveLaunchPath(
            runtimeGame.systemId,
            contentRoot,
            files,
            runtimeGame.game,
            configuredArchiveExtensions.length > 0
              ? configuredArchiveExtensions
              : null,
          );
          if (runtimeGame.systemId === 'segaCD'
            && mapping?.normalizeIOSSegaCDCloneCD === true
            && path.extname(launchPath || '').toLowerCase() === '.ccd') {
            launchPath = synthesizeIOSSegaCDCloneCDCue(contentRoot, launchPath, files);
            files.push(launchPath);
          }
        }
        if (
          mapping?.normalizeDiscDescriptorReferences
          && path.extname(launchPath).toLowerCase() === '.cue'
        ) {
          normalizeExtractedCueReferences(launchPath, contentRoot);
        }
        if (
          runtimeGame.systemId === 'dreamcast'
          && ['.gdi', '.cue'].includes(path.extname(launchPath).toLowerCase())
        ) {
          const convertedPath = path.join(buildRoot, 'dreamcast.chd');
          await runCommand('chdman', [
            'createcd',
            '-i',
            launchPath,
            '-o',
            convertedPath,
          ]);
          fs.rmSync(contentRoot, { recursive: true, force: true });
          ensureDirectory(contentRoot);
          launchPath = path.join(
            contentRoot,
            `${safePathPart(runtimeGame.gameKey, 'game')}.chd`,
          );
          fs.renameSync(convertedPath, launchPath);
          files = [launchPath];
        }
        if (!launchPath || !isPathInside(contentRoot, launchPath)) {
          throw new WebOsNativeSessionError(
            'The archive has no native core launch target',
            'WEBOS_NATIVE_ARCHIVE_TARGET_NOT_FOUND',
            409,
          );
        }
        const expandedBytes = files.reduce(
          (total, filePath) => total + fs.statSync(filePath).size,
          0,
        );
        if (expandedBytes > contentLimitBytes) {
          throw new WebOsNativeSessionError(
            'This prepared title is larger than the bounded LG TV runtime',
            'WEBOS_NATIVE_CONTENT_TOO_LARGE',
            413,
          );
        }
        const launchRelative = path.relative(contentRoot, launchPath).split(path.sep).join('/');
        if (!launchRelative || launchRelative.split('/').includes('..')) {
          throw new WebOsNativeSessionError(
            'The native archive launch target is unsafe',
            'WEBOS_NATIVE_ARCHIVE_UNSAFE',
            409,
          );
        }
        fs.writeFileSync(
          path.join(contentRoot, '.emuhub-launch'),
          `${launchRelative}\n`,
          { mode: 0o600 },
        );
        await runCommand('tar', ['-czf', tempBundlePath, '-C', packageRoot, 'content']);
        const size = fs.statSync(tempBundlePath).size;
        if (size > contentLimitBytes) {
          throw new WebOsNativeSessionError(
            'This prepared title is larger than the bounded LG TV runtime',
            'WEBOS_NATIVE_CONTENT_TOO_LARGE',
            413,
          );
        }
        const sha256 = await sha256File(tempBundlePath);
        fs.renameSync(tempBundlePath, bundlePath);
        fs.writeFileSync(metadataPath, JSON.stringify({
          signature,
          size,
          sha256,
          generatedAt: new Date().toISOString(),
        }), { mode: 0o600 });
        return resourceMetadata(
          bundlePath,
          `${safePathPart(runtimeGame.gameKey, 'game')}${CONTENT_BUNDLE_SUFFIX}`,
          sha256,
        );
      } finally {
        fs.rmSync(buildRoot, { recursive: true, force: true });
      }
    })();
    preparePromises.set(signature, preparePromise);
    try {
      return await preparePromise;
    } finally {
      preparePromises.delete(signature);
    }
  }

  async function prepareContent(
    runtimeGame,
    mapping,
    contentLimitBytes = maxContentBytes,
  ) {
    const source = resolveRomPath(runtimeGame);
    if (
      prefersRangeDelivery(runtimeGame, mapping, source, contentLimitBytes)
    ) {
      const extension = path.extname(source.sourceFile).toLowerCase();
      return {
        ...resourceMetadata(
          source.sourcePath,
          `${safePathPart(runtimeGame.gameKey, 'game')}${extension}`,
          await cachedContentSha256(source),
        ),
        delivery: 'range',
      };
    }
    const prepared = await buildPreparedContent(
      runtimeGame,
      source,
      mapping,
      contentLimitBytes,
    );
    if (prepared) return prepared;
    if (source.stat.size > contentLimitBytes) {
      throw new WebOsNativeSessionError(
        'This title is larger than the bounded LG TV runtime',
        'WEBOS_NATIVE_CONTENT_TOO_LARGE',
        413,
      );
    }
    const extension = path.extname(source.sourceFile).toLowerCase();
    if (!extension || !/^\.[a-z0-9]{1,12}$/i.test(extension)) {
      throw new WebOsNativeSessionError(
        'The configured game content extension is unsupported',
        'WEBOS_NATIVE_CONTENT_EXTENSION_UNSAFE',
        409,
      );
    }
    return resourceMetadata(
      source.sourcePath,
      `${safePathPart(runtimeGame.gameKey, 'game')}${extension}`,
      await cachedContentSha256(source),
    );
  }

  async function prepareSystemBundle(runtimeGame) {
    const entries = resolveBiosFiles(runtimeGame)
      .filter((entry) => entry && fs.existsSync(entry.sourcePath))
      .map((entry) => {
        const targetPath = normalizeArchiveRelativePath(entry.targetPath);
        return {
          sourcePath: path.resolve(entry.sourcePath),
          targetPath: runtimeGame.systemId === 'ps2'
            ? `pcsx2/bios/${path.posix.basename(targetPath)}`
            : targetPath,
        };
      })
      .filter((entry) => (
        entry.targetPath
        && !entry.targetPath.split('/').includes('..')
        && fs.lstatSync(entry.sourcePath).isFile()
        && !fs.lstatSync(entry.sourcePath).isSymbolicLink()
      ));
    if (!entries.length) return null;
    const signature = crypto.createHash('sha256')
      .update([
        'webos-native-system-v1',
        runtimeGame.systemId,
        ...entries
          .map((entry) => `${entry.targetPath}:${statSignature(entry.sourcePath)}`)
          .sort(),
      ].join('\0'))
      .digest('hex');
    const bundlePath = path.join(preparedSystemRoot, `${signature}.tar.gz`);
    const metadataPath = `${bundlePath}.json`;
    if (fs.existsSync(bundlePath) && fs.existsSync(metadataPath)) {
      try {
        const cached = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
        if (cached.signature === signature && cached.size === fs.statSync(bundlePath).size) {
          return resourceMetadata(bundlePath, 'system.tar.gz', cached.sha256);
        }
      } catch {
        fs.rmSync(bundlePath, { force: true });
        fs.rmSync(metadataPath, { force: true });
      }
    }

    const buildRoot = fs.mkdtempSync(path.join(preparedSystemRoot, `.${signature.slice(0, 12)}-`));
    const stagingRoot = path.join(buildRoot, 'system');
    const tempBundlePath = path.join(buildRoot, 'system.tar.gz');
    ensureDirectory(stagingRoot);
    try {
      for (const entry of entries) {
        const destination = path.resolve(stagingRoot, ...entry.targetPath.split('/'));
        if (!isPathInside(stagingRoot, destination)) {
          throw new WebOsNativeSessionError(
            'The native BIOS target path is unsafe',
            'WEBOS_NATIVE_SYSTEM_BUNDLE_UNSAFE',
            500,
          );
        }
        ensureDirectory(path.dirname(destination));
        fs.copyFileSync(entry.sourcePath, destination);
      }
      await runCommand('tar', ['-czf', tempBundlePath, '-C', buildRoot, 'system']);
      const size = fs.statSync(tempBundlePath).size;
      const sha256 = await sha256File(tempBundlePath);
      fs.renameSync(tempBundlePath, bundlePath);
      fs.writeFileSync(metadataPath, JSON.stringify({
        signature,
        size,
        sha256,
        generatedAt: new Date().toISOString(),
      }), { mode: 0o600 });
      return resourceMetadata(bundlePath, 'system.tar.gz', sha256);
    } finally {
      fs.rmSync(buildRoot, { recursive: true, force: true });
    }
  }

  function createConfigResource(sessionId, filename, text) {
    const normalizedText = String(text || '');
    if (!normalizedText) return null;
    const filePath = path.join(sessionDirectory(sessionId), filename);
    fs.writeFileSync(filePath, normalizedText, { mode: 0o600 });
    return resourceMetadata(filePath, filename, sha256Buffer(Buffer.from(normalizedText)));
  }

  function buildFrontendConfig(
    profile,
    runtimeGame,
    requestSettings = {},
    preferences = null,
    achievements = null,
  ) {
    const lines = [
      'video_aspect_ratio_auto = "true"',
      'video_scale_integer = "false"',
      'video_smooth = "false"',
      'input_max_users = "8"',
      ...Array.from(
        { length: 8 },
        (_unused, index) => `input_player${index + 1}_joypad_index = "${index}"`,
      ),
    ];
    if (AUDIO_PACED_VIDEO_PROFILES.has(profile)) {
      lines.push('video_vsync = "false"');
    }
    if (runtimeGame?.systemId === 'dreamcast') {
      lines.push('audio_latency = "96"');
    }
    if (requestSettings?.keyboardMode === 'raw') {
      lines.push('input_auto_game_focus = "2"');
    }
    if (MODERN_CONSOLE_KEYBOARD_SYSTEMS.has(runtimeGame?.systemId)) {
      lines.push(...MODERN_CONSOLE_KEYBOARD_BINDINGS);
    }
    const effectivePreferences = preferences?.effective;
    const hasShaderPreference = effectivePreferences
      && typeof effectivePreferences === 'object'
      && Object.hasOwn(effectivePreferences, 'video.shaderEnabled');
    const preferredShaderEnabled = resolveNativePreference(
      preferences,
      'video.shaderEnabled',
    );
    const preferredShader = resolveNativePreference(preferences, 'video.shader');
    const configuredShader = String(
      runtimeGame?.game?.preferred_shader
      || runtimeGame?.game?.video_shader
      || runtimeGame?.defaults?.preferred_shader
      || runtimeGame?.defaults?.video_shader
      || (profile === 'gameboy-dmg' ? 'gb-dot-matrix-DMG.glslp' : ''),
    ).trim();
    const configuredShaderEnabled = Boolean(
      configuredShader && configuredShader.toLowerCase() !== 'none',
    );
    const pspPerformanceMode = runtimeGame?.systemId === 'psp' && (
      !Object.hasOwn(PSP_RENDER_RESOLUTIONS, requestSettings?.pspQuality)
      || requestSettings.pspQuality === 'performance'
    );
    // PSP performance mode preserves PPSSPP's GPU budget for emulation itself.
    const shaderEnabled = !pspPerformanceMode && (
      hasShaderPreference
        ? preferredShaderEnabled === true
        : configuredShaderEnabled
    );
    const shaderPath = resolveNativeShaderPath(
      hasShaderPreference
        ? (preferredShader || configuredShader)
        : configuredShader,
    );
    if (shaderEnabled && shaderPath) {
      lines.push('video_shader_enable = "true"');
      lines.push(`video_shader = "${quoteRetroArchValue(shaderPath)}"`);
    } else {
      lines.push('video_shader_enable = "false"');
    }
    const achievementsEnabled = preferences?.effective?.['achievements.syncEnabled'] === true;
    const achievementUsername = String(achievements?.username || '').trim();
    const achievementToken = String(achievements?.token || '').trim();
    const achievementMode = achievements?.mode === 'hardcore' ? 'hardcore' : 'softcore';
    if (
      achievementsEnabled
      && achievementUsername
      && Buffer.byteLength(achievementUsername, 'utf8') <= 31
      && achievementToken
      && achievementToken.length <= 4096
      && !/[\u0000\r\n]/.test(`${achievementUsername}${achievementToken}`)
    ) {
      lines.push('cheevos_enable = "true"');
      lines.push(`cheevos_username = "${quoteRetroArchValue(achievementUsername)}"`);
      lines.push(`cheevos_token = "${quoteRetroArchValue(achievementToken)}"`);
      lines.push(`cheevos_hardcore_mode_enable = "${achievementMode === 'hardcore' ? 'true' : 'false'}"`);
      lines.push('cheevos_test_unofficial = "false"');
      lines.push('cheevos_richpresence_enable = "true"');
      lines.push('cheevos_badges_enable = "false"');
      lines.push('cheevos_verbose_enable = "false"');
      if (achievementMode === 'hardcore') {
        lines.push('rewind_enable = "false"');
        lines.push('input_load_state = "nul"');
        lines.push('input_rewind = "nul"');
        lines.push('input_slowmotion = "nul"');
        lines.push('input_frame_advance = "nul"');
        lines.push('input_cheat_index_plus = "nul"');
        lines.push('input_cheat_index_minus = "nul"');
        lines.push('input_cheat_toggle = "nul"');
      }
    } else {
      lines.push('cheevos_enable = "false"');
    }
    return `${Array.from(new Set(lines)).join('\n')}\n`;
  }

  function buildCoreOptions(runtimeGame, mapping, requestSettings = {}) {
    const nativeDefaults = NATIVE_CORE_OPTION_DEFAULTS[mapping.core] || {};
    const systemDefaults = {};
    const requestOverrides = {};
    if (mapping.core === 'dolphin') {
      const quality = Object.hasOwn(
        DOLPHIN_EFB_SCALES,
        requestSettings.dolphinQuality,
      ) ? requestSettings.dolphinQuality : 'performance';
      Object.assign(systemDefaults, {
        dolphin_cpu_core: mapping.architecture === 'aarch64' ? '4' : '5',
        dolphin_efb_scale: DOLPHIN_EFB_SCALES[quality],
        dolphin_widescreen: runtimeGame.systemId === 'wii' ? 'enabled' : 'disabled',
      });
      if (runtimeGame.systemId === 'wii') {
        systemDefaults.dolphin_save_load_settings = 'enabled';
      }
      if (typeof requestSettings.dolphinWidescreen === 'boolean') {
        requestOverrides.dolphin_widescreen = requestSettings.dolphinWidescreen
          ? 'enabled'
          : 'disabled';
      }
    }
    const configuredDefaults = (
      runtimeGame.defaults?.core_options
      && typeof runtimeGame.defaults.core_options === 'object'
    ) ? runtimeGame.defaults.core_options : {};
    if (mapping.core === 'flycast' && runtimeGame.systemId === 'dreamcast') {
      const quality = Object.hasOwn(
        DREAMCAST_RENDER_RESOLUTIONS,
        requestSettings.dreamcastQuality,
      ) ? requestSettings.dreamcastQuality : 'quality';
      Object.assign(requestOverrides, {
        reicast_delay_frame_swapping: 'enabled',
        reicast_frame_skipping: 'disabled',
        reicast_internal_resolution: DREAMCAST_RENDER_RESOLUTIONS[quality],
        reicast_synchronous_rendering: 'disabled',
        reicast_threaded_rendering: 'enabled',
        reicast_widescreen_cheats: requestSettings.dreamcastWidescreen === true
          ? 'enabled'
          : 'disabled',
        reicast_widescreen_hack: 'disabled',
      });
    }
    if (mapping.core === 'ppsspp' && runtimeGame.systemId === 'psp') {
      const quality = Object.hasOwn(
        PSP_RENDER_RESOLUTIONS,
        requestSettings.pspQuality,
      ) ? requestSettings.pspQuality : 'performance';
      requestOverrides.ppsspp_internal_resolution = PSP_RENDER_RESOLUTIONS[quality];
    }
    const gameOverrides = (
      runtimeGame.game?.core_options
      && typeof runtimeGame.game.core_options === 'object'
    ) ? runtimeGame.game.core_options : {};
    const options = {
      ...nativeDefaults,
      ...systemDefaults,
      ...configuredDefaults,
      ...requestOverrides,
      ...gameOverrides,
      ...(runtimeGame.systemId === 'dos' && mapping.core === 'dosbox_pure'
        ? resolveDOSCoreOptions(runtimeGame)
        : {}),
    };
    const lines = Object.entries(options)
      .filter(([key, value]) => /^[A-Za-z0-9_.+-]{1,128}$/.test(key) && value != null)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => `${key} = "${quoteRetroArchValue(value)}"`);
    return lines.length ? `${lines.join('\n')}\n` : '';
  }

  function getSavePath(userId, runtimeGame) {
    const userHash = crypto.createHash('sha256').update(String(userId)).digest('hex').slice(0, 32);
    const gameHash = crypto.createHash('sha256')
      .update(`${runtimeGame.systemId}\0${runtimeGame.gameKey}`)
      .digest('hex');
    return path.join(saveRoot, userHash, safePathPart(runtimeGame.systemId, 'system'), `${gameHash}.tar.gz`);
  }

  async function createSession({ userId, systemId, gameKey, requestedCore, returnTo, settings }) {
    cleanupExpiredSessions();
    const accountUserId = String(userId || '').trim() || null;
    const authenticated = Boolean(accountUserId);
    const normalizedSettings = settings && typeof settings === 'object' ? settings : {};
    const externalStorageEnabled = normalizedSettings.externalStorage === true;
    const contentLimitBytes = externalStorageEnabled
      ? MAX_EXTERNAL_CONTENT_BYTES
      : maxContentBytes;
    const runtimeGame = resolveGame(systemId, gameKey);
    if (!runtimeGame) {
      throw new WebOsNativeSessionError(
        'The selected game is not present in the EmuHub library',
        'WEBOS_NATIVE_GAME_NOT_FOUND',
        404,
      );
    }
    const configuredCore = String(
      runtimeGame.game?.preferred_core
      || runtimeGame.game?.emulator
      || runtimeGame.defaults?.preferred_core
      || runtimeGame.defaults?.emulator
      || '',
    ).trim();
    let mapping;
    if (requestedCore) {
      mapping = resolveNativeMapping(sessionMap, runtimeGame.systemId, requestedCore);
    } else {
      try {
        mapping = configuredCore
          ? resolveNativeMapping(sessionMap, runtimeGame.systemId, configuredCore)
          : resolveNativeMapping(sessionMap, runtimeGame.systemId);
      } catch (error) {
        if (
          error instanceof WebOsNativeSessionError
          && error.code === 'WEBOS_NATIVE_CORE_VARIANT_UNAVAILABLE'
        ) {
          mapping = resolveNativeMapping(sessionMap, runtimeGame.systemId);
        } else {
          throw error;
        }
      }
    }
    mapping = applyWebOsCompatibilityMapping(mapping, normalizedSettings, runtimeIndex);
    const guestPreferences = {
      requested: {},
      sources: {},
      effective: {
        'achievements.syncEnabled': false,
        'cloudSaves.enabled': false,
        'gameplay.cheatsEnabled': false,
      },
    };
    const [coreResource, content, systemBundle, preferences, cloudSavePolicy] = await Promise.all([
      verifyCoreResource(mapping),
      prepareContent(runtimeGame, mapping, contentLimitBytes),
      prepareSystemBundle(runtimeGame),
      authenticated
        ? Promise.resolve(resolvePreferences({
            userId: accountUserId,
            runtimeGame,
            settings: normalizedSettings,
          }))
        : Promise.resolve(guestPreferences),
      authenticated
        ? Promise.resolve(resolveCloudSavePolicy({ userId: accountUserId, runtimeGame }))
        : Promise.resolve({ enabled: false }),
    ]);
    const achievementMode = preferences?.effective?.['achievements.mode'] === 'hardcore'
      ? 'hardcore'
      : 'softcore';
    const cheatsEnabled = achievementMode !== 'hardcore'
      && preferences?.effective?.['gameplay.cheatsEnabled'] === true;
    const [achievements, cheats] = await Promise.all([
      authenticated
        ? Promise.resolve(resolveAchievements({
            userId: accountUserId,
            runtimeGame,
            mapping,
            preferences,
          }))
        : Promise.resolve(null),
      authenticated && cheatsEnabled
        ? Promise.resolve(resolveCheats({
            userId: accountUserId,
            runtimeGame,
            mapping,
            preferences,
          }))
        : Promise.resolve([]),
    ]);
    const sessionId = crypto.randomBytes(32).toString('base64url');
    const directory = sessionDirectory(sessionId);
    ensureDirectory(directory);
    try {
      const frontendConfig = createConfigResource(
        sessionId,
        'frontend.cfg',
        buildFrontendConfig(
          mapping.profile,
          runtimeGame,
          normalizedSettings,
          preferences,
          achievements,
        ),
      );
      const coreOptions = createConfigResource(
        sessionId,
        'core-options.cfg',
        buildCoreOptions(runtimeGame, mapping, normalizedSettings),
      );
      const cheatConfig = createConfigResource(
        sessionId,
        'cheats.cht',
        buildNativeCheatConfig(cheats),
      );
      const returnTarget = authenticated && returnTo === 'favorites' ? 'favorites' : 'wheel';
      const returnTargetResource = createConfigResource(
        sessionId,
        'return-target.txt',
        `${returnTarget}\n`,
      );
      const savePath = authenticated ? getSavePath(accountUserId, runtimeGame) : '';
      const cloudSavesEnabled = authenticated
        && (cloudSavePolicy === true || cloudSavePolicy?.enabled === true);
      const saveBundle = cloudSavesEnabled && fs.existsSync(savePath)
        ? resourceMetadata(savePath, 'saves.tar.gz', await sha256File(savePath))
        : null;
      const metadata = {
        version: 1,
        id: sessionId,
        userId: accountUserId,
        authenticated,
        createdAt: Date.now(),
        expiresAt: Date.now() + sessionTtlMs,
        systemId: runtimeGame.systemId,
        gameKey: runtimeGame.gameKey,
        architecture: mapping.architecture,
        core: mapping.core,
        profile: mapping.profile,
        compatibilityProfile: mapping.compatibilityProfile || '',
        coreResource,
        content,
        contentStorage: content.delivery === 'range'
          ? 'range'
          : (content.size > maxContentBytes ? 'external' : 'ram'),
        frontendConfig,
        coreOptions,
        cheatConfig,
        returnTarget,
        returnTargetResource,
        cloudSavesEnabled,
        saveBundle,
        savePath,
        systemBundle,
      };
      fs.writeFileSync(
        sessionMetadataPath(sessionId),
        JSON.stringify(metadata),
        { mode: 0o600 },
      );
      return metadata;
    } catch (error) {
      removeSession(sessionId);
      throw error;
    }
  }

  function manifestForSession(session) {
    const rangeDelivery = session.content?.delivery === 'range';
    const fields = [
      rangeDelivery ? '2' : '1',
      session.systemId,
      session.architecture,
      session.core,
      session.profile,
      session.content.filename,
      String(session.content.size),
      session.content.sha256,
      ...(rangeDelivery ? ['range'] : []),
      ...optionalManifestFields(session.frontendConfig),
      ...optionalManifestFields(session.coreOptions),
      ...optionalManifestFields(session.saveBundle),
      ...optionalManifestFields(session.systemBundle),
    ];
    const expectedFields = rangeDelivery ? 17 : 16;
    if (
      fields.length !== expectedFields
      || fields.some((field) => /[\r\n\t]/.test(String(field)))
    ) {
      throw new WebOsNativeSessionError(
        'Native session manifest generation failed',
        'WEBOS_NATIVE_MANIFEST_INVALID',
        500,
      );
    }
    return `${fields.join('\t')}\n`;
  }

  function sendError(res, error) {
    const status = error instanceof WebOsNativeSessionError ? error.status : 500;
    const code = error instanceof WebOsNativeSessionError
      ? error.code
      : 'WEBOS_NATIVE_SESSION_FAILED';
    if (!(error instanceof WebOsNativeSessionError)) {
      logger.error?.('[EmuHub] LG native session failure:', error);
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(status).json({
      error: error instanceof WebOsNativeSessionError
        ? error.message
        : 'LG native session preparation failed',
      code,
    });
  }

  function sendSessionFile(res, resource) {
    if (!resource?.path || !fs.existsSync(resource.path)) {
      throw new WebOsNativeSessionError(
        'Native session resource was not found',
        'WEBOS_NATIVE_RESOURCE_NOT_FOUND',
        404,
      );
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Length', String(resource.size));
    res.setHeader('X-Content-SHA256', resource.sha256);
    return res.sendFile(resource.path);
  }

  function registerRoutes(server) {
    server.post(
      '/api/webos-native/session',
      express.json({ limit: '32kb' }),
      async (req, res) => {
        try {
          if (req.get('X-EmuHub-Client') !== 'lg-webos-native') {
            throw new WebOsNativeSessionError(
              'LG native client header required',
              'WEBOS_NATIVE_CLIENT_REQUIRED',
              403,
            );
          }
          const auth = req.accountAuth;
          const systemId = String(req.body?.systemId || '').trim();
          const gameKey = String(req.body?.gameKey || '').trim();
          const requestedCore = String(req.body?.core || '').trim();
          if (!SAFE_ID_PATTERN.test(systemId) || !gameKey || gameKey.length > 512) {
            throw new WebOsNativeSessionError(
              'Invalid LG native launch request',
              'WEBOS_NATIVE_REQUEST_INVALID',
              400,
            );
          }
          const session = await createSession({
            userId: auth?.user?.id || null,
            systemId,
            gameKey,
            requestedCore,
            returnTo: String(req.body?.returnTo || '').trim(),
            settings: req.body?.settings && typeof req.body.settings === 'object'
              ? req.body.settings
              : {},
          });
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(201).json({
            sessionId: session.id,
            accountFeaturesEnabled: session.authenticated === true,
            contentStorage: session.contentStorage,
            contentBytes: session.content.size,
          });
        } catch (error) {
          return sendError(res, error);
        }
      },
    );

    server.get('/api/webos-native/session/:sessionId/manifest.tsv', (req, res) => {
      try {
        const session = readSession(req.params.sessionId);
        res.setHeader('Cache-Control', 'private, no-store');
        res.type('text/tab-separated-values');
        return res.send(manifestForSession(session));
      } catch (error) {
        return sendError(res, error);
      }
    });

    server.get('/api/webos-native/session/:sessionId/cheats.manifest.tsv', (req, res) => {
      try {
        const session = readSession(req.params.sessionId);
        if (!session.cheatConfig) {
          throw new WebOsNativeSessionError(
            'Native cheats are not available for this session',
            'WEBOS_NATIVE_CHEATS_EMPTY',
            404,
          );
        }
        res.setHeader('Cache-Control', 'private, no-store');
        res.type('text/tab-separated-values');
        return res.send(`${session.cheatConfig.size}\t${session.cheatConfig.sha256}\n`);
      } catch (error) {
        return sendError(res, error);
      }
    });

    const resourceRoutes = [
      ['content', 'content'],
      ['frontend.cfg', 'frontendConfig'],
      ['core-options.cfg', 'coreOptions'],
      ['cheats.cht', 'cheatConfig'],
      ['return-target.txt', 'returnTargetResource'],
      ['saves.tar.gz', 'saveBundle'],
      ['system.tar.gz', 'systemBundle'],
    ];
    for (const [routeName, resourceKey] of resourceRoutes) {
      server.get(`/api/webos-native/session/:sessionId/${routeName}`, (req, res) => {
        try {
          const session = readSession(req.params.sessionId);
          const resource = session[resourceKey];
          if (!resource) {
            throw new WebOsNativeSessionError(
              'Optional native session resource is empty',
              'WEBOS_NATIVE_RESOURCE_EMPTY',
              404,
            );
          }
          return sendSessionFile(res, resource);
        } catch (error) {
          return sendError(res, error);
        }
      });
    }

    server.get(
      '/api/webos-native/session/:sessionId/core/:architecture/:archiveFilename',
      (req, res) => {
        try {
          const session = readSession(req.params.sessionId);
          if (
            req.params.architecture !== session.architecture
            || req.params.archiveFilename !== session.coreResource.filename
          ) {
            throw new WebOsNativeSessionError(
              'Native core resource was not found',
              'WEBOS_NATIVE_CORE_NOT_FOUND',
              404,
            );
          }
          return sendSessionFile(res, session.coreResource);
        } catch (error) {
          return sendError(res, error);
        }
      },
    );

    server.put(
      '/api/webos-native/session/:sessionId/saves',
      express.raw({ type: () => true, limit: MAX_SAVE_UPLOAD_BYTES }),
      async (req, res) => {
        let uploadPath = '';
        try {
          const session = readSession(req.params.sessionId);
          if (!Buffer.isBuffer(req.body) || req.body.length <= 0) {
            throw new WebOsNativeSessionError(
              'Native save upload is empty',
              'WEBOS_NATIVE_SAVE_EMPTY',
              400,
            );
          }
          if (session.cloudSavesEnabled !== true) {
            res.setHeader('Cache-Control', 'private, no-store');
            return res.status(204).end();
          }
          ensureDirectory(path.dirname(session.savePath));
          uploadPath = `${session.savePath}.${process.pid}.${Date.now()}.part`;
          fs.writeFileSync(uploadPath, req.body, { mode: 0o600 });
          await validateSaveArchive(uploadPath);
          fs.renameSync(uploadPath, session.savePath);
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(204).end();
        } catch (error) {
          if (uploadPath) fs.rmSync(uploadPath, { force: true });
          return sendError(res, error);
        }
      },
    );

    server.post(
      '/api/webos-native/session/:sessionId/complete',
      express.urlencoded({ extended: false, limit: '2kb' }),
      (req, res) => {
        try {
          readSession(req.params.sessionId);
          removeSession(req.params.sessionId);
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(204).end();
        } catch (error) {
          return sendError(res, error);
        }
      },
    );
  }

  cleanupExpiredSessions();
  return Object.freeze({
    createSession,
    manifestForSession,
    prepareContent,
    readSession,
    registerRoutes,
  });
}

module.exports = {
  CONTENT_BUNDLE_SUFFIX,
  WebOsNativeSessionError,
  buildNativeCheatConfig,
  createWebOsNativeSessionService,
  parseRuntimeIndex,
  resolveNativeMapping,
  safePathPart,
};
