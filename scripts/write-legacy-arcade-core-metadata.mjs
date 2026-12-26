import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const [
  outDir,
  coreId,
  displayName,
  repo,
  coreCommit,
  retroarchCommit,
  archivePath = '',
  manifestPath = '',
  shimVersionArg = '228',
  reportPath = '',
] = process.argv.slice(2);
const allowedCoreIds = new Set([
  'fbalpha2012',
  'fbalpha2012_cps1',
  'fbalpha2012_neogeo',
  'mame2000',
]);
const corePatches = {
  fbalpha2012_cps1: ['fbalpha2012-cps1-merged-archive.patch'],
  mame2000: ['mame2000-libretro-common-path-abi.patch'],
};

if (!outDir || !allowedCoreIds.has(coreId) || !displayName || !repo || !coreCommit || !retroarchCommit) {
  throw new Error('Usage: write-legacy-arcade-core-metadata.mjs <out-dir> <core-id> <display-name> <repo> <core-commit> <retroarch-commit> [archive-path manifest-path shim-version report-path]');
}
if (!/^[0-9a-f]{40}$/i.test(coreCommit) || !/^[0-9a-f]{40}$/i.test(retroarchCommit)) {
  throw new Error('Core and RetroArch commits must be full 40-character hashes');
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'core.json'), JSON.stringify({
  name: coreId,
  extensions: ['zip'],
  makeoptions: {
    buildpath: './',
    makescript: coreId === 'mame2000' ? 'Makefile' : 'makefile.libretro',
    arguments: ['platform=emscripten'],
  },
  options: {},
  save: 'srm',
  license: 'LICENSE',
  repo,
}, null, 2));

const sourceJsPath = path.join(outDir, `${coreId}_libretro.js`);
const sourceWasmPath = path.join(outDir, `${coreId}_libretro.wasm`);
const artifactMetadata = fs.existsSync(sourceJsPath) && fs.existsSync(sourceWasmPath)
  ? {
      sourceJsSize: fs.statSync(sourceJsPath).size,
      sourceWasmSize: fs.statSync(sourceWasmPath).size,
      sourceJsSha256: crypto.createHash('sha256').update(fs.readFileSync(sourceJsPath)).digest('hex'),
      sourceWasmSha256: crypto.createHash('sha256').update(fs.readFileSync(sourceWasmPath)).digest('hex'),
    }
  : {};

fs.writeFileSync(path.join(outDir, 'build.json'), JSON.stringify({
  minimumEJSVersion: '4.2.2',
  version: `${coreCommit.slice(0, 12)}-emuhub-source`,
  sourceType: 'bundled',
  displayName,
  upstreamCommit: coreCommit,
  retroarchCommit,
  emscriptenImage: 'emscripten/emsdk:4.0.15',
  initialHeap: 268435456,
  openGLES: 3,
  webGL: 2,
  threaded: false,
  patches: corePatches[coreId] || [],
  ...artifactMetadata,
  builtAt: new Date().toISOString(),
}, null, 2));

fs.writeFileSync(path.join(outDir, 'license.txt'), [
  `Bundled ${displayName} libretro Emscripten core for EmuHub.`,
  `Upstream project: ${repo}`,
  `Pinned upstream commit: ${coreCommit}`,
  `Pinned EmulatorJS RetroArch commit: ${retroarchCommit}`,
  'Upstream project and bundled dependency licenses apply.',
  '',
].join('\n'));

fs.writeFileSync(path.join(outDir, 'UPLOAD.txt'), [
  'Install this source-built core as an integrity-checked store-mode ZIP archive.',
  'Arcade ROM ZIPs must be handed to the libretro core intact; only .multizip CHD bundles are unpacked.',
  'Do not promote the artifact without a matched real-ROM visual launch.',
  '',
].join('\n'));

if (archivePath || manifestPath) {
  if (!archivePath || !manifestPath) {
    throw new Error('Both archive-path and manifest-path are required when writing an install manifest');
  }
  const shimVersion = Number(shimVersionArg);
  if (!Number.isInteger(shimVersion) || shimVersion < 0) {
    throw new Error('Shim version must be a non-negative integer');
  }

  const jsPath = path.join(outDir, `${coreId}_libretro.js`);
  const wasmPath = path.join(outDir, `${coreId}_libretro.wasm`);
  for (const requiredPath of [archivePath, jsPath, wasmPath]) {
    if (!fs.statSync(requiredPath).isFile()) {
      throw new Error(`Required core artifact is not a file: ${requiredPath}`);
    }
  }
  const digest = (filePath, algorithm) => crypto
    .createHash(algorithm)
    .update(fs.readFileSync(filePath))
    .digest('hex');
  const archiveMd5 = digest(archivePath, 'md5');
  const jsStats = fs.statSync(jsPath);
  const wasmStats = fs.statSync(wasmPath);
  const manifest = {
    coreId,
    shimVersion,
    archiveFormat: 'store-zip-v1',
    branch: 'es-module-factory',
    hash: archiveMd5.slice(0, 12),
    distinctLegacyVariant: false,
    legacyHash: null,
    timestamp: new Date().toISOString(),
    sourceType: 'bundled',
    sourceJsSize: jsStats.size,
    sourceWasmSize: wasmStats.size,
    sourceJsEtag: null,
    sourceWasmEtag: null,
    sourceJsLastModified: null,
    sourceWasmLastModified: null,
    sourceJsMd5: digest(jsPath, 'md5'),
    sourceWasmMd5: digest(wasmPath, 'md5'),
    sourceJsSha256: digest(jsPath, 'sha256'),
    sourceWasmSha256: digest(wasmPath, 'sha256'),
    sourceThreadAvailable: false,
    sourceThreadJsSize: null,
    sourceThreadWasmSize: null,
    sourceThreadJsEtag: null,
    sourceThreadWasmEtag: null,
    sourceThreadJsLastModified: null,
    sourceThreadWasmLastModified: null,
    sourceThreadJsMd5: null,
    sourceThreadWasmMd5: null,
    sourceThreadJsSha256: null,
    sourceThreadWasmSha256: null,
  };
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  if (reportPath) {
    const now = new Date();
    const report = {
      buildDate: now.toISOString().slice(0, 10),
      buildStart: now.getTime(),
      core: coreId,
      source: 'emuhub-source-build',
      hash: manifest.hash,
      shimVersion,
      sourceCommit: coreCommit,
      retroarchCommit,
    };
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }
}
