'use strict';

const fs = require('node:fs');

const DEFAULT_MAX_BROWSER_BYTES = 512 * 1024 * 1024;

function resolve3DSWebGame(config, gameKey, managed3DS, maxBytes = DEFAULT_MAX_BROWSER_BYTES) {
  const game = Object.prototype.hasOwnProperty.call(config?.items || {}, gameKey)
    ? config.items[gameKey]
    : null;
  if (!game) return { status: 404, state: 'missing', message: 'This 3DS game is not in the scanned library.' };
  const sourceFile = String(game.source_file || '');
  if (!/\.(?:3ds|cci|cia|cxi|app|3dsx|elf|axf)$/i.test(sourceFile)) {
    return {
      status: 409,
      state: 'format-unqualified',
      message: 'This 3DS format has not been qualified in the browser yet.',
    };
  }
  let managed;
  try { managed = managed3DS.getManagedSource(sourceFile); }
  catch (error) {
    return { status: error.status || 409, state: 'invalid', message: error.message };
  }
  if (!managed) {
    return {
      status: 409,
      state: 'conversion-required',
      message: /\.cia$/i.test(sourceFile)
        ? 'This CIA package needs preparation in Admin > ROM Scanner before browser play. Only single-content game packages are currently supported.'
        : 'This encrypted 3DS cartridge needs conversion in Admin > ROM Scanner before browser play.',
    };
  }
  let bytes;
  try { bytes = fs.statSync(managed.sourcePath).size; }
  catch { return { status: 404, state: 'missing', message: 'The prepared 3DS game is missing.' }; }
  if (bytes > maxBytes) {
    return {
      status: 413,
      state: 'browser-size-limit',
      bytes,
      message: 'This 3DS image is too large for the current browser lane. Use a supported native client until large-image streaming is qualified.',
    };
  }
  return { status: 200, state: 'ready', bytes, filePath: managed.sourcePath,
    extension: /\.(3dsx|elf|axf)$/i.exec(sourceFile)?.[1]?.toLowerCase() || 'cci' };
}

module.exports = { resolve3DSWebGame, DEFAULT_MAX_BROWSER_BYTES };
