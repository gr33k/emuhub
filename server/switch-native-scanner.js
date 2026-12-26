'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_VISITED_ENTRIES = 20000;
const MAX_DEPTH = 3;
const GAME_EXTENSIONS = new Set(['.nsp', '.xci']);
const NON_GAME_PART = /(?:^|[\s_.-])(?:dlc|update|upd|patch|unlocker|devmenu)(?:$|[\s_.-])/i;
const SCENE_CODE = /^(?:bbb|v|w|hr)-[a-z0-9-]{4,}$/i;

function cleanTitle(value) {
  return String(value || '')
    .replace(/[_\.]+/g, ' ')
    .replace(/\s*\((?:USA|US|EU|EUR|RF|World|JPN|JP)\)/gi, '')
    .replace(/\s+(?:(?:eShop\s+)?NSW(?:-[A-Za-z0-9]+)?|eShop)\s*$/i, '')
    .replace(/\s+(?:PROPER|REPACK)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function scanSwitchLaunchEntries(romDir) {
  const entriesByTitle = new Map();
  const warnings = [];
  const queue = [{ directory: romDir, relative: '', depth: 0 }];
  let visited = 0;
  let truncated = false;

  while (queue.length > 0 && !truncated) {
    const current = queue.shift();
    let children;
    try {
      children = fs.readdirSync(current.directory, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const child of children) {
      if (++visited > MAX_VISITED_ENTRIES) {
        truncated = true;
        warnings.push(`Switch scan stopped after ${MAX_VISITED_ENTRIES} directory entries.`);
        break;
      }
      if (child.name.startsWith('.') || NON_GAME_PART.test(child.name)) continue;
      const relative = current.relative ? path.join(current.relative, child.name) : child.name;
      if (child.isDirectory()) {
        if (current.depth < MAX_DEPTH) {
          queue.push({ directory: path.join(current.directory, child.name), relative, depth: current.depth + 1 });
        }
        continue;
      }
      if (!child.isFile()) continue;
      const extension = path.extname(child.name).toLowerCase();
      if (!GAME_EXTENSIONS.has(extension)) continue;

      const segments = relative.split(path.sep);
      const sourceName = segments.length > 1 ? segments[0] : path.basename(child.name, extension);
      if (SCENE_CODE.test(sourceName)) continue;
      const title = cleanTitle(sourceName);
      if (!title) continue;
      const key = title.toLocaleLowerCase('en');
      const existing = entriesByTitle.get(key);
      if (existing && !(existing.rom_extension === '.nsp' && extension === '.xci')) continue;
      entriesByTitle.set(key, {
        key: title,
        title,
        source_file: relative.split(path.sep).join('/'),
        rom_extension: extension,
        preferred_core: 'ryujinx',
      });
    }
  }

  return {
    entries: [...entriesByTitle.values()].sort((a, b) => a.title.localeCompare(b.title)),
    warnings,
    truncated,
  };
}

module.exports = { cleanTitle, scanSwitchLaunchEntries };
