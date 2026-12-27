'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT_EXTENSIONS = new Set(['.3ds', '.cci', '.cia', '.cxi', '.3dsx', '.app', '.elf', '.axf']);
// A folder of .app files is usually an installed title, not one launch image.
const CHILD_EXTENSIONS = new Set(['.3ds', '.cci', '.cia', '.cxi', '.3dsx', '.elf', '.axf']);

function scan3DSGameEntries(root) {
  if (!fs.existsSync(root)) return { entries: [], warnings: [] };
  const warnings = [];
  const entries = [];
  const seen = new Set();
  const top = fs.readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  if (top.length > 4096) warnings.push('3DS scan limited to 4096 top-level entries.');
  const add = (key, title, relative) => {
    const normalized = key.trim();
    if (!normalized || seen.has(normalized.toLowerCase())) return;
    seen.add(normalized.toLowerCase());
    entries.push({ key: normalized, title, source_file: relative, rom_extension: path.extname(relative) });
  };
  // Root images win over a same-named duplicate inside an unpacked folder.
  for (const item of top.slice(0, 4096)) {
    if (item.name.startsWith('.') || !item.isFile() || !ROOT_EXTENSIONS.has(path.extname(item.name).toLowerCase())) continue;
    const key = path.basename(item.name, path.extname(item.name));
    add(key, key.replace(/[_]+/g, ' ').trim(), item.name);
  }
  for (const folder of top.slice(0, 4096)) {
    if (folder.name.startsWith('.') || !folder.isDirectory()) continue;
    const children = fs.readdirSync(path.join(root, folder.name), { withFileTypes: true })
      .filter(item => item.isFile() && !item.name.startsWith('.') && CHILD_EXTENSIONS.has(path.extname(item.name).toLowerCase()))
      .sort((a, b) => a.name.localeCompare(b.name));
    if (children.length > 32) warnings.push(`3DS folder ${folder.name} has more than 32 candidate images; only the first 32 were indexed.`);
    for (const child of children.slice(0, 32)) {
      const basename = path.basename(child.name, path.extname(child.name));
      const key = children.length === 1 ? folder.name : basename;
      const title = key.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
      add(key, title, path.join(folder.name, child.name));
    }
  }
  return { entries, warnings };
}

function saved3DSGames(file) {
  let config;
  try {
    config = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  return Object.entries(config?.items || {}).map(([gameKey, item]) => ({
    gameKey,
    title: String(item?.title || gameKey),
    sourceFile: String(item?.source_file || ''),
  }));
}

module.exports = { scan3DSGameEntries, saved3DSGames };
