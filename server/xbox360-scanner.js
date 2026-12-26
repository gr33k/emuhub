'use strict';

const path = require('node:path');

function countXbox360Archives(romFiles) {
  return (romFiles || []).filter((sourceFile) => ['.7z', '.zip', '.rar'].includes(path.extname(sourceFile).toLowerCase())).length;
}

function scanXbox360LaunchEntries(romFiles, normalizeTitle = (title) => title) {
  const entries = [];
  const usedKeys = new Set();
  for (const sourceFile of romFiles || []) {
    const extension = path.extname(sourceFile).toLowerCase();
    if (extension !== '.iso') continue;
    const basename = path.basename(sourceFile, extension);
    const title = normalizeTitle(basename) || basename;
    let key = title;
    if (usedKeys.has(key)) key = `${title} [${sourceFile.replace(/\\/g, '/')}]`;
    usedKeys.add(key);
    entries.push({ key, title, source_file: sourceFile, rom_extension: extension });
  }
  return entries.sort((left, right) => left.title.localeCompare(right.title) || left.key.localeCompare(right.key));
}

module.exports = { countXbox360Archives, scanXbox360LaunchEntries };
