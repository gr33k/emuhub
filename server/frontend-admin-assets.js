'use strict';

const { normalizeProbeTarget } = require('./visitor-security');

const ADMIN_ASSET_RE = /^(?:(?:Admin[A-Za-z0-9]*|BiosManager|CheatManager|ConfigManager[A-Za-z0-9]*|LibraryManager|LogViewer|MediaScraper|RomScanner|ThemeManager|admin-auth-context)(?:-[A-Za-z0-9_-]+)?\.js|RomScanner(?:-[A-Za-z0-9_-]+)?\.css)$/i;

function isFrontendDeniedAdminAsset(requestPath) {
  const segments = String(requestPath || '').split('/');
  let assetName = '';
  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const segment = normalizeProbeTarget(segments[index]).split('/').filter(Boolean).at(-1) || '';
    if (segment && segment !== '.') {
      assetName = segment;
      break;
    }
  }
  return ADMIN_ASSET_RE.test(assetName);
}

function isFrontendDeniedDotPath(requestPath) {
  return normalizeProbeTarget(requestPath).split('/').some((segment) => segment.startsWith('.') && segment !== '.');
}

module.exports = { isFrontendDeniedAdminAsset, isFrontendDeniedDotPath };
