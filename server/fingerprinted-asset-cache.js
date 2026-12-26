'use strict';

const FINGERPRINTED_BUILD_ASSET = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8,10}\.(?:js|css|png|jpe?g|webp|svg|woff2?)$/;

function isFingerprintedBuildAsset(relativePath) {
  return FINGERPRINTED_BUILD_ASSET.test(relativePath);
}

module.exports = { isFingerprintedBuildAsset };
