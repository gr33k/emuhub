'use strict';

const ADMIN_ASSET_RE = /^(?:Admin[A-Za-z0-9]*|BiosManager|CheatManager|ConfigManager[A-Za-z0-9]*|LibraryManager|LogViewer|MediaScraper|RomScanner|ThemeManager)(?:-[A-Za-z0-9_-]+)?\.js$/;

function isFrontendDeniedAdminAsset(assetName) {
  return ADMIN_ASSET_RE.test(String(assetName || ''));
}

module.exports = { isFrontendDeniedAdminAsset };
