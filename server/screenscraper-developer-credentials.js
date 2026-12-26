'use strict';

const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const DEFAULT_HELPER_PATH = '/usr/local/libexec/emuhub-screenscraper-credentials';
let cachedCredentials = null;

function parseCompiledCredentialOutput(output) {
  const fields = (Buffer.isBuffer(output) ? output : Buffer.from(output)).toString('utf8').split('\0');
  if (fields.length !== 4 || fields[3] !== '' || fields.slice(0, 3).some((value) => !value)) {
    throw new Error('Compiled ScreenScraper credential helper returned invalid data');
  }
  return Object.freeze({ devId: fields[0], devPass: fields[1], softname: fields[2] });
}

function getCompiledScreenScraperDeveloperCredentials(options = {}) {
  const helperPath = options.helperPath
    || process.env.EMUHUB_SCREENSCRAPER_CREDENTIAL_HELPER
    || DEFAULT_HELPER_PATH;
  const useCache = options.useCache !== false && helperPath === DEFAULT_HELPER_PATH;
  if (useCache && cachedCredentials) return cachedCredentials;
  if (!fs.existsSync(helperPath)) return Object.freeze({ devId: '', devPass: '', softname: '' });

  // Keep credential bytes off standard streams, including on child process errors.
  const result = spawnSync(helperPath, [], {
    maxBuffer: 4096,
    stdio: ['ignore', 'ignore', 'ignore', 'pipe'],
    timeout: 2000,
  });
  const output = result.output?.[3];
  let credentials;
  try {
    if (result.status !== 0 || result.error || !Buffer.isBuffer(output)) {
      throw new Error('ScreenScraper service credentials unavailable');
    }
    credentials = parseCompiledCredentialOutput(output);
  } finally {
    output?.fill(0);
  }
  if (useCache) cachedCredentials = credentials;
  return credentials;
}

module.exports = {
  DEFAULT_HELPER_PATH,
  getCompiledScreenScraperDeveloperCredentials,
  parseCompiledCredentialOutput,
};
