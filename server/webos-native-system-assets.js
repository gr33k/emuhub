'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_MAX_FILES = 8192;
const DEFAULT_MAX_BYTES = 128 * 1024 * 1024;

const SYSTEM_ASSET_LAYOUTS = Object.freeze({
  psp: Object.freeze({
    sourceRoot: 'PPSSPP',
    targetRoot: 'PPSSPP',
  }),
  gamecube: Object.freeze({
    sourceRoot: 'dolphin-emu',
    targetRoot: 'dolphin-emu',
  }),
  wii: Object.freeze({
    sourceRoot: 'dolphin-emu',
    targetRoot: 'dolphin-emu',
  }),
  scummvm: Object.freeze({
    sourceRoot: 'scummvm',
    targetRoot: 'scummvm',
  }),
  msx: Object.freeze({
    sourceRoot: 'blueMSX',
    targetRoot: '',
  }),
  msx2: Object.freeze({
    sourceRoot: 'blueMSX',
    targetRoot: '',
  }),
});

function collectWebOsNativeSystemAssets({
  systemId,
  systemAssetsDir,
  maxFiles = DEFAULT_MAX_FILES,
  maxBytes = DEFAULT_MAX_BYTES,
}) {
  const layout = SYSTEM_ASSET_LAYOUTS[String(systemId || '')];
  if (!layout) return [];

  const root = path.resolve(systemAssetsDir, layout.sourceRoot);
  let rootStat;
  try {
    rootStat = fs.lstatSync(root);
  } catch {
    return [];
  }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error(`Unsafe webOS native system asset root: ${layout.sourceRoot}`);
  }

  const files = [];
  let totalBytes = 0;

  function visit(directory, relativeDirectory = '') {
    const entries = fs.readdirSync(directory, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const relativePath = relativeDirectory
        ? path.posix.join(relativeDirectory, entry.name)
        : entry.name;
      const sourcePath = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) {
        throw new Error(`Symlink in webOS native system assets: ${relativePath}`);
      }
      if (entry.isDirectory()) {
        visit(sourcePath, relativePath);
        continue;
      }
      if (!entry.isFile()) {
        throw new Error(`Special file in webOS native system assets: ${relativePath}`);
      }
      const stat = fs.statSync(sourcePath);
      totalBytes += stat.size;
      if (files.length + 1 > maxFiles || totalBytes > maxBytes) {
        throw new Error(`webOS native system assets exceed the bounded staging limit`);
      }
      files.push({
        sourcePath,
        targetPath: path.posix.join(layout.targetRoot, relativePath),
      });
    }
  }

  visit(root);
  return files;
}

module.exports = {
  DEFAULT_MAX_BYTES,
  DEFAULT_MAX_FILES,
  SYSTEM_ASSET_LAYOUTS,
  collectWebOsNativeSystemAssets,
};
