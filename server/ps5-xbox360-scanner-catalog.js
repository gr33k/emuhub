'use strict';
const fs = require('node:fs');
const path = require('node:path');
const LIMIT = 1500000;
function safeField(value, max) {
  return typeof value === 'string' && value.length > 0 &&
    Buffer.byteLength(value) <= max && !/[\x00-\x1f\x7f]/.test(value);
}
function safeSource(value) {
  return safeField(value, 400) && !value.includes('\\') &&
    value.split('/').every(part => part && part !== '.' && part !== '..') &&
    path.posix.extname(value).toLowerCase() === '.iso';
}
function fromConfig(config, hidden = new Set()) {
  if (!config || config.root !== 'xbox360' ||
      !config.items || typeof config.items !== 'object' || Array.isArray(config.items))
    throw new Error('scanner_config_invalid');
  const rows = Object.entries(config.items);
  if (rows.length > 10000) throw new Error('scanner_catalog_too_large');
  const lines = ['EHX360CAT1'];
  for (const [key, item] of rows) {
    if (hidden.has(key)) continue;
    if (!item || item.type !== 'game' || !safeField(key, 500) ||
        !safeField(item.title, 500) || !safeSource(item.source_file) ||
        String(item.rom_extension).toLowerCase() !== '.iso')
      throw new Error('scanner_row_invalid');
    if (('/roms/xbox360/' + encodeURIComponent(item.source_file)).length > 360)
      throw new Error('scanner_route_too_long');
    lines.push([key, item.title, item.source_file].map(encodeURIComponent).join('\t'));
  }
  const body = lines.join('\n') + '\n';
  if (Buffer.byteLength(body) > LIMIT) throw new Error('scanner_catalog_too_large');
  return body;
}
function readBoundedJson(file, failure) {
  const info = fs.statSync(file);
  if (!info.isFile() || info.size < 2 || info.size > LIMIT) throw new Error(failure);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function fromScannerState(config, scanData, hidden = new Set()) {
  if (!scanData || !Array.isArray(scanData.results))
    throw new Error('scanner_results_unavailable');
  const entry = scanData.results.find(row => row?.systemId === 'xbox360');
  if (!entry || entry.romCount === 0) return 'EHX360CAT1\n';
  if (!Number.isSafeInteger(entry.romCount) || entry.romCount < 0)
    throw new Error('scanner_results_invalid');
  if (!config?.items || Object.keys(config.items).length !== entry.romCount)
    throw new Error('scanner_config_count_mismatch');
  return fromConfig(config, hidden);
}
function readCatalog(configPath, resultsPath, hidden = new Set()) {
  const scanData = readBoundedJson(resultsPath, 'scanner_results_unavailable');
  const entry = Array.isArray(scanData.results)
    ? scanData.results.find(row => row?.systemId === 'xbox360') : null;
  const config = entry?.romCount > 0
    ? readBoundedJson(configPath, 'scanner_config_unavailable') : null;
  return fromScannerState(config, scanData, hidden);
}
module.exports = { fromConfig, fromScannerState, readCatalog };
