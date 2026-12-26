'use strict';

const fs = require('node:fs');
const path = require('node:path');

function resolvePS5PreparedXbox360(romsRoot, dataRoot, archiveName) {
  if (typeof archiveName !== 'string' || archiveName.length < 4 || archiveName.length > 200
      || !archiveName.toLowerCase().endsWith('.7z') || archiveName.includes('..')
      || /[\\/\0]/.test(archiveName)) return null;
  try {
    const sourceRoot = fs.realpathSync(path.join(romsRoot, 'xbox360'));
    const source = path.join(sourceRoot, archiveName);
    const sourceStat = fs.lstatSync(source);
    if (!sourceStat.isFile() || sourceStat.isSymbolicLink()
        || path.dirname(fs.realpathSync(source)) !== sourceRoot) return null;
    const directory = fs.realpathSync(path.join(dataRoot, 'ps5-prepared', 'xbox360'));
    const stem = archiveName.slice(0, -3);
    const filePath = path.join(directory, stem + '.iso');
    const markerPath = path.join(directory, stem + '.ready.json');
    const stat = fs.lstatSync(filePath);
    const markerStat = fs.lstatSync(markerPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 1024 * 1024
        || !markerStat.isFile() || markerStat.isSymbolicLink()
        || path.dirname(fs.realpathSync(filePath)) !== directory
        || path.dirname(fs.realpathSync(markerPath)) !== directory) return null;
    const marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
    if (marker.archive !== archiveName || marker.iso !== stem + '.iso'
        || marker.bytes !== stat.size || !/^[0-9a-f]{64}$/.test(marker.sha256 || '')) return null;
    return { filePath, size: stat.size };
  } catch {
    return null;
  }
}

module.exports = { resolvePS5PreparedXbox360 };
